/**
 * قاعدة push_tokens على محاكي Firebase (demo-alfardan، بلا إنتاج): bash tests/push/run.sh
 */
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, deleteDoc, serverTimestamp, collection, getDocs } from 'firebase/firestore';
import { getAuth, connectAuthEmulator, signInAnonymously } from 'firebase/auth';

const app = initializeApp({ projectId: 'demo-alfardan', apiKey: 'demo-key', appId: 'demo-push' }, 'push');
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

let pass = 0, fail = 0;
const ok = (name: string, c: boolean) => { c ? pass++ : fail++; console.log(c ? '✅' : '❌', name); };
const denied = async (fn: () => Promise<unknown>) => { try { await fn(); return false; } catch (e: any) { return e?.code === 'permission-denied'; } };
const H = 'a'.repeat(40);
const T = 'fcm-token-' + 'x'.repeat(140);
const good = () => ({ t: T, at: serverTimestamp(), p: 'android' });

(async () => {
  ok('بلا هوية: لا تسجيل', await denied(() => setDoc(doc(db, 'push_tokens', H), good())));
  await signInAnonymously(auth);
  let e = ''; try { await setDoc(doc(db, 'push_tokens', H), good()); } catch (x: any) { e = x.code; }
  ok('زائر مجهول: يسجّل جهازه', e === '');
  ok('زائر: يجدّد الرقم نفسه', !(await denied(() => setDoc(doc(db, 'push_tokens', H), good()))));
  ok('زائر: لا يقرأ رقماً', await denied(() => getDoc(doc(db, 'push_tokens', H))));
  ok('زائر: لا يسرد الأرقام', await denied(() => getDocs(collection(db, 'push_tokens'))));
  ok('زائر: لا يحذف', await denied(() => deleteDoc(doc(db, 'push_tokens', H))));
  ok('اسم مستند غير بصمة: مرفوض', await denied(() => setDoc(doc(db, 'push_tokens', 'hello'), good())));
  ok('حقل زائد: مرفوض', await denied(() => setDoc(doc(db, 'push_tokens', 'b'.repeat(40)), { ...good(), name: 'x' })));
  ok('وقت مزوّر: مرفوض', await denied(() => setDoc(doc(db, 'push_tokens', 'c'.repeat(40)), { t: T, at: new Date(0), p: 'ios' })));
  ok('رقم قصير جداً: مرفوض', await denied(() => setDoc(doc(db, 'push_tokens', 'd'.repeat(40)), { t: 'x', at: serverTimestamp(), p: 'ios' })));
  ok('رقم ضخم: مرفوض', await denied(() => setDoc(doc(db, 'push_tokens', 'e'.repeat(40)), { t: 'x'.repeat(700), at: serverTimestamp(), p: 'ios' })));
  ok('زائر: لا يكتب في notifications', await denied(() => setDoc(doc(db, 'notifications', 'n1'), { title: 'x', body: 'y', createdAt: 1 })));
  console.log(`النتيجة: ${pass}/${pass + fail}`);
  process.exit(fail ? 1 : 0);
})();
