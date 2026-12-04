import { collection, doc, onSnapshot, setDoc, deleteDoc } from 'firebase/firestore';
import { db, isFirestoreQuotaExhausted, tripFirestoreCircuitBreaker } from './config';
import { FamilyVideo } from '../types/family';

const FAMILY_VIDEOS_COL = collection(db, 'family_videos');

function isQuotaError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return (
    err?.code === 'resource-exhausted' ||
    err?.code === 8 ||
    msg.includes('resource-exhausted') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota') ||
    msg.includes('quota')
  );
}

function sanitizeVideoPayload(video: FamilyVideo): Record<string, any> {
  const payload: Record<string, any> = {
    id: video.id,
    youtubeId: video.youtubeId,
    title: video.title,
    visibility: video.visibility === 'family' ? 'family' : 'public',
    createdAt: typeof video.createdAt === 'number' ? video.createdAt : Date.now(),
    updatedAt: typeof video.updatedAt === 'number' ? video.updatedAt : Date.now(),
  };
  if (video.description !== undefined) payload.description = video.description;
  if (video.category !== undefined) payload.category = video.category;
  if (video.year !== undefined) payload.year = video.year;
  return payload;
}

export function extractYouTubeId(input: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. Direct 11-character ID
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  let candidate: string | null = null;

  // 2. Try parsing as URL
  try {
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const urlObj = new URL(normalizedUrl);
    const host = urlObj.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const pathSeg = urlObj.pathname.split('/').filter(Boolean)[0];
      if (pathSeg) candidate = pathSeg;
    } else if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = urlObj.searchParams.get('v');
      if (vParam) {
        candidate = vParam;
      } else {
        const parts = urlObj.pathname.split('/').filter(Boolean);
        // Handle /shorts/ID, /embed/ID, /live/ID, /v/ID
        if (
          parts.length >= 2 &&
          ['shorts', 'embed', 'live', 'v'].includes(parts[0].toLowerCase())
        ) {
          candidate = parts[1];
        }
      }
    }
  } catch {
    // Fallback regex matching below
  }

  // 3. Fallback regex extraction
  if (!candidate) {
    const regex =
      /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
    const match = trimmed.match(regex);
    if (match && match[1]) {
      candidate = match[1];
    }
  }

  if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
    return candidate;
  }

  return null;
}

export function subscribeToFamilyVideos(
  onUpdate: (videos: FamilyVideo[]) => void,
  onError?: (err: any) => void
): () => void {
  let unsub: (() => void) | null = null;
  try {
    unsub = onSnapshot(
      FAMILY_VIDEOS_COL,
      (snapshot) => {
        const list: FamilyVideo[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && data.id && data.youtubeId && data.title) {
            list.push({
              id: String(data.id),
              youtubeId: String(data.youtubeId),
              title: String(data.title),
              description: typeof data.description === 'string' ? data.description : undefined,
              category: typeof data.category === 'string' ? data.category : undefined,
              year: typeof data.year === 'number' ? data.year : null,
              visibility: data.visibility === 'family' ? 'family' : 'public',
              createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
              updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
            });
          }
        });
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        onUpdate(list);
      },
      (err) => {
        if (isQuotaError(err)) {
          tripFirestoreCircuitBreaker();
        }
        if (onError) onError(err);
      }
    );
    return () => {
      if (unsub) {
        try {
          unsub();
        } catch {}
      }
    };
  } catch {
    return () => {};
  }
}

export async function saveFamilyVideo(video: FamilyVideo): Promise<void> {
  if (!video?.id) {
    throw new Error('Missing video id');
  }
  if (isFirestoreQuotaExhausted()) {
    const quotaErr: any = new Error('Firestore quota exhausted');
    quotaErr.code = 'resource-exhausted';
    throw quotaErr;
  }
  try {
    const payload = sanitizeVideoPayload(video);
    await setDoc(doc(db, 'family_videos', video.id), payload, { merge: true });
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}

export async function deleteFamilyVideo(id: string): Promise<void> {
  if (!id) {
    throw new Error('Missing video id');
  }
  if (isFirestoreQuotaExhausted()) {
    const quotaErr: any = new Error('Firestore quota exhausted');
    quotaErr.code = 'resource-exhausted';
    throw quotaErr;
  }
  try {
    await deleteDoc(doc(db, 'family_videos', id));
  } catch (err: any) {
    if (isQuotaError(err)) {
      tripFirestoreCircuitBreaker();
    }
    throw err;
  }
}
