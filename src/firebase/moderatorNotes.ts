/**
 * مذكرات ومهام المشرفين: يكتبها المشرف العام لكل مشرف، وتظهر للمشرف في رسالة الترحيب عند فتح الموقع.
 * المستند: moderator_notes/{uid} = { items: [{ id, text, createdAt }], progress: { [id]: وقت البدء }, done: { [id]: وقت الإنجاز }, updatedAt }
 * القواعد: يقرؤه المالك وصاحبه فقط؛ يكتبه المالك؛ والمشرف يغيّر حالة المهمة فقط (progress و done).
 */
import { doc, getDoc, onSnapshot, setDoc, updateDoc, arrayUnion, arrayRemove, deleteField } from 'firebase/firestore';
import { db } from './config';

export const NOTES_COLLECTION = 'moderator_notes';

export interface ModeratorNote {
  id: string;
  text: string;
  createdAt: number;
}

export interface ModeratorNotesDoc {
  items: ModeratorNote[];
  done: Record<string, number>;
  progress: Record<string, number>;
  updatedAt?: number;
}

export type NoteStatus = 'open' | 'progress' | 'done';

export const EMPTY_NOTES: ModeratorNotesDoc = { items: [], done: {}, progress: {} };
const EMPTY = EMPTY_NOTES;

export function noteStatus(d: ModeratorNotesDoc, id: string): NoteStatus {
  return d.done[id] ? 'done' : d.progress[id] ? 'progress' : 'open';
}

function normalize(d: any): ModeratorNotesDoc {
  const items: ModeratorNote[] = Array.isArray(d?.items)
    ? d.items.filter((x: any) => x && typeof x.id === 'string' && typeof x.text === 'string')
    : [];
  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const map = (x: any) => (x && typeof x === 'object' ? x : {});
  return { items, done: map(d?.done), progress: map(d?.progress), updatedAt: d?.updatedAt };
}

/** قراءة واحدة (للمشرف عند فتح الموقع). */
export async function loadModeratorNotes(uid: string): Promise<ModeratorNotesDoc> {
  const snap = await getDoc(doc(db, NOTES_COLLECTION, uid));
  return snap.exists() ? normalize(snap.data()) : EMPTY;
}

/** متابعة مباشرة (للمشرف العام في صفحة مهام المشرف). */
export function subscribeModeratorNotes(uid: string, onData: (d: ModeratorNotesDoc) => void, onError?: (e: unknown) => void): () => void {
  return onSnapshot(
    doc(db, NOTES_COLLECTION, uid),
    (snap) => onData(snap.exists() ? normalize(snap.data()) : EMPTY),
    (e) => onError?.(e)
  );
}

/** المشرف العام: إضافة مذكرة. */
export async function addModeratorNote(uid: string, text: string): Promise<void> {
  const clean = text.trim().slice(0, 1000);
  if (!clean) return;
  const note: ModeratorNote = { id: `n_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: clean, createdAt: Date.now() };
  await setDoc(doc(db, NOTES_COLLECTION, uid), { items: arrayUnion(note), updatedAt: Date.now() }, { merge: true });
}

/** المشرف العام: حذف مذكرة. */
export async function deleteModeratorNote(uid: string, note: ModeratorNote): Promise<void> {
  await updateDoc(doc(db, NOTES_COLLECTION, uid), {
    items: arrayRemove(note),
    [`done.${note.id}`]: deleteField(),
    [`progress.${note.id}`]: deleteField(),
    updatedAt: Date.now()
  });
}

/** المشرف (أو المالك): حالة المهمة — مفتوحة، أو جاري الإنجاز، أو أُنجزت. */
export async function setModeratorNoteStatus(uid: string, noteId: string, status: NoteStatus): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, NOTES_COLLECTION, uid), {
    [`progress.${noteId}`]: status === 'progress' ? now : deleteField(),
    [`done.${noteId}`]: status === 'done' ? now : deleteField()
  });
}

export async function setModeratorNoteDone(uid: string, noteId: string, done: boolean): Promise<void> {
  return setModeratorNoteStatus(uid, noteId, done ? 'done' : 'open');
}
