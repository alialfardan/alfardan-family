import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { searchFamilyMembers, getQuadLineageName, getArabicInitial, BRANCH_COLORS } from '../data/treeManager';
import { MemberAvatar } from './MemberAvatar';
import {
  askAdvisorInConversation,
  toSpeechText,
  AdvisorResponse,
  AdvisorContext,
  AdvisorFollowUp
} from '../data/voiceGenealogyAdvisor';
import {
  Mic,
  Square,
  Volume2,
  VolumeX,
  Sparkles,
  Send,
  Search,
  X,
  Copy,
  Check,
  ExternalLink,
  MapPin,
  ChevronDown,
  RotateCcw,
  Settings2,
  Keyboard
} from 'lucide-react';

interface SmartVoiceAdvisorProps {
  registry: FamilyTreeProcessed;
  onSelectPerson?: (key: string) => void;
  onSwitchToTree?: (key?: string) => void;
  isPrivacyRestricted?: boolean;
}

type ChatMessage =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'advisor'; response: AdvisorResponse };

type VoiceMode = 'idle' | 'listening' | 'speaking';

interface AdvisorSettings {
  voiceURI: string;
  slow: boolean;
  autoSpeak: boolean;
  handsFree: boolean;
  largeText: boolean;
}

const MAX_LISTEN_SECONDS = 30;
const SILENCE_STOP_MS = 1800; // stop listening ~2 seconds after the person stops talking
const NO_SPEECH_STOP_MS = 9000; // give up if nothing was said
const MAX_MESSAGES = 60;
const SETTINGS_KEY = 'alfardan-advisor-settings-v1';

const DEFAULT_SETTINGS: AdvisorSettings = {
  voiceURI: '',
  slow: false,
  autoSpeak: true,
  handsFree: false,
  largeText: true
};

function loadSettings(): AdvisorSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (_) {}
  return DEFAULT_SETTINGS;
}

/** Higher = more human-sounding. Neural/"Natural" voices (Edge, iOS enhanced, Google) come first. */
function scoreVoice(v: SpeechSynthesisVoice): number {
  const n = v.name.toLowerCase();
  let s = 0;
  if (/natural|online|neural/.test(n)) s += 100;
  if (/premium/.test(n)) s += 90;
  if (/enhanced|محسن|محسّن/.test(n)) s += 80;
  if (/siri/.test(n)) s += 70;
  if (/google/.test(n)) s += 50;
  if (/hamed|zariyah|majed|maged|tarik|laila|shakir|salma|fatima|hoda|naayf/.test(n)) s += 15;
  if (/^ar-(sa|ae|bh|kw|qa|om)/i.test(v.lang)) s += 10;
  if (/compact/.test(n)) s -= 40;
  return s;
}

function voiceLabel(v: SpeechSynthesisVoice): string {
  const name = v.name.replace(/Microsoft|Online|\(Natural\)|-\s*Arabic.*$/gi, '').replace(/\s+/g, ' ').trim();
  const quality = scoreVoice(v) >= 70 ? ' ✨ طبيعي' : '';
  return `${name || v.name} (${v.lang})${quality}`;
}

/** Splits the answer into short sentences — sounds more natural and avoids Chrome cutting long speech. */
function splitForSpeech(text: string): string[] {
  const sentences = text.split(/(?<=[.؟!?])\s+/).map(s => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= 180) {
      out.push(sentence);
      continue;
    }
    let buf = '';
    for (const part of sentence.split(/(?<=،)\s*/)) {
      if ((buf + ' ' + part).length > 180 && buf) {
        out.push(buf.trim());
        buf = part;
      } else {
        buf = buf ? `${buf} ${part}` : part;
      }
    }
    if (buf.trim()) out.push(buf.trim());
  }
  return out;
}

// ───────────── الصوت الطبيعي (Google Gemini عبر خدمة Cloudflare) ─────────────
const CLOUD_TTS_URL = 'https://alfardan-voice.alward753.workers.dev/tts';
const CLOUD_VOICES: { id: string; voice: string; label: string }[] = [
  { id: 'cloud:Charon', voice: 'Charon', label: '✨ صوت طبيعي — رجل' },
  { id: 'cloud:Kore', voice: 'Kore', label: '✨ صوت طبيعي — امرأة' }
];
// Google يحتاج نحو 20 ثانية لـ900 حرف: المقطع الأول قصير ليبدأ الكلام بسرعة،
// والباقي متوسط ويُجهَّز أثناء تشغيل ما قبله. المهلة أطول من أبطأ مقطع متوقع.
const CLOUD_FIRST_CHUNK_CHARS = 220;
const CLOUD_CHUNK_CHARS = 480;
const CLOUD_TIMEOUT_MS = 45000;
const CLOUD_PAUSE_MS = 10 * 60 * 1000; // بعد انتهاء الحصة: صوت الجهاز لمدة 10 دقائق
const SILENT_WAV = 'data:audio/wav;base64,UklGRgQCAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YeABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

/** يرجع اسم الصوت الطبيعي المختار، أو null إذا اختار المستخدم صوت الجهاز */
function getCloudVoice(voiceURI: string): string | null {
  if (!voiceURI) return CLOUD_VOICES[0].voice; // الافتراضي: الصوت الطبيعي
  const found = CLOUD_VOICES.find(v => v.id === voiceURI);
  return found ? found.voice : null;
}

/** يجمع الجمل القصيرة في مقاطع أطول (أقل عدد طلبات وكلام أكثر انسيابية) */
function groupForCloud(parts: string[]): string[] {
  const out: string[] = [];
  let buf = '';
  for (const p of parts) {
    const limit = out.length === 0 ? CLOUD_FIRST_CHUNK_CHARS : CLOUD_CHUNK_CHARS;
    if (buf && (buf + ' ' + p).length > limit) {
      out.push(buf);
      buf = p;
    } else {
      buf = buf ? `${buf} ${p}` : p;
    }
  }
  if (buf) out.push(buf);
  return out;
}

const cloudAudioCache = new Map<string, string>();
function rememberCloudAudio(key: string, url: string) {
  cloudAudioCache.set(key, url);
  if (cloudAudioCache.size > 40) {
    const oldest = cloudAudioCache.keys().next().value as string;
    const oldUrl = cloudAudioCache.get(oldest);
    cloudAudioCache.delete(oldest);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
  }
}

class CloudTtsError extends Error {
  status: number;
  constructor(status: number) {
    super(`tts ${status}`);
    this.status = status;
  }
}

async function fetchCloudAudio(text: string, voice: string): Promise<string> {
  const key = `${voice}|${text}`;
  const hit = cloudAudioCache.get(key);
  if (hit) return hit;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CLOUD_TIMEOUT_MS);
  try {
    const res = await fetch(CLOUD_TTS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice }),
      signal: ctrl.signal
    });
    if (!res.ok) throw new CloudTtsError(res.status);
    const blob = await res.blob();
    if (!blob.size) throw new CloudTtsError(502);
    const url = URL.createObjectURL(blob);
    rememberCloudAudio(key, url);
    return url;
  } finally {
    clearTimeout(timer);
  }
}

export const SmartVoiceAdvisor: React.FC<SmartVoiceAdvisorProps> = ({
  registry,
  onSelectPerson,
  onSwitchToTree,
  isPrivacyRestricted = false
}) => {
  const [settings, setSettings] = useState<AdvisorSettings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showKeyboard, setShowKeyboard] = useState<boolean>(false);
  const [showPicker, setShowPicker] = useState<boolean>(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const [question, setQuestion] = useState<string>('');
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [mode, setMode] = useState<VoiceMode>('idle');
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [pickedA, setPickedA] = useState<ProcessedPerson | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const contextRef = useRef<AdvisorContext>({});
  const messageIdRef = useRef<number>(0);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Refs so timers / speech callbacks always see the latest values
  const settingsRef = useRef<AdvisorSettings>(settings);
  settingsRef.current = settings;
  const recognitionRef = useRef<any>(null);
  const listeningRef = useRef<boolean>(false);
  const listenStartRef = useRef<number>(0);
  const lastSpeechAtRef = useRef<number>(0);
  const finalTextRef = useRef<string>('');
  const interimTextRef = useRef<string>('');
  const watchdogRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechSessionRef = useRef<number>(0);

  // Load saved preferences once
  useEffect(() => {
    setSettings(loadSettings());
  }, []);

  const updateSettings = (patch: Partial<AdvisorSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  };

  // Arabic voices available on this device, best first
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => {
      const list = window.speechSynthesis
        .getVoices()
        .filter(v => v.lang && v.lang.toLowerCase().startsWith('ar'))
        .sort((a, b) => scoreVoice(b) - scoreVoice(a));
      setVoices(list);
    };
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
  }, []);

  const chosenVoice = useMemo(
    () => voices.find(v => v.voiceURI === settings.voiceURI) || voices[0] || null,
    [voices, settings.voiceURI]
  );
  const usingCloudVoice = getCloudVoice(settings.voiceURI) !== null;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUnlockedRef = useRef<boolean>(false);
  const cloudPausedUntilRef = useRef<number>(0);

  const getAudio = () => {
    if (!audioRef.current && typeof Audio !== 'undefined') {
      audioRef.current = new Audio();
      audioRef.current.preload = 'auto';
    }
    return audioRef.current;
  };

  // الجوالات (خاصة الآيفون) تمنع تشغيل الصوت إلا بعد لمسة من المستخدم:
  // عند أول لمسة داخل المستشار نشغّل صوتاً صامتاً قصيراً لفتح القفل.
  const unlockAudio = () => {
    if (audioUnlockedRef.current) return;
    const a = getAudio();
    if (!a) return;
    audioUnlockedRef.current = true;
    try {
      a.src = SILENT_WAV;
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => { audioUnlockedRef.current = false; });
    } catch (_) {
      audioUnlockedRef.current = false;
    }
  };

  useEffect(() => () => {
    try { audioRef.current?.pause(); } catch (_) {}
  }, []);
  const chosenVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  chosenVoiceRef.current = chosenVoice;

  // Bring the newest question + answer into view. The thread has no inner scroll box
  // (an inner scroll area traps the page scroll on phones and with the mouse wheel).
  useEffect(() => {
    if (!messages.length) return;
    const box = threadRef.current;
    const nodes = box?.querySelectorAll('[data-user-msg]');
    const last = nodes && nodes.length ? (nodes[nodes.length - 1] as HTMLElement) : null;
    if (last) {
      // Wait for the layout to settle (the welcome block disappears on the first question)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          try {
            last.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } catch (_) {}
        })
      );
    }
  }, [messages.length]);

  // ───────────── Speaking ─────────────
  const stopSpeaking = useCallback(() => {
    speechSessionRef.current++;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    const a = audioRef.current;
    if (a) {
      try {
        a.onended = null;
        a.onerror = null;
        a.pause();
      } catch (_) {}
    }
    setSpeakingId(null);
    setMode(prev => (prev === 'speaking' ? 'idle' : prev));
  }, []);

  const speak = (text: string, messageId: number | null, onDone?: () => void) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    try { audioRef.current?.pause(); } catch (_) {}
    const session = ++speechSessionRef.current;
    const parts = splitForSpeech(toSpeechText(text));
    if (!parts.length) return;

    const cloudVoice = getCloudVoice(settingsRef.current.voiceURI);
    const audio = getAudio();
    if (cloudVoice && audio && Date.now() >= cloudPausedUntilRef.current) {
      speakCloud(parts, cloudVoice, audio, session, messageId, onDone);
      return;
    }
    speakDevice(parts, session, messageId, onDone);
  };

  /** الصوت الطبيعي؛ عند أي مشكلة يكمل تلقائياً بصوت الجهاز من نفس المكان */
  const speakCloud = (
    parts: string[],
    voice: string,
    audio: HTMLAudioElement,
    session: number,
    messageId: number | null,
    onDone?: () => void
  ) => {
    const chunks = groupForCloud(parts);
    const chunkStart: number[] = [];
    let count = 0;
    chunks.forEach(c => {
      chunkStart.push(count);
      count += parts.filter(p => c.includes(p)).length || 1;
    });

    setSpeakingId(messageId);
    setMode('speaking');

    const finish = () => {
      if (session !== speechSessionRef.current) return;
      setSpeakingId(null);
      setMode('idle');
      onDone?.();
    };

    const fallback = (fromChunk: number, err?: unknown) => {
      if (session !== speechSessionRef.current) return;
      if (err instanceof CloudTtsError && err.status === 429) {
        cloudPausedUntilRef.current = Date.now() + CLOUD_PAUSE_MS;
      }
      const rest = parts.slice(Math.min(chunkStart[fromChunk] ?? 0, parts.length - 1));
      speakDevice(rest.length ? rest : parts, session, messageId, onDone);
    };

    const playChunk = async (i: number) => {
      if (session !== speechSessionRef.current) return;
      if (i >= chunks.length) return finish();
      let url: string;
      try {
        url = await fetchCloudAudio(chunks[i], voice);
      } catch (err) {
        return fallback(i, err);
      }
      if (session !== speechSessionRef.current) return;
      // جهّز المقطع التالي أثناء تشغيل الحالي
      if (i + 1 < chunks.length) fetchCloudAudio(chunks[i + 1], voice).catch(() => {});
      audio.onended = () => playChunk(i + 1);
      audio.onerror = () => fallback(i);
      audio.src = url;
      audio.playbackRate = settingsRef.current.slow ? 0.88 : 1;
      try {
        (audio as any).preservesPitch = true;
      } catch (_) {}
      try {
        await audio.play();
      } catch (err) {
        fallback(i, err);
      }
    };

    playChunk(0);
  };

  /** صوت الجهاز (المتصفح) — كما كان سابقاً */
  const speakDevice = (parts: string[], session: number, messageId: number | null, onDone?: () => void) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setNotice('هذا المتصفح لا يدعم القراءة الصوتية.');
      setSpeakingId(null);
      setMode('idle');
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const voice = chosenVoiceRef.current;
    const rate = settingsRef.current.slow ? 0.82 : 0.97;
    setSpeakingId(messageId);
    setMode('speaking');

    parts.forEach((part, idx) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang || 'ar-SA';
      if (voice) u.voice = voice;
      u.rate = rate;
      u.pitch = 1;
      if (idx === parts.length - 1) {
        u.onend = () => {
          if (session !== speechSessionRef.current) return;
          setSpeakingId(null);
          setMode('idle');
          onDone?.();
        };
      }
      u.onerror = () => {
        if (session !== speechSessionRef.current) return;
        if (idx === parts.length - 1) {
          setSpeakingId(null);
          setMode('idle');
        }
      };
      synth.speak(u);
    });
  };

  // ───────────── Listening ─────────────
  const clearWatchdog = () => {
    if (watchdogRef.current) {
      clearInterval(watchdogRef.current);
      watchdogRef.current = null;
    }
  };

  const stopListening = (submit: boolean) => {
    if (!listeningRef.current) return;
    listeningRef.current = false;
    clearWatchdog();
    try {
      recognitionRef.current?.stop();
    } catch (_) {}
    setMode('idle');
    const said = `${finalTextRef.current} ${interimTextRef.current}`.replace(/\s+/g, ' ').trim();
    setLiveTranscript('');
    if (submit && said) {
      runQueryRef.current(said);
    } else if (submit && !said) {
      setNotice('لم أسمع شيئاً. اضغط الزر وتكلّم بصوت واضح.');
    }
  };

  const startListening = () => {
    setNotice(null);
    const API = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!API) {
      setNotice('هذا المتصفح لا يدعم التحدث بالصوت. استخدم Chrome أو Safari، أو اكتب سؤالك.');
      setShowKeyboard(true);
      return;
    }
    stopSpeaking();
    finalTextRef.current = '';
    interimTextRef.current = '';
    setLiveTranscript('');
    listeningRef.current = true;
    listenStartRef.current = Date.now();
    lastSpeechAtRef.current = 0;
    setMode('listening');

    const begin = () => {
      if (!listeningRef.current) return;
      const rec = new API();
      rec.lang = 'ar-SA';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        let finalChunk = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalChunk += ' ' + piece;
          else interim += piece;
        }
        if (finalChunk.trim()) {
          finalTextRef.current = `${finalTextRef.current} ${finalChunk}`.replace(/\s+/g, ' ').trim();
        }
        interimTextRef.current = interim.trim();
        lastSpeechAtRef.current = Date.now();
        setLiveTranscript(`${finalTextRef.current} ${interimTextRef.current}`.replace(/\s+/g, ' ').trim());
      };
      rec.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          listeningRef.current = false;
          clearWatchdog();
          setMode('idle');
          setNotice('اسمح للمتصفح باستخدام المايكروفون (من رمز القفل بجانب عنوان الموقع)، ثم حاول مرة أخرى.');
        } else if (event.error === 'audio-capture') {
          listeningRef.current = false;
          clearWatchdog();
          setMode('idle');
          setNotice('لم أجد مايكروفوناً في هذا الجهاز.');
        }
      };
      rec.onend = () => {
        // Browsers end recognition on short pauses — restart until we decide to stop
        if (listeningRef.current) {
          setTimeout(() => {
            if (listeningRef.current) {
              try {
                begin();
              } catch (_) {}
            }
          }, 120);
        }
      };
      recognitionRef.current = rec;
      try {
        rec.start();
      } catch (_) {}
    };
    begin();

    // Stop automatically when the person finishes talking
    watchdogRef.current = setInterval(() => {
      if (!listeningRef.current) return;
      const now = Date.now();
      const heard = `${finalTextRef.current} ${interimTextRef.current}`.trim();
      if (heard && lastSpeechAtRef.current && now - lastSpeechAtRef.current > SILENCE_STOP_MS) {
        stopListening(true);
      } else if (!heard && now - listenStartRef.current > NO_SPEECH_STOP_MS) {
        stopListening(false);
        setNotice('لم أسمع شيئاً. اضغط الزر الكبير وتكلّم.');
      } else if (now - listenStartRef.current > MAX_LISTEN_SECONDS * 1000) {
        stopListening(true);
      }
    }, 300);
  };

  // Clean up on unmount
  useEffect(() => {
    return () => {
      listeningRef.current = false;
      clearWatchdog();
      try {
        recognitionRef.current?.stop();
      } catch (_) {}
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  // ───────────── One turn of the conversation ─────────────
  const runQuery = (text: string, keyA?: string, keyB?: string, displayText?: string) => {
    if (listeningRef.current) {
      listeningRef.current = false;
      clearWatchdog();
      try {
        recognitionRef.current?.stop();
      } catch (_) {}
      setLiveTranscript('');
    }
    stopSpeaking();
    setNotice(null);

    const q = (text || '').trim();
    if (!q && !keyA) {
      setNotice('اضغط الزر الكبير وتكلّم، أو اكتب سؤالك.');
      return;
    }

    const { response, context } = askAdvisorInConversation(
      q,
      registry,
      contextRef.current,
      keyA,
      keyB,
      isPrivacyRestricted
    );
    contextRef.current = context;

    const userId = ++messageIdRef.current;
    const advisorId = ++messageIdRef.current;
    setMessages(prev =>
      [
        ...prev,
        { id: userId, role: 'user' as const, text: displayText || q },
        { id: advisorId, role: 'advisor' as const, response }
      ].slice(-MAX_MESSAGES)
    );
    setQuestion('');

    if (settingsRef.current.autoSpeak && response.spokenText) {
      // Small pause so it feels like a reply, not an interruption
      setTimeout(() => {
        speak(response.spokenText, advisorId, () => {
          // Hands-free: listen again after answering (only when the advisor asked something)
          if (settingsRef.current.handsFree && /[؟?]\s*$/.test(response.spokenText.trim())) {
            setTimeout(() => startListeningRef.current(), 350);
          }
        });
      }, 250);
    }
  };

  const runQueryRef = useRef(runQuery);
  runQueryRef.current = (text: string) => runQuery(text);
  const startListeningRef = useRef(startListening);
  startListeningRef.current = startListening;

  const onBigButton = () => {
    if (mode === 'listening') stopListening(true);
    else if (mode === 'speaking') stopSpeaking();
    else startListening();
  };

  const handleFollowUp = (fu: AdvisorFollowUp) => {
    if (fu.prefill) {
      setShowKeyboard(true);
      setQuestion(fu.query);
      setTimeout(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          try {
            el.setSelectionRange(el.value.length, el.value.length);
          } catch (_) {}
        }
      }, 50);
      return;
    }
    runQuery(fu.query, fu.personKey, fu.personBKey, fu.label);
  };

  const openPerson = (key: string) => {
    if (onSelectPerson) onSelectPerson(key);
    else if (onSwitchToTree) onSwitchToTree(key);
  };

  const toggleExpanded = (id: number) =>
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const startNewConversation = () => {
    stopSpeaking();
    if (listeningRef.current) stopListening(false);
    setMessages([]);
    setExpandedIds(new Set());
    contextRef.current = {};
    setPickedA(null);
    setQuestion('');
    setNotice(null);
  };

  const handleCopy = (id: number, res: AdvisorResponse) => {
    const text = [
      `🎙️ ${res.title}`,
      ...res.sections.map(s => `\n${s.heading}:\n${s.content}`),
      `\n(المستشار الذكي للأنساب - شجرة عائلة الفردان الكرزكاني)`
    ].join('\n');
    try {
      navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2400);
    } catch (_) {}
  };

  const pickerResults = useMemo(() => {
    if (!pickerSearch.trim()) return [];
    return searchFamilyMembers(pickerSearch, registry.people, 10, { excludeFemales: isPrivacyRestricted });
  }, [pickerSearch, registry.people, isPrivacyRestricted]);

  const starters = [
    { label: 'من هو محفوظ بن محسن؟', query: 'من هو محفوظ بن محسن', keyA: 'o17' },
    { label: 'ما صلة القرابة بين محمد وحسين ابني فردان؟', query: 'ما صلة القرابة بين محمد بن فردان و حسين بن فردان', keyA: 'o4', keyB: 'o15' },
    { label: 'حدثني عن فروع العائلة', query: 'حدثني عن أصول وفروع شجرة عائلة الفردان' }
  ];

  const toneStyles: Record<string, { bg: string; border: string; title: string }> = {
    emerald: { bg: 'bg-emerald-50/70', border: 'border-emerald-200', title: 'text-emerald-950' },
    rose: { bg: 'bg-rose-50/60', border: 'border-rose-200', title: 'text-rose-950' },
    amber: { bg: 'bg-amber-50/70', border: 'border-amber-200', title: 'text-amber-950' },
    indigo: { bg: 'bg-indigo-50/60', border: 'border-indigo-200', title: 'text-indigo-950' },
    slate: { bg: 'bg-slate-50', border: 'border-slate-200', title: 'text-slate-900' }
  };

  const big = settings.largeText;
  const bubbleText = big ? 'text-lg leading-loose' : 'text-sm leading-relaxed';
  const chipText = big ? 'text-base min-h-[52px] px-4' : 'text-xs min-h-[44px] px-3.5';

  const lastAdvisorId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'advisor') return messages[i].id;
    return null;
  })();
  const rememberedPerson = contextRef.current.personKey ? registry.people.get(contextRef.current.personKey) : undefined;
  const hasNaturalVoice = voices.some(v => scoreVoice(v) >= 70);

  const renderAdvisorMessage = (id: number, res: AdvisorResponse) => {
    const isLatest = id === lastAdvisorId;
    const isExpanded = expandedIds.has(id);
    const isThisSpeaking = mode === 'speaking' && speakingId === id;
    const hasDetails = res.queryType !== 'not_found' || res.sections.length > 1;

    return (
      <div key={`msg-${id}`} className="space-y-2.5 max-w-full">
        <div
          className={`bg-white border-2 rounded-3xl rounded-tr-md px-4 py-3 shadow-sm transition-colors ${
            isThisSpeaking ? 'border-amber-400 ring-4 ring-amber-300/30' : 'border-emerald-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 mb-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>المستشار</span>
            {isThisSpeaking && <span className="text-amber-700">· يتكلم الآن…</span>}
          </div>
          <p className={`${bubbleText} text-slate-900 whitespace-pre-line break-words font-medium`}>{res.spokenText}</p>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            {isThisSpeaking ? (
              <button
                type="button"
                onClick={stopSpeaking}
                className="inline-flex items-center gap-2 min-h-[48px] px-4 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-sm font-bold cursor-pointer"
              >
                <VolumeX className="w-5 h-5" />
                <span>إيقاف الصوت</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => speak(res.spokenText, id)}
                className="inline-flex items-center gap-2 min-h-[48px] px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-2xl text-sm font-extrabold cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
                <span>اسمع الجواب</span>
              </button>
            )}
            {hasDetails && (
              <button
                type="button"
                onClick={() => toggleExpanded(id)}
                aria-expanded={isExpanded}
                className="inline-flex items-center gap-1.5 min-h-[48px] px-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-2xl text-sm font-bold cursor-pointer"
              >
                <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                <span>{isExpanded ? 'إخفاء التفاصيل' : 'التفاصيل'}</span>
              </button>
            )}
            {hasDetails && (
              <button
                type="button"
                onClick={() => handleCopy(id, res)}
                aria-label="نسخ الإجابة"
                title="نسخ الإجابة"
                className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-2xl cursor-pointer"
              >
                {copiedId === id ? <Check className="w-5 h-5 text-emerald-700" /> : <Copy className="w-5 h-5" />}
              </button>
            )}
          </div>
        </div>

        {/* "Which one do you mean?" — big tappable choices */}
        {res.clarification && (
          <div className="bg-amber-50 border-2 border-amber-200 rounded-3xl p-3 space-y-2">
            <div className={`${big ? 'text-base' : 'text-sm'} font-bold text-amber-950`}>اختر الشخص، أو قل «الأول» أو «الثاني»:</div>
            <div className="flex flex-col gap-2">
              {res.clarification.options.map((opt, i) => {
                const person = registry.people.get(opt.personKey);
                const color = person ? BRANCH_COLORS[person.branch] || BRANCH_COLORS.b0 : BRANCH_COLORS.b0;
                return (
                  <button
                    key={`clar-${id}-${opt.personKey}`}
                    type="button"
                    disabled={!isLatest}
                    onClick={() => runQuery(res.clarification!.originalQuery, opt.personKey, undefined, opt.label)}
                    className={`flex items-center gap-3 min-h-[56px] px-3 py-2 bg-white hover:bg-amber-100/70 disabled:opacity-60 disabled:cursor-default border-2 border-amber-300 rounded-2xl ${
                      big ? 'text-base' : 'text-sm'
                    } font-bold text-slate-900 text-right cursor-pointer`}
                  >
                    <span
                      className="w-9 h-9 rounded-full flex items-center justify-center text-base font-extrabold flex-shrink-0"
                      style={{ backgroundColor: color.bg, color: color.accent }}
                    >
                      {i + 1}
                    </span>
                    <span className="flex-1 min-w-0 break-words">{opt.label}</span>
                    <span className="text-xs text-slate-500 flex-shrink-0">الجيل {opt.generation}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Full written analysis */}
        {hasDetails && isExpanded && (
          <div className="space-y-2.5">
            {res.sections.map((sec, idx) => {
              const style = toneStyles[sec.tone || 'emerald'] || toneStyles.emerald;
              return (
                <div key={`sec-${id}-${idx}`} className={`p-3.5 sm:p-4 rounded-2xl border ${style.bg} ${style.border} space-y-1.5`}>
                  <h5 className={`text-sm sm:text-base font-extrabold font-['Alexandria'] ${style.title}`}>{sec.heading}</h5>
                  <p className={`${big ? 'text-base leading-loose' : 'text-sm leading-relaxed'} text-slate-800 whitespace-pre-line break-words font-medium`}>
                    {sec.content}
                  </p>
                </div>
              );
            })}
            {res.alternativeCandidates && res.alternativeCandidates.length > 0 && (
              <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-2xl space-y-2">
                <div className="text-sm font-bold text-amber-950">أشخاص آخرون بأسماء مشابهة:</div>
                <div className="flex flex-wrap gap-2">
                  {res.alternativeCandidates.map(cand => {
                    const quad = getQuadLineageName(cand.key, registry.people, 4);
                    return (
                      <button
                        key={`alt-${id}-${cand.key}`}
                        type="button"
                        onClick={() => runQuery(`من هو ${quad}`, cand.key, undefined, quad)}
                        className="inline-flex items-center min-h-[48px] px-3 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-2xl text-sm font-bold text-slate-800 text-right cursor-pointer"
                      >
                        {quad}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {res.mapUrl && (
          <a
            href={res.mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[48px] px-3.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-2xl text-sm font-bold cursor-pointer"
          >
            <MapPin className="w-4 h-4" />
            <span>موقع القبر على الخريطة</span>
          </a>
        )}

        {(res.matchedPrimaryPerson || res.matchedSecondaryPerson) && (
          <div className="flex flex-wrap gap-2">
            {[res.matchedPrimaryPerson, res.matchedSecondaryPerson].filter(Boolean).map((p, i) => (
              <button
                key={`open-${id}-${p!.key}`}
                type="button"
                onClick={() => openPerson(p!.key)}
                className={`inline-flex items-center gap-1.5 min-h-[48px] px-3.5 text-white rounded-2xl text-sm font-bold cursor-pointer ${
                  i === 0 ? 'bg-emerald-800 hover:bg-emerald-900' : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                <span>عرض «{p!.name}» في الشجرة</span>
                <ExternalLink className="w-4 h-4" />
              </button>
            ))}
          </div>
        )}

        {/* Next questions — big buttons, only under the latest answer */}
        {isLatest && res.followUps && res.followUps.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-0.5">
            {res.followUps.map((fu, idx) => (
              <button
                key={`fu-${id}-${idx}`}
                type="button"
                onClick={() => handleFollowUp(fu)}
                className={`inline-flex items-center rounded-2xl py-2 font-bold border-2 transition-colors cursor-pointer ${chipText} ${
                  fu.prefill
                    ? 'bg-white text-amber-900 border-amber-300 border-dashed hover:bg-amber-50'
                    : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                {fu.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const bigButtonLabel =
    mode === 'listening' ? 'أستمع إليك… اضغط عند الانتهاء' : mode === 'speaking' ? 'اضغط لإيقاف الصوت' : 'اضغط وتكلّم';

  return (
    <section
      id="smart-voice-advisor-section"
      aria-label="المستشار الصوتي للأنساب"
      onPointerDownCapture={unlockAudio}
      onKeyDownCapture={unlockAudio}
      className="bg-white rounded-3xl border-2 border-amber-500/40 shadow-xl overflow-hidden font-['Readex_Pro',sans-serif]"
    >
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 px-4 py-4 sm:px-6 sm:py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-48">
            <h3 className="text-xl sm:text-2xl font-extrabold font-['Alexandria'] text-white">اسأل المستشار</h3>
            <p className="text-sm text-emerald-100/90 mt-0.5">تكلّم معه كما تتكلم مع شخص</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={startNewConversation}
                aria-label="محادثة جديدة"
                title="محادثة جديدة"
                className="inline-flex items-center justify-center gap-1.5 min-h-[48px] min-w-[48px] px-3 rounded-2xl text-sm font-bold bg-white/10 border border-white/20 hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span className="hidden sm:inline">محادثة جديدة</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettings(v => !v)}
              aria-expanded={showSettings}
              aria-label="إعدادات الصوت"
              title="إعدادات الصوت"
              className={`inline-flex items-center justify-center gap-1.5 min-h-[48px] min-w-[48px] px-3 rounded-2xl text-sm font-bold border cursor-pointer ${
                showSettings ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-white/10 border-white/20 hover:bg-white/20'
              }`}
            >
              <Settings2 className="w-5 h-5" />
              <span className="hidden sm:inline">الصوت</span>
            </button>
          </div>
        </div>
      </div>

      {/* Settings */}
      {showSettings && (
        <div className="p-4 sm:p-5 bg-amber-50/60 border-b-2 border-amber-200 space-y-4">
          <div className="space-y-2">
            <label htmlFor="advisor-voice" className="block text-base font-bold text-slate-900">صوت المستشار</label>
            <div className="flex flex-col sm:flex-row gap-2">
                <select
                  id="advisor-voice"
                  value={usingCloudVoice ? (settings.voiceURI || CLOUD_VOICES[0].id) : chosenVoice?.voiceURI || ''}
                  onChange={e => updateSettings({ voiceURI: e.target.value })}
                  className="flex-1 min-w-0 min-h-[48px] px-3 bg-white border-2 border-slate-200 rounded-2xl text-base text-slate-900 focus:outline-none focus:border-emerald-600"
                >
                  {CLOUD_VOICES.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                  {voices.length > 0 && (
                    <optgroup label="أصوات الجهاز">
                      {voices.map(v => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {voiceLabel(v)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => speak('أهلاً بك، أنا مستشار أنساب عائلة الفردان. اسألني عن أي شخص في الشجرة.', null)}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-2xl text-base font-bold cursor-pointer"
                >
                  <Volume2 className="w-5 h-5" />
                  <span>جرّب الصوت</span>
                </button>
              </div>
            {usingCloudVoice && (
              <p className="text-sm text-slate-600 leading-relaxed">
                الصوت الطبيعي يحتاج إنترنت. إذا تعذّر، يكمل المستشار تلقائياً بصوت الجهاز.
              </p>
            )}
            {!usingCloudVoice && !hasNaturalVoice && (
              <div className="text-sm text-amber-950 bg-white border border-amber-200 rounded-2xl p-3 leading-relaxed space-y-1">
                <div className="font-bold">لصوت أقرب إلى صوت الإنسان:</div>
                <div>• الآيفون: الإعدادات ← تسهيلات الاستخدام ← المحتوى المنطوق ← الأصوات ← العربية ← حمّل صوت «Majed» المحسّن.</div>
                <div>• الكمبيوتر: افتح الموقع في متصفح Microsoft Edge، ففيه أصوات عربية طبيعية.</div>
                <div>• أندرويد: الإعدادات ← تحويل النص إلى كلام ← محرك Google ← ثبّت الصوت العربي.</div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[
              { key: 'autoSpeak' as const, on: 'المستشار يرد بالصوت', off: 'الرد بالصوت متوقف' },
              { key: 'slow' as const, on: 'الكلام أبطأ', off: 'سرعة الكلام عادية' },
              { key: 'largeText' as const, on: 'الخط كبير', off: 'الخط عادي' },
              { key: 'handsFree' as const, on: 'محادثة متواصلة: يستمع بعد كل سؤال منه', off: 'محادثة متواصلة متوقفة' }
            ].map(opt => {
              const on = settings[opt.key];
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  onClick={() => updateSettings({ [opt.key]: !on } as Partial<AdvisorSettings>)}
                  className={`flex items-center justify-between gap-3 min-h-[52px] px-4 rounded-2xl border-2 text-base font-bold text-right cursor-pointer ${
                    on ? 'bg-emerald-800 text-white border-emerald-800' : 'bg-white text-slate-800 border-slate-200'
                  }`}
                >
                  <span className="min-w-0">{on ? opt.on : opt.off}</span>
                  <span className={`w-11 h-6 rounded-full flex-shrink-0 relative ${on ? 'bg-amber-400' : 'bg-slate-300'}`}>
                    <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-0.5' : 'left-[22px]'}`} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="p-3 sm:p-6 bg-gradient-to-b from-[#fcfdfa] to-white space-y-4">
        {/* Conversation */}
        <div ref={threadRef} className="space-y-5 p-1" aria-live="polite">
          {messages.length === 0 ? (
            <div className="space-y-3">
              <div className="bg-white border-2 border-emerald-200 rounded-3xl rounded-tr-md px-4 py-3 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 mb-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>المستشار</span>
                </div>
                <p className={`${bubbleText} text-slate-900 font-medium`}>
                  أهلاً بك 👋 اضغط الزر الكبير وقل مثلاً: «من هو محفوظ محسن؟» ثم تابع: «وأعمامه؟» — ليس ضرورياً أن تقول «بن».
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {starters.map((s, idx) => (
                  <button
                    key={`starter-${idx}`}
                    type="button"
                    onClick={() => runQuery(s.query, s.keyA, s.keyB, s.label)}
                    className={`inline-flex items-center rounded-2xl py-2 font-bold border-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200 text-right cursor-pointer ${chipText}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map(msg =>
              msg.role === 'user' ? (
                <div key={`msg-${msg.id}`} data-user-msg className="flex justify-end scroll-mt-24">
                  <div className="max-w-[88%] bg-gradient-to-br from-emerald-800 to-emerald-900 text-white rounded-3xl rounded-tl-md px-4 py-2.5 shadow-sm">
                    <p className={`${big ? 'text-lg' : 'text-sm'} leading-relaxed whitespace-pre-line break-words font-medium`}>{msg.text}</p>
                  </div>
                </div>
              ) : (
                renderAdvisorMessage(msg.id, msg.response)
              )
            )
          )}
        </div>

        {rememberedPerson && messages.length > 0 && (
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2 min-w-0">
            <span className="flex-shrink-0">نتحدث عن:</span>
            <span className="truncate">{getQuadLineageName(rememberedPerson.key, registry.people, 4)}</span>
          </div>
        )}

        {/* Big talk button */}
        <div className="flex flex-col items-center gap-3 pt-1">
          {mode === 'listening' && (
            <div className="w-full min-h-[56px] px-4 py-3 bg-rose-50 border-2 border-rose-200 rounded-3xl text-center">
              <p className="text-lg font-bold text-rose-950 break-words">{liveTranscript || 'تكلّم الآن…'}</p>
            </div>
          )}

          <button
            type="button"
            onClick={onBigButton}
            aria-label={bigButtonLabel}
            className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center shadow-xl transition-all cursor-pointer select-none active:scale-95 ${
              mode === 'listening'
                ? 'bg-gradient-to-br from-rose-500 to-rose-700 ring-8 ring-rose-300/50'
                : mode === 'speaking'
                ? 'bg-gradient-to-br from-amber-400 to-amber-600 ring-8 ring-amber-300/50'
                : 'bg-gradient-to-br from-emerald-700 to-emerald-950 ring-8 ring-emerald-200/60 hover:ring-amber-300/60'
            }`}
          >
            {mode === 'listening' && <span className="absolute inset-0 rounded-full bg-rose-400/40 animate-ping" />}
            {mode === 'listening' ? (
              <Square className="w-11 h-11 text-white relative" fill="currentColor" />
            ) : mode === 'speaking' ? (
              <VolumeX className="w-14 h-14 text-slate-950 relative" />
            ) : (
              <Mic className="w-14 h-14 text-amber-300 relative" />
            )}
          </button>
          <div className="text-lg font-extrabold text-slate-900 text-center">{bigButtonLabel}</div>

          {notice && (
            <div className="w-full flex items-center justify-between gap-2 px-4 py-2 bg-amber-50 border border-amber-200 rounded-2xl text-base font-semibold text-amber-950">
              <span className="break-words min-w-0">{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="إغلاق"
                className="w-11 h-11 flex items-center justify-center flex-shrink-0 text-amber-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>

        {/* Typing (secondary) */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowKeyboard(v => !v);
              setTimeout(() => inputRef.current?.focus(), 60);
            }}
            className="inline-flex items-center gap-2 min-h-[48px] px-4 text-sm font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-2xl cursor-pointer"
          >
            <Keyboard className="w-5 h-5" />
            <span>{showKeyboard ? 'إخفاء الكتابة' : 'أفضّل الكتابة'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPicker(v => !v)}
            className="inline-flex items-center gap-2 min-h-[48px] px-4 text-sm font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-2xl cursor-pointer"
          >
            <Search className="w-5 h-5" />
            <span>{showPicker ? 'إخفاء البحث' : 'ابحث عن اسم'}</span>
          </button>
        </div>

        {showKeyboard && (
          <div className="flex items-center gap-2">
            <label htmlFor="voice-advisor-input" className="sr-only">اكتب سؤالك</label>
            <input
              id="voice-advisor-input"
              ref={inputRef}
              type="text"
              value={question}
              onChange={e => setQuestion(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') runQuery(question);
              }}
              enterKeyHint="send"
              placeholder={messages.length ? 'مثل: وأخواله؟' : 'مثل: من هو محفوظ محسن؟'}
              className="flex-1 min-w-0 min-h-[52px] px-4 rounded-2xl border-2 border-slate-200 bg-white text-base font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-700 focus:ring-4 focus:ring-emerald-600/15"
            />
            <button
              type="button"
              onClick={() => runQuery(question)}
              aria-label="إرسال السؤال"
              className="inline-flex items-center justify-center min-h-[52px] min-w-[52px] bg-gradient-to-r from-emerald-800 to-slate-900 text-white rounded-2xl shadow-md cursor-pointer flex-shrink-0"
            >
              <Send className="w-5 h-5 text-amber-300 -scale-x-100" />
            </button>
          </div>
        )}

        {showPicker && (
          <div className="p-3 sm:p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
            <div className="relative">
              <Search className="w-5 h-5 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={pickerSearch}
                onChange={e => setPickerSearch(e.target.value)}
                placeholder="اكتب جزءاً من الاسم…"
                aria-label="البحث عن اسم"
                className="w-full min-h-[52px] pr-11 pl-4 bg-white border-2 border-slate-200 rounded-2xl text-base font-medium text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>
            {pickedA && (
              <div className="text-sm font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2 break-words">
                للمقارنة مع: {getQuadLineageName(pickedA.key, registry.people, 4)}
              </div>
            )}
            {pickerResults.length > 0 && (
              <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
                {pickerResults.map(p => {
                  const quad = getQuadLineageName(p.key, registry.people, 4);
                  const color = BRANCH_COLORS[p.branch] || BRANCH_COLORS.b0;
                  return (
                    <div key={`pick-${p.key}`} className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-2xl">
                      <span
                        className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 overflow-hidden"
                        style={{ backgroundColor: color.bg, color: color.accent }}
                      >
                        <MemberAvatar src={p.photo} personKey={p.key} name={p.name} gender={p.gender} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-base font-bold text-slate-900 break-words">{quad}</div>
                        <div className="text-xs text-slate-500">الجيل {p.generation}</div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-1.5 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPickedA(p);
                            setPickerSearch('');
                            runQuery(`من هو ${quad}`, p.key, undefined, `من هو ${quad}؟`);
                          }}
                          className="min-h-[44px] px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold cursor-pointer"
                        >
                          اسأل
                        </button>
                        {pickedA && pickedA.key !== p.key && (
                          <button
                            type="button"
                            onClick={() => {
                              setPickerSearch('');
                              const aQuad = getQuadLineageName(pickedA.key, registry.people, 4);
                              const q = `ما صلة القرابة بين ${aQuad} و ${quad}`;
                              runQuery(q, pickedA.key, p.key, `${q}؟`);
                            }}
                            className="min-h-[44px] px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-bold cursor-pointer"
                          >
                            القرابة
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
