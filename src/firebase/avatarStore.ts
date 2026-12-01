import { collection, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { db } from './config';

export function compressAvatarDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxSide = 400;
        let width = img.width || maxSide;
        let height = img.height || maxSide;

        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('canvas-context-failed'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.8);
        resolve(compressed);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('image-load-failed'));
    img.src = dataUrl;
  });
}

export async function saveAvatarToCloud(key: string, rawDataUrl: string): Promise<string> {
  const dataUrl = await compressAvatarDataUrl(rawDataUrl);
  if (dataUrl.length > 250000) {
    const err: any = new Error('Avatar dataUrl exceeds 250000 characters');
    err.code = 'image-too-large';
    throw err;
  }
  await setDoc(doc(db, 'member_avatars', key), {
    key,
    dataUrl,
    updatedAt: Date.now()
  });
  return dataUrl;
}

export async function deleteAvatarFromCloud(key: string): Promise<void> {
  await deleteDoc(doc(db, 'member_avatars', key));
}

export function subscribeToCloudAvatars(
  onUpdate: (avatars: Record<string, string>) => void
): () => void {
  return onSnapshot(
    collection(db, 'member_avatars'),
    (snapshot) => {
      const map: Record<string, string> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const k = data?.key || docSnap.id;
        if (k && typeof data?.dataUrl === 'string' && data.dataUrl) {
          map[k] = data.dataUrl;
        }
      });
      onUpdate(map);
    },
    (err) => {
      console.warn('member_avatars subscription error:', err);
    }
  );
}
