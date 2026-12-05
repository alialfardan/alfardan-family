import React, { useState, useRef, useEffect, useMemo } from 'react';
import { FamilyTreeProcessed, ProcessedPerson } from '../types/family';
import { searchFamilyMembers, getQuadLineageName, getArabicInitial, BRANCH_COLORS } from '../data/treeManager';
import {
  askAdvisorInConversation,
  AdvisorResponse,
  AdvisorContext,
  AdvisorFollowUp
} from '../data/voiceGenealogyAdvisor';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  Send,
  Search,
  UserPlus,
  X,
  Copy,
  Check,
  ExternalLink,
  HelpCircle,
  ChevronDown,
  RotateCcw,
  MessageCircle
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

const MAX_LISTEN_SECONDS = 30;
const MAX_MESSAGES = 60;

export const SmartVoiceAdvisor: React.FC<SmartVoiceAdvisorProps> = ({
  registry,
  onSelectPerson,
  onSwitchToTree,
  isPrivacyRestricted = false
}) => {
  const [question, setQuestion] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(MAX_LISTEN_SECONDS);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Optional quick person selectors to assist or disambiguate names
  const [showQuickPicker, setShowQuickPicker] = useState<boolean>(false);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [selectedPersonA, setSelectedPersonA] = useState<ProcessedPerson | null>(null);
  const [selectedPersonB, setSelectedPersonB] = useState<ProcessedPerson | null>(null);

  // Conversation state: the thread + what the advisor remembers (last person / pair)
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const contextRef = useRef<AdvisorContext>({});
  const messageIdRef = useRef<number>(0);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Keep the newest message in view (scrolls the thread box only, not the whole page)
  useEffect(() => {
    const box = threadRef.current;
    if (box) {
      box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }, [messages]);

  // Continuous 30-second SpeechRecognition refs
  const recognitionRef = useRef<any>(null);
  const shouldKeepListeningRef = useRef<boolean>(false);
  const listenSessionStartRef = useRef<number>(0);
  const maxListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const accumulatedFinalRef = useRef<string>('');
  const latestInterimRef = useRef<string>('');

  // Clear all timers and stop recognition safely
  const cleanupRecognitionTimers = () => {
    if (maxListenTimerRef.current) {
      clearTimeout(maxListenTimerRef.current);
      maxListenTimerRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  };

  // Clean up SpeechRecognition and SpeechSynthesis on unmount
  useEffect(() => {
    return () => {
      shouldKeepListeningRef.current = false;
      cleanupRecognitionTimers();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_) {}
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Preload voices on mount for mobile/desktop browsers
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }
  }, []);

  // Speak text in fluent Arabic using browser SpeechSynthesis
  const speakArabicText = (textToSpeak: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeechError('متصفحك الحالي لا يدعم ميزة القراءة الصوتية (SpeechSynthesis).');
      return;
    }

    try {
      window.speechSynthesis.cancel();

      const cleanText = textToSpeak
        .replace(/[«»"•*—]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = 'ar-SA';
      utterance.rate = 0.96;
      utterance.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const arabicVoice =
        voices.find(
          v =>
            v.lang.toLowerCase().startsWith('ar') &&
            (v.name.includes('Majed') ||
              v.name.includes('Tarik') ||
              v.name.includes('Maged') ||
              v.name.includes('Hoda') ||
              v.name.includes('Natural') ||
              v.name.includes('Google'))
        ) || voices.find(v => v.lang.toLowerCase().startsWith('ar'));

      if (arabicVoice) {
        utterance.voice = arabicVoice;
        utterance.lang = arabicVoice.lang;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => {
        setIsSpeaking(false);
        setSpeakingId(null);
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setSpeakingId(null);
      };

      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('SpeechSynthesis error:', err);
      setIsSpeaking(false);
    }
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpeakingId(null);
  };

  // Stop listening cleanly and optionally submit the captured transcript
  const stopListeningSession = (autoSubmit: boolean = true) => {
    shouldKeepListeningRef.current = false;
    cleanupRecognitionTimers();
    setIsListening(false);
    setRemainingSeconds(MAX_LISTEN_SECONDS);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (_) {}
    }

    const fullCapturedText = `${accumulatedFinalRef.current} ${latestInterimRef.current}`
      .replace(/\s+/g, ' ')
      .trim();

    if (fullCapturedText) {
      setQuestion(fullCapturedText);
      if (autoSubmit) {
        handleRunQuery(fullCapturedText, undefined, undefined, false);
      }
    }
  };


  // Run one turn of the conversation
  const handleRunQuery = (
    customQuery?: string,
    pAKey?: string,
    pBKey?: string,
    stopMicFirst: boolean = true,
    displayText?: string
  ) => {
    if (stopMicFirst && shouldKeepListeningRef.current) {
      shouldKeepListeningRef.current = false;
      cleanupRecognitionTimers();
      setIsListening(false);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_) {}
      }
    }

    setSpeechError(null);
    stopSpeaking();

    const qToUse = (customQuery !== undefined ? customQuery : question).trim();
    if (!qToUse && !pAKey) {
      setSpeechError('اكتب سؤالك أو اضغط على المايكروفون وتحدث.');
      return;
    }

    const { response: result, context: nextContext } = askAdvisorInConversation(
      qToUse,
      registry,
      contextRef.current,
      pAKey,
      pBKey,
      isPrivacyRestricted
    );
    contextRef.current = nextContext;

    const userId = ++messageIdRef.current;
    const advisorId = ++messageIdRef.current;
    setMessages(prev =>
      [
        ...prev,
        { id: userId, role: 'user' as const, text: displayText || qToUse },
        { id: advisorId, role: 'advisor' as const, response: result }
      ].slice(-MAX_MESSAGES)
    );

    // Clear the box for the next question
    setQuestion('');
    accumulatedFinalRef.current = '';
    latestInterimRef.current = '';

    if (autoSpeak && result.spokenText) {
      setTimeout(() => {
        setSpeakingId(advisorId);
        speakArabicText(result.spokenText);
      }, 150);
    }
  };

  // Start / Stop Continuous 30-Second Microphone Voice Recognition (Web Speech API)
  const toggleVoiceRecognition = () => {
    setSpeechError(null);

    if (isListening || shouldKeepListeningRef.current) {
      stopListeningSession(true);
      return;
    }

    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setSpeechError(
        'متصفحك الحالي لا يدعم الإدخال الصوتي المباشر (Web Speech API). يمكنك استخدام متصفح Chrome أو Safari أو كتابة سؤالك نصياً.'
      );
      return;
    }

    try {
      stopSpeaking();
      cleanupRecognitionTimers();

      // Seed accumulated transcript with any text already in the input box if user is continuing
      accumulatedFinalRef.current = '';
      latestInterimRef.current = '';
      shouldKeepListeningRef.current = true;
      listenSessionStartRef.current = Date.now();
      setRemainingSeconds(MAX_LISTEN_SECONDS);
      setIsListening(true);

      const createAndStartRecognition = () => {
        if (!shouldKeepListeningRef.current) return;

        const recognition = new SpeechRecognitionAPI();
        recognition.lang = 'ar-BH'; // Arabic (Bahrain / Gulf & Classical Arabic)
        recognition.continuous = true; // Keep listening across pauses
        recognition.interimResults = true; // Live real-time word-by-word transcription
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
          if (shouldKeepListeningRef.current) {
            setIsListening(true);
            setSpeechError(null);
          }
        };

        recognition.onresult = (event: any) => {
          let sessionFinalChunk = '';
          let sessionInterimChunk = '';

          for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcriptPiece = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              sessionFinalChunk += ' ' + transcriptPiece;
            } else {
              sessionInterimChunk += transcriptPiece;
            }
          }

          if (sessionFinalChunk.trim()) {
            accumulatedFinalRef.current = `${accumulatedFinalRef.current} ${sessionFinalChunk}`
              .replace(/\s+/g, ' ')
              .trim();
          }
          latestInterimRef.current = sessionInterimChunk.trim();

          const liveDisplay = `${accumulatedFinalRef.current} ${latestInterimRef.current}`
            .replace(/\s+/g, ' ')
            .trim();

          if (liveDisplay) {
            setQuestion(liveDisplay);
          }
        };

        recognition.onerror = (event: any) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            shouldKeepListeningRef.current = false;
            cleanupRecognitionTimers();
            setIsListening(false);
            setSpeechError('يرجى السماح للمتصفح باستخدام المايكروفون لتفعيل البحث الصوتي.');
          } else if (event.error === 'audio-capture') {
            shouldKeepListeningRef.current = false;
            cleanupRecognitionTimers();
            setIsListening(false);
            setSpeechError('لم يتم العثور على مايكروفون متصل بالجهاز.');
          }
          // Ignore 'no-speech' or transient network pauses during the 30-second window so it keeps listening seamlessly
        };

        recognition.onend = () => {
          const elapsedMs = Date.now() - listenSessionStartRef.current;
          // If the browser closed recognition during a brief silence before 30 seconds are up, restart immediately!
          if (shouldKeepListeningRef.current && elapsedMs < MAX_LISTEN_SECONDS * 1000) {
            try {
              setTimeout(() => {
                if (shouldKeepListeningRef.current) {
                  createAndStartRecognition();
                }
              }, 120);
              return;
            } catch (_) {}
          }

          // Otherwise, finalize the 30-second listening session
          if (shouldKeepListeningRef.current) {
            stopListeningSession(true);
          }
        };

        recognitionRef.current = recognition;
        try {
          recognition.start();
        } catch (_) {}
      };

      createAndStartRecognition();

      // Countdown interval (updates every second)
      countdownIntervalRef.current = setInterval(() => {
        const elapsedSec = Math.floor((Date.now() - listenSessionStartRef.current) / 1000);
        const left = Math.max(0, MAX_LISTEN_SECONDS - elapsedSec);
        setRemainingSeconds(left);
        if (left <= 0) {
          stopListeningSession(true);
        }
      }, 500);

      // Hard 30-second max timer
      maxListenTimerRef.current = setTimeout(() => {
        if (shouldKeepListeningRef.current) {
          stopListeningSession(true);
        }
      }, MAX_LISTEN_SECONDS * 1000);
    } catch (err) {
      shouldKeepListeningRef.current = false;
      cleanupRecognitionTimers();
      setIsListening(false);
      setSpeechError('تعذر تشغيل المايكروفون في هذا المتصفح.');
    }
  };
  // Autocomplete results for the helper person picker
  const pickerResults = useMemo(() => {
    if (!pickerSearch.trim()) return [];
    return searchFamilyMembers(pickerSearch, registry.people, 12, { excludeFemales: isPrivacyRestricted });
  }, [pickerSearch, registry.people, isPrivacyRestricted]);

  const handleCopyResponse = (id: number, res: AdvisorResponse) => {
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

  const handleFollowUp = (fu: AdvisorFollowUp) => {
    if (fu.prefill) {
      setQuestion(fu.query);
      accumulatedFinalRef.current = fu.query;
      setTimeout(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          const end = el.value.length;
          try {
            el.setSelectionRange(end, end);
          } catch (_) {}
        }
      }, 30);
      return;
    }
    handleRunQuery(fu.query, fu.personKey, fu.personBKey, true, fu.label);
  };

  const openPerson = (key: string) => {
    if (onSelectPerson) {
      onSelectPerson(key);
    } else if (onSwitchToTree) {
      onSwitchToTree(key);
    }
  };

  const toggleExpanded = (id: number) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startNewConversation = () => {
    stopSpeaking();
    setMessages([]);
    setExpandedIds(new Set());
    contextRef.current = {};
    setSelectedPersonA(null);
    setSelectedPersonB(null);
    setQuestion('');
    accumulatedFinalRef.current = '';
    latestInterimRef.current = '';
    setSpeechError(null);
  };

  const presetQuestions = [
    {
      label: 'من هو محفوظ بن محسن؟',
      query: 'من هو محفوظ بن محسن',
      keyA: 'o17',
      keyB: undefined as string | undefined
    },
    {
      label: 'ما صلة القرابة بين محمد بن فردان وحسين بن فردان؟',
      query: 'ما صلة القرابة بين محمد بن فردان و حسين بن فردان',
      keyA: 'o4',
      keyB: 'o15'
    },
    {
      label: 'ما صلة القرابة بين محمد بن فردان وعبدالله بن فردان؟',
      query: 'ما صلة القرابة بين محمد بن فردان و عبدالله بن فردان',
      keyA: 'o4',
      keyB: 'o13'
    },
    {
      label: 'حدثني عن فروع العائلة',
      query: 'حدثني عن أصول وفروع شجرة عائلة الفردان',
      keyA: undefined as string | undefined,
      keyB: undefined as string | undefined
    }
  ];

  const toneStyles: Record<string, { bg: string; border: string; title: string; badgeBg: string; badgeText: string }> = {
    emerald: {
      bg: 'bg-emerald-50/70',
      border: 'border-emerald-200',
      title: 'text-emerald-950',
      badgeBg: 'bg-emerald-800',
      badgeText: 'text-white'
    },
    rose: {
      bg: 'bg-rose-50/60',
      border: 'border-rose-200',
      title: 'text-rose-950',
      badgeBg: 'bg-rose-700',
      badgeText: 'text-white'
    },
    amber: {
      bg: 'bg-amber-50/70',
      border: 'border-amber-200',
      title: 'text-amber-950',
      badgeBg: 'bg-amber-700',
      badgeText: 'text-white'
    },
    indigo: {
      bg: 'bg-indigo-50/60',
      border: 'border-indigo-200',
      title: 'text-indigo-950',
      badgeBg: 'bg-indigo-700',
      badgeText: 'text-white'
    },
    slate: {
      bg: 'bg-slate-50',
      border: 'border-slate-200',
      title: 'text-slate-900',
      badgeBg: 'bg-slate-700',
      badgeText: 'text-white'
    }
  };

  const lastAdvisorId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'advisor') return messages[i].id;
    }
    return null;
  })();

  const rememberedPerson = contextRef.current.personKey ? registry.people.get(contextRef.current.personKey) : undefined;

  const renderAdvisorMessage = (id: number, res: AdvisorResponse) => {
    const isLatest = id === lastAdvisorId;
    const isExpanded = expandedIds.has(id);
    const isThisSpeaking = isSpeaking && speakingId === id;
    // Small talk / clarification replies have a single section that repeats the bubble text
    const hasDetails = res.queryType !== 'not_found' || res.sections.length > 1;
    const bubbleText =
      res.followUpPrompt && !res.spokenText.includes(res.followUpPrompt)
        ? `${res.spokenText}\n${res.followUpPrompt}`
        : res.spokenText;

    return (
      <div key={`msg-${id}`} className="flex items-start gap-2 max-w-full">
        <div className="hidden sm:flex w-8 h-8 rounded-full bg-gradient-to-br from-emerald-800 to-emerald-950 text-amber-300 items-center justify-center flex-shrink-0 shadow-sm">
          <Sparkles className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="bg-white border border-emerald-200 rounded-3xl rounded-tr-md px-4 py-3 shadow-sm">
            <div className="text-[11px] font-bold text-emerald-800 mb-1">{res.title}</div>
            <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line break-words font-medium">
              {bubbleText}
            </p>

            {/* Message actions */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
              {isThisSpeaking ? (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-xs font-bold cursor-pointer"
                >
                  <VolumeX className="w-4 h-4" />
                  <span>إيقاف</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSpeakingId(id);
                    speakArabicText(res.spokenText);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-2xl text-xs font-extrabold cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>استماع</span>
                </button>
              )}

              {hasDetails && (
                <button
                  type="button"
                  onClick={() => toggleExpanded(id)}
                  aria-expanded={isExpanded}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-2xl text-xs font-bold cursor-pointer"
                >
                  <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                  <span>{isExpanded ? 'إخفاء التحليل' : 'التحليل الكامل'}</span>
                </button>
              )}

              {hasDetails && (
                <button
                  type="button"
                  onClick={() => handleCopyResponse(id, res)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-2xl text-xs font-bold cursor-pointer"
                  title="نسخ الإجابة الكاملة"
                >
                  {copiedId === id ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                  <span className="hidden sm:inline">{copiedId === id ? 'تم النسخ' : 'نسخ'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Clarification: the name matches several people */}
          {res.clarification && (
            <div className="bg-amber-50 border border-amber-200 rounded-3xl p-3 space-y-2">
              <div className="text-xs font-bold text-amber-950 break-words">{res.clarification.question}</div>
              <div className="flex flex-col gap-1.5">
                {res.clarification.options.map(opt => {
                  const person = registry.people.get(opt.personKey);
                  const branchColor = person ? BRANCH_COLORS[person.branch] || BRANCH_COLORS.b0 : BRANCH_COLORS.b0;
                  return (
                    <button
                      key={`clar-${id}-${opt.personKey}`}
                      type="button"
                      disabled={!isLatest}
                      onClick={() => handleRunQuery(res.clarification!.originalQuery, opt.personKey, undefined, true, opt.label)}
                      className="flex items-center gap-2 min-h-[44px] px-3 py-2 bg-white hover:bg-amber-100/70 disabled:opacity-60 disabled:cursor-default border border-amber-300 rounded-2xl text-xs font-bold text-slate-800 text-right cursor-pointer"
                    >
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0"
                        style={{ backgroundColor: branchColor.bg, color: branchColor.accent }}
                      >
                        {getArabicInitial(person?.name || opt.label)}
                      </span>
                      <span className="flex-1 min-w-0 break-words">{opt.label}</span>
                      <span className="text-[10px] text-slate-500 flex-shrink-0">الجيل {opt.generation}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full structured analysis (collapsible) */}
          {hasDetails && isExpanded && (
            <div className="space-y-2.5">
              {res.sections.map((sec, idx) => {
                const style = toneStyles[sec.tone || 'emerald'] || toneStyles.emerald;
                return (
                  <div key={`sec-${id}-${idx}`} className={`p-3.5 sm:p-4 rounded-2xl border ${style.bg} ${style.border} space-y-1.5`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h5 className={`text-sm font-extrabold font-['Alexandria'] ${style.title}`}>{sec.heading}</h5>
                      {sec.badge && (
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${style.badgeBg} ${style.badgeText}`}>
                          {sec.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line break-words font-medium">
                      {sec.content}
                    </p>
                  </div>
                );
              })}

              {/* Other people with a similar name */}
              {res.alternativeCandidates && res.alternativeCandidates.length > 0 && (
                <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-2xl space-y-2">
                  <div className="text-xs font-bold text-amber-950">أفراد آخرون بأسماء مشابهة:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {res.alternativeCandidates.map(cand => {
                      const quad = getQuadLineageName(cand.key, registry.people, 4);
                      return (
                        <button
                          key={`alt-${id}-${cand.key}`}
                          type="button"
                          onClick={() => handleRunQuery(`من هو ${quad}`, cand.key, undefined, true, quad)}
                          className="inline-flex items-center min-h-[44px] px-3 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-2xl text-xs font-bold text-slate-800 text-right break-words cursor-pointer"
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

          {/* Open the matched person(s) in the tree */}
          {(res.matchedPrimaryPerson || res.matchedSecondaryPerson) && (
            <div className="flex flex-wrap gap-1.5">
              {res.matchedPrimaryPerson && (
                <button
                  type="button"
                  onClick={() => openPerson(res.matchedPrimaryPerson!.key)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 bg-emerald-800 hover:bg-emerald-900 text-white rounded-2xl text-xs font-bold cursor-pointer"
                >
                  <span>فتح سجل «{res.matchedPrimaryPerson.name}»</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
              {res.matchedSecondaryPerson && (
                <button
                  type="button"
                  onClick={() => openPerson(res.matchedSecondaryPerson!.key)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 bg-amber-700 hover:bg-amber-800 text-white rounded-2xl text-xs font-bold cursor-pointer"
                >
                  <span>فتح سجل «{res.matchedSecondaryPerson.name}»</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Suggested next questions (only under the latest answer) */}
          {isLatest && res.followUps && res.followUps.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {res.followUps.map((fu, idx) => (
                <button
                  key={`fu-${id}-${idx}`}
                  type="button"
                  onClick={() => handleFollowUp(fu)}
                  className={`inline-flex items-center min-h-[44px] px-3.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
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
      </div>
    );
  };

  return (
    <section
      id="smart-voice-advisor-section"
      aria-label="المستشار الصوتي الذكي للأنساب"
      className="bg-white rounded-3xl border-2 border-amber-500/40 shadow-xl overflow-hidden font-['Readex_Pro',sans-serif] transition-all"
    >
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 p-5 sm:p-7 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-10 -mt-10 w-44 h-44 bg-amber-400/15 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 -ml-10 -mb-10 w-44 h-44 bg-emerald-400/15 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-400/20 border border-amber-300/40 text-amber-300 rounded-full text-xs font-bold">
              <MessageCircle className="w-3.5 h-3.5 text-amber-400" />
              <span>المستشار الذكي للأنساب · محادثة</span>
            </div>

            <h3 className="text-lg sm:text-2xl font-extrabold font-['Alexandria'] text-white">
              حاور المستشار عن الأنساب بصوتك أو كتابةً
            </h3>

            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
              اسأل عن أي فرد من {registry.stats.totalCount} اسماً، ثم تابع: «وأخواله؟»، «متى توفي؟»، «وش علاقته بفلان؟» — المستشار يتذكر من تتحدثان عنه، ويسألك إن كان الاسم مكرراً.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setAutoSpeak(prev => !prev)}
              aria-pressed={autoSpeak}
              className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer ${
                autoSpeak
                  ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-md'
                  : 'bg-white/10 text-emerald-100 border-white/20 hover:bg-white/20'
              }`}
              title="قراءة كل إجابة بالصوت تلقائياً"
            >
              <Volume2 className="w-4 h-4" />
              <span>{autoSpeak ? 'الرد الصوتي: مفعّل' : 'تفعيل الرد الصوتي'}</span>
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={startNewConversation}
                className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-2xl text-xs font-bold border bg-white/10 text-white border-white/20 hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>محادثة جديدة</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="p-3 sm:p-6 bg-gradient-to-b from-[#fcfdfa] to-white space-y-4">
        {/* Conversation thread */}
        <div
          ref={threadRef}
          className="max-h-[62vh] overflow-y-auto overflow-x-hidden overscroll-contain space-y-4 p-1 sm:p-2"
          aria-live="polite"
        >
          {messages.length === 0 ? (
            <div className="flex items-start gap-2">
              <div className="hidden sm:flex w-8 h-8 rounded-full bg-gradient-to-br from-emerald-800 to-emerald-950 text-amber-300 items-center justify-center flex-shrink-0 shadow-sm">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="bg-white border border-emerald-200 rounded-3xl rounded-tr-md px-4 py-3 shadow-sm">
                  <p className="text-sm text-slate-800 leading-relaxed font-medium">
                    أهلاً بك 👋 أنا مستشار أنساب عائلة الفردان. اسألني عن أي شخص، ثم تابع بأسئلة قصيرة مثل «وأعمامه؟» أو «وأبناؤه؟».
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500 pt-1">
                  <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span>جرّب:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {presetQuestions.map((preset, idx) => (
                    <button
                      key={`preset-q-${idx}`}
                      type="button"
                      onClick={() => handleRunQuery(preset.query, preset.keyA, preset.keyB, true, preset.label)}
                      className="inline-flex items-center min-h-[44px] px-3.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-full text-xs font-bold text-right cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map(msg =>
              msg.role === 'user' ? (
                <div key={`msg-${msg.id}`} className="flex justify-end">
                  <div className="max-w-[85%] bg-gradient-to-br from-emerald-800 to-emerald-900 text-white rounded-3xl rounded-tl-md px-4 py-2.5 shadow-sm">
                    <p className="text-sm leading-relaxed whitespace-pre-line break-words font-medium">{msg.text}</p>
                  </div>
                </div>
              ) : (
                renderAdvisorMessage(msg.id, msg.response)
              )
            )
          )}
        </div>

        {/* Who the advisor is talking about now */}
        {rememberedPerson && messages.length > 0 && (
          <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2 min-w-0">
            <span className="flex-shrink-0">نتحدث الآن عن:</span>
            <span className="truncate">{getQuadLineageName(rememberedPerson.key, registry.people, 4)}</span>
          </div>
        )}

        {/* Input row: text + mic + send */}
        <div className="space-y-2.5">
          <label htmlFor="voice-advisor-input" className="sr-only">
            اكتب سؤالك للمستشار
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                id="voice-advisor-input"
                ref={inputRef}
                type="text"
                value={question}
                onChange={e => {
                  setQuestion(e.target.value);
                  accumulatedFinalRef.current = e.target.value;
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    handleRunQuery();
                  }
                }}
                enterKeyHint="send"
                placeholder={messages.length > 0 ? 'تابع السؤال… مثل: وأخواله؟' : 'اكتب سؤالك… مثل: من هو محفوظ بن محسن؟'}
                className={`w-full min-h-[48px] pr-4 pl-10 py-3 rounded-2xl border-2 text-sm font-medium text-slate-900 placeholder-slate-400 focus:outline-none transition-all ${
                  isListening
                    ? 'border-rose-500 bg-rose-50/40 ring-4 ring-rose-500/20'
                    : 'border-slate-200 bg-white focus:border-emerald-700 focus:ring-4 focus:ring-emerald-600/15'
                }`}
              />
              {question && (
                <button
                  type="button"
                  onClick={() => {
                    setQuestion('');
                    accumulatedFinalRef.current = '';
                    latestInterimRef.current = '';
                    setSpeechError(null);
                  }}
                  className="absolute left-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 cursor-pointer"
                  title="مسح السؤال"
                  aria-label="مسح السؤال"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Microphone (continuous listening up to 30 seconds) */}
            <button
              type="button"
              onClick={toggleVoiceRecognition}
              aria-label={isListening ? 'إنهاء الاستماع وإرسال السؤال' : 'التحدث بالصوت'}
              className={`relative inline-flex items-center justify-center gap-2 min-h-[48px] min-w-[48px] px-3 sm:px-4 rounded-2xl font-bold text-sm transition-all cursor-pointer flex-shrink-0 ${
                isListening
                  ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow-lg shadow-rose-500/30 ring-4 ring-rose-500/40 animate-pulse'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-950 border-2 border-amber-300'
              }`}
              title={isListening ? 'اضغط عند الانتهاء من سؤالك' : 'التحدث بالصوت (حتى 30 ثانية)'}
            >
              {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5 text-amber-700" />}
              <span className="hidden sm:inline">{isListening ? `${remainingSeconds}ث` : 'تحدث'}</span>
            </button>

            {/* Send */}
            <button
              type="button"
              onClick={() => handleRunQuery()}
              aria-label="إرسال السؤال"
              className="inline-flex items-center justify-center gap-2 min-h-[48px] min-w-[48px] px-3 sm:px-5 bg-gradient-to-r from-emerald-800 to-slate-900 hover:from-emerald-900 hover:to-black text-white rounded-2xl font-bold text-sm shadow-md transition-all cursor-pointer flex-shrink-0"
            >
              <Send className="w-5 h-5 text-amber-300 -scale-x-100" />
              <span className="hidden sm:inline">إرسال</span>
            </button>
          </div>

          {/* Listening banner */}
          {isListening && (
            <div className="p-3 bg-gradient-to-r from-rose-50 via-red-50 to-amber-50 border-2 border-rose-300 rounded-2xl space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-rose-900">
                  <span className="relative flex h-3 w-3 flex-shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-600 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-600" />
                  </span>
                  <span>أستمع إليك… تحدث براحتك</span>
                </div>
                <span className="px-2.5 py-0.5 bg-rose-600 text-white rounded-full text-[11px] font-bold">
                  متبقٍ {remainingSeconds} ثانية
                </span>
              </div>
              <div className="w-full h-1.5 bg-rose-200/80 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-rose-600 to-amber-500 transition-all duration-500"
                  style={{ width: `${Math.max(4, (remainingSeconds / MAX_LISTEN_SECONDS) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Error / Info Notice */}
          {speechError && (
            <div className="flex items-center justify-between gap-2 px-4 py-2 bg-amber-50 border border-amber-200 rounded-2xl text-xs font-semibold text-amber-900">
              <span className="break-words min-w-0">{speechError}</span>
              <button
                type="button"
                onClick={() => setSpeechError(null)}
                aria-label="إغلاق"
                className="w-9 h-9 flex items-center justify-center flex-shrink-0 text-amber-700 hover:text-amber-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowQuickPicker(prev => !prev)}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-bold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 rounded-2xl transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{showQuickPicker ? 'إخفاء اختيار الأسماء' : 'اختيار شخص من الشجرة بالبحث'}</span>
          </button>
        </div>

        {/* Optional Quick Person Picker for 100% precision */}
        {showQuickPicker && (
          <div className="p-3 sm:p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-700">
                ابحث عن الاسم، ثم اختر «اسأل عنه» أو «قارن» مع شخص ثانٍ:
              </span>
              {(selectedPersonA || selectedPersonB) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPersonA(null);
                    setSelectedPersonB(null);
                  }}
                  className="min-h-[44px] px-2 text-[11px] font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                >
                  إعادة تعيين
                </button>
              )}
            </div>

            {selectedPersonA && (
              <div className="inline-flex items-center gap-2 max-w-full px-3 py-1.5 bg-emerald-100 border border-emerald-300 text-emerald-950 rounded-xl text-xs font-bold">
                <span className="truncate">الطرف الأول: {getQuadLineageName(selectedPersonA.key, registry.people, 4)}</span>
                <button
                  type="button"
                  onClick={() => setSelectedPersonA(null)}
                  aria-label="إزالة الطرف الأول"
                  className="w-8 h-8 flex items-center justify-center flex-shrink-0 text-emerald-700 hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={pickerSearch}
                onChange={e => setPickerSearch(e.target.value)}
                placeholder="اكتب اسم الفرد…"
                className="w-full min-h-[44px] pr-10 pl-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            {pickerResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pt-1">
                {pickerResults.map(p => {
                  const quad = getQuadLineageName(p.key, registry.people, 4);
                  return (
                    <div
                      key={`voice-picker-${p.key}`}
                      className="flex items-center justify-between gap-2 p-2 bg-white border border-slate-200 rounded-xl text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{quad}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          الجيل {p.generation} · {p.branchName}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPersonA(p);
                            setPickerSearch('');
                            handleRunQuery(`من هو ${quad}`, p.key, undefined, true, `من هو ${quad}؟`);
                          }}
                          className="min-h-[44px] px-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          اسأل
                        </button>
                        {selectedPersonA && selectedPersonA.key !== p.key && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPersonB(p);
                              setPickerSearch('');
                              const aQuad = getQuadLineageName(selectedPersonA.key, registry.people, 4);
                              const q = `ما صلة القرابة بين ${aQuad} و ${quad}`;
                              handleRunQuery(q, selectedPersonA.key, p.key, true, `${q}؟`);
                            }}
                            className="min-h-[44px] px-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            قارن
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
