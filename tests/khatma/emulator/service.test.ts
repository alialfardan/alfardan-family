/**
 * اختبارات الختمة الفعلية على محاكي Firebase (مشروع demo-alfardan، بلا أي اتصال بالإنتاج):
 * طبقة البيانات الحقيقية + قواعد firestore.rules الحقيقية، بأربعة مستخدمين مستقلين:
 *   a وb: زائران بهوية مجهولة على جهازين مختلفين، mod: مشرف، owner: المالك.
 * التشغيل: bash tests/khatma/emulator/run.sh
 */
import fs from 'node:fs';

const ACTORS = process.env.ACTORS!;
const P = 'demo-alfardan';
const FS = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`;
const OWNER_UID = '4uU1cbuiMVeCNe7RvHM3vl08IR13';

type Svc = typeof import('../../../src/khatma/khatmaService');
type Seg = typeof import('../../../src/khatma/segments');
const load = async (a: string) => {
  const svc: Svc = await import(`${ACTORS}/${a}/khatmaService.ts`);
  const cfg = await import(`${ACTORS}/${a}/testConfig.ts`);
  return { svc, cfg };
};

const results: Array<{ n: string; name: string; ok: boolean; note?: string }> = [];
const check = (n: string, name: string, ok: boolean, note = '') => {
  results.push({ n, name, ok, note });
  console.log(ok ? '✅' : '❌', n, name, note);
};
const throwsKhatma = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return '';
  } catch (e: any) {
    return String(e?.message || e?.code || e);
  }
};
const denied = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return false;
  } catch (e: any) {
    return e?.code === 'permission-denied' || /PERMISSION_DENIED|permission/i.test(String(e?.message));
  }
};

// ===== أدوات المحاكي (خارج القواعد: «Bearer owner» للتهيئة والتقادم فقط) =====
const bypass = { 'content-type': 'application/json', Authorization: 'Bearer owner' };
const toVal = (v: any): any =>
  v === null ? { nullValue: null }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'string' ? { stringValue: v }
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toVal) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toVal(x)])) } };
async function put(path: string, fields: Record<string, any>, mask?: string[]) {
  const q = mask ? '?' + mask.map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`).join('&') : '';
  const r = await fetch(`${FS}/${path}${q}`, { method: 'PATCH', headers: bypass, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toVal(v)])) }) });
  if (!r.ok) throw new Error(`seed ${path} ${r.status} ${await r.text()}`);
}
async function getRaw(path: string) {
  const r = await fetch(`${FS}/${path}`, { headers: bypass });
  return r.ok ? r.json() : null;
}
async function createAuthUser(localId: string, email: string) {
  await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${P}/accounts`, {
    method: 'POST',
    headers: bypass,
    body: JSON.stringify({ localId, email, password: 'Test-Pass-123' })
  });
}

async function main() {
  const seg: Seg = await import(`${ACTORS}/a/segments.ts`);
  const { SEGS, SEG_COUNT, segsOfJuz, segsOfPage, segsOfSurah, surahsInJuz, pagesOfSegs, donePages } = seg;

  await createAuthUser(OWNER_UID, 'owner@test.invalid');
  await createAuthUser('mod-uid-test', 'mod@test.invalid');
  await put('admin_roles/mod-uid-test', { role: 'moderator', active: true, name: 'مشرف اختبار' });

  const A = await load('a');
  const B = await load('b');
  const MOD = await load('mod');
  const OWN = await load('owner');
  const { signInWithEmailAndPassword } = await import('firebase/auth');
  await signInWithEmailAndPassword(OWN.cfg.auth, 'owner@test.invalid', 'Test-Pass-123');
  await signInWithEmailAndPassword(MOD.cfg.auth, 'mod@test.invalid', 'Test-Pass-123');
  const { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, serverTimestamp } = await import('firebase/firestore');
  const read = async (id: string) => A.svc.decodeKhatma(id, (await getDoc(doc(A.cfg.db, 'khatmas', id))).data());

  // ===== 1، 48، 49: ختمة قديمة من الإصدار الأول =====
  const rdOld = '1'.repeat(21) + '0'.repeat(583); // الجزء الأول مقروء
  await put('khatmas/oldv1khatma', { personKey: 'o70', name: 'اختبار قديم', female: false, status: 'open', rd: rdOld, res: { x1: { t: Date.now(), d: 'olddevice01', r: [30, 35] } }, readers: 3, round: 1, doneCount: 0, info: {} });
  const old = await read('oldv1khatma');
  check('1', 'فتح ختمة قديمة: تُقرأ وتُعرض صفحاتها', old.v === 1 && donePages(old.sg) === 21 && old.listed === true);
  check('1b', 'الزائر لا يحجز في ختمة قديمة قبل ترقيتها (رسالة واضحة)', /التحديث/.test(await throwsKhatma(() => A.svc.reserveSegs('oldv1khatma', segsOfPage(30)))));
  const up = await OWN.svc.upgradeKhatmaV1('oldv1khatma');
  const oldRaw: any = await getRaw('documents/khatmas/oldv1khatma'.replace('documents/', ''));
  const afterUp = await read('oldv1khatma');
  check('48', 'ترقية القديمة تحفظ الرابط نفسه (المعرّف) ويصبح الإصدار 2', afterUp.id === 'oldv1khatma' && afterUp.v === 2);
  check('49', 'بيانات القديمة محفوظة: rd وres القديمان باقيان، والصفحات المقروءة نفسها', oldRaw?.fields?.rd?.stringValue === rdOld && !!oldRaw?.fields?.res && donePages(afterUp.sg) === 21 && up.segs === segsOfJuz(1).length);
  const truthOld = await getDocs(collection(A.cfg.db, 'khatmas', 'oldv1khatma', 'rounds', '1', 'segs'));
  check('49b', 'الحقيقة بعد الترقية: مستند مقروء لكل مقطع من الجزء الأول', truthOld.size === segsOfJuz(1).length);

  // ===== 2: ختمة جديدة، ومنع التكرار المتزامن =====
  const [id1, id2] = await Promise.all([
    OWN.svc.createKhatma('o71', 'المرحوم اختبار', false, OWNER_UID, { deathDate: '2020-01-01' }),
    MOD.svc.createKhatma('o71', 'المرحوم اختبار', false, 'mod-uid-test', {})
  ]);
  check('2', 'إنشاء ختمة جديدة', !!id1);
  check('2b', 'مشرفان ينشئان ختمة الشخص نفسه في اللحظة نفسها: ختمة واحدة', id1 === id2, `${id1} ${id2}`);
  const K = id1;
  let k = await read(K);
  check('31', 'لا يظهر المتوفى في صفحة المتابعة بمجرد إنشاء الرابط', k.listed === false);
  check('42a', 'الزائر بلا هوية لا ينشئ ختمة', await denied(() => setDoc(doc(A.cfg.db, 'khatmas', 'hackx'), { personKey: 'o1', status: 'open' })));

  // ===== 3، 4: كل جزء ثم حجز جزء كامل =====
  let allJuzOk = true;
  for (let j = 1; j <= 30; j++) {
    const segs = segsOfJuz(j);
    const pages = pagesOfSegs(segs);
    if (!segs.length || !pages.length) allJuzOk = false;
  }
  check('3', 'اختيار كل جزء من الثلاثين يعطي مقاطعه وصفحاته', allJuzOk);
  const r4 = await A.svc.reserveSegs(K, segsOfJuz(2));
  k = await read(K);
  check('4', 'حجز جزء كامل (الجزء 2)', r4.segs.length === segsOfJuz(2).length && Object.keys(k.rs).length === 1);
  check('31b', 'الحجز وحده لا يُظهر المتوفى في صفحة المتابعة', k.listed === false);
  check('12', 'منع حجز المحجوز لغيري', /سبقك/.test(await throwsKhatma(() => B.svc.reserveSegs(K, segsOfJuz(2)))));

  // ===== 5، 6: سورة داخل جزء، وسورة تمتد عبر جزأين =====
  const j3 = surahsInJuz(3); // آخر البقرة + أول آل عمران
  check('6a', 'الجزء 3: البقرة (253–286) وآل عمران (1–92) نطاقان صحيحان', j3.length === 2 && j3[0].surah === 2 && j3[0].fromAyah === 253 && j3[1].surah === 3 && j3[1].toAyah === 92, JSON.stringify(j3.map((x) => [x.surah, x.fromAyah, x.toAyah])));
  const r5 = await B.svc.reserveSegs(K, j3[1].segs);
  check('5', 'اختيار سورة داخل جزء (آل عمران في الجزء 3)', r5.segs.length === j3[1].segs.length);
  const imran = segsOfSurah(3);
  const r6 = await B.svc.reserveSegs(K, imran);
  check('6', 'سورة تمتد عبر جزأين: يُحجز الباقي منها فقط (الجزء 4)', r6.segs.every((i) => SEGS[i].juz === 4) && r6.segs.length === imran.length - j3[1].segs.length);
  await B.svc.cancelReservation(K, r6.rid);

  // ===== 7: صفحة فيها سورتان =====
  const shared = Array.from({ length: 604 }, (_, p) => p + 1).find((p) => p > 100 && new Set(segsOfPage(p).map((i) => SEGS[i].surah)).size > 1)!;
  const sSegs = segsOfPage(shared);
  const firstSurahSegs = sSegs.filter((i) => SEGS[i].surah === SEGS[sSegs[0]].surah);
  const r7 = await A.svc.reserveSegs(K, firstSurahSegs);
  const c7 = await A.svc.completeReservation(K, r7.rid);
  k = await read(K);
  const pageDone = segsOfPage(shared).every((i) => k.sg[i] === '1');
  check('7', `صفحة فيها سورتان (${shared}): قراءة إحداهما لا تكمل الصفحة`, c7.recorded === firstSurahSegs.length && !pageDone);
  check('30', 'يظهر المتوفى تلقائياً بعد أول قراءة مؤكدة', k.listed === true && !!k.firstReadAt);

  // ===== 8، 9، 10، 11: صفحة، صفحات، كل المتاح، منع المقروء =====
  const r8 = await A.svc.reserveSegs(K, segsOfPage(300));
  check('8', 'اختيار صفحة واحدة', pagesOfSegs(r8.segs).join() === '300');
  const r9 = await A.svc.reserveSegs(K, [...segsOfPage(301), ...segsOfPage(303), ...segsOfPage(305)]);
  check('9', 'اختيار عدة صفحات متفرقة', pagesOfSegs(r9.segs).join() === '301,303,305');
  await A.svc.cancelReservation(K, r9.rid);
  await A.svc.cancelReservation(K, r8.rid);
  k = await read(K);
  const j10 = segsOfJuz(10);
  const marks = A.svc.segMarks(k, null);
  const freeIn10 = j10.filter((i) => marks[i] === 'free');
  const r10 = await B.svc.reserveSegs(K, freeIn10);
  check('10', 'اختيار جميع المتاح في جزء', r10.segs.length === freeIn10.length);
  await B.svc.cancelReservation(K, r10.rid);
  check('11', 'منع اختيار المقروء', /سبقك|قُرئ/.test(await throwsKhatma(() => B.svc.reserveSegs(K, firstSurahSegs))));

  // ===== 13: قراءة الباقي من جزء مقروء جزئياً =====
  const pageJ = SEGS[firstSurahSegs[0]].juz;
  const rem = segsOfJuz(pageJ);
  const r13 = await B.svc.reserveSegs(K, rem);
  check('13', 'حجز الجزء المقروء جزئياً يأخذ الباقي فقط', r13.segs.length === rem.length - firstSurahSegs.length && !r13.segs.some((i) => firstSurahSegs.includes(i)));
  await B.svc.cancelReservation(K, r13.rid);

  // ===== 14: جهازان يحجزان الصفحة نفسها في اللحظة نفسها =====
  const p14 = segsOfPage(400);
  const both = await Promise.allSettled([A.svc.reserveSegs(K, p14), B.svc.reserveSegs(K, p14)]);
  const wins = both.filter((x) => x.status === 'fulfilled');
  const segDocs14 = await Promise.all(p14.map((i) => getDoc(doc(A.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', String(i)))));
  const owners14 = new Set(segDocs14.map((d) => d.data()?.u));
  check('14', 'حجز متزامن للصفحة نفسها: ينجح واحد فقط وصاحب المقاطع واحد', wins.length === 1 && owners14.size === 1, `${wins.length} فائز`);
  for (const w of both) if (w.status === 'fulfilled') await (w === both[0] ? A : B).svc.cancelReservation(K, (w as any).value.rid);

  // ===== 15: سورة وصفحة تحتويان المحتوى نفسه =====
  const fatihaPage = segsOfPage(1);
  const rA = await A.svc.reserveSegs(K, segsOfSurah(1));
  const msg15 = await throwsKhatma(() => B.svc.reserveSegs(K, fatihaPage));
  check('15', 'سورة الفاتحة محجوزة ← الصفحة 1 لا تُحجز مرة ثانية', /سبقك/.test(msg15));

  // ===== 16، 41: الإتمام وعدم التكرار عند إعادة الإرسال =====
  k = await read(K);
  const readersBefore = k.readers;
  const c16 = await A.svc.completeReservation(K, rA.rid);
  const c16b = await A.svc.completeReservation(K, rA.rid);
  k = await read(K);
  check('16', 'إتمام القراءة وتأكيدها', c16.recorded === fatihaPage.length && k.sg[fatihaPage[0]] === '1');
  check('41', 'إعادة إرسال الإتمام لا تكرر التسجيل', c16b.already && k.readers === readersBefore + 1);

  // ===== 17، 18، 19: الإلغاء، وحجز الآخر =====
  const rB = await B.svc.reserveSegs(K, segsOfPage(500));
  check('18', 'منع إلغاء حجز قارئ آخر (طبقة البيانات)', /قارئ آخر/.test(await throwsKhatma(() => A.svc.cancelReservation(K, rB.rid))));
  check('18b', 'منع حذف مستند حجز قارئ آخر مباشرة (القواعد)', await denied(() => deleteDoc(doc(A.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', String(rB.segs[0])))));
  check('19', 'منع إتمام حجز قارئ آخر (طبقة البيانات)', /قارئ آخر/.test(await throwsKhatma(() => A.svc.completeReservation(K, rB.rid))));
  const aUid = A.cfg.auth.currentUser!.uid;
  check('19b', 'منع إتمام حجز قارئ آخر مباشرة (القواعد)', await denied(() => updateDoc(doc(A.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', String(rB.segs[0])), { s: 'd', u: aUid, t: serverTimestamp(), rid: rB.rid })));
  await B.svc.cancelReservation(K, rB.rid);
  k = await read(K);
  check('17', 'إلغاء الحجز الشخصي يعيد الصفحة متاحة', !Object.keys(k.rs).includes(rB.rid) && A.svc.segMarks(k, null)[rB.segs[0]] === 'free');

  // ===== 20، 21: انتهاء مدة الحجز وإعادة الإتاحة =====
  const rE = await A.svc.reserveSegs(K, segsOfPage(450));
  const old49 = new Date(Date.now() - 49 * 3600 * 1000);
  for (const i of rE.segs) await put(`khatmas/${K}/rounds/1/segs/${i}`, { t: old49 }, ['t']);
  const rawMain: any = await getRaw(`khatmas/${K}`);
  const rsFields = rawMain.fields.rs.mapValue.fields;
  rsFields[rE.rid].mapValue.fields.t = { timestampValue: old49.toISOString() };
  await fetch(`${FS}/khatmas/${K}?updateMask.fieldPaths=rs`, { method: 'PATCH', headers: bypass, body: JSON.stringify({ fields: { rs: rawMain.fields.rs } }) });
  k = await read(K);
  check('20', 'انتهاء مدة الحجز (48 ساعة بساعة الخادم): يظهر متاحاً', A.svc.segMarks(k, null)[rE.segs[0]] === 'free');
  const rTake = await B.svc.reserveSegs(K, segsOfPage(450));
  check('21', 'إعادة إتاحة غير المقروء: قارئ آخر يحجزه بعد الانتهاء', rTake.segs.length === rE.segs.length);
  const c21 = await A.svc.completeReservation(K, rE.rid).catch(() => ({ recorded: -1 }));
  check('21b', 'صاحب الحجز المنتهي لا يسجّل ما أخذه غيره', (c21 as any).recorded === 0);
  await B.svc.cancelReservation(K, rTake.rid);

  // ===== إتمام جزئي: تسجيل ما قُرئ وإتاحة الباقي =====
  const rP = await A.svc.reserveSegs(K, [...segsOfPage(200), ...segsOfPage(201), ...segsOfPage(202)]);
  const part = segsOfPage(200);
  const cP = await A.svc.completeReservation(K, rP.rid, part);
  k = await read(K);
  const mk = A.svc.segMarks(k, null);
  check('6.p', 'تسجيل جزء مما قرأه القارئ وإتاحة الباقي للآخرين', cP.recorded === part.length && part.every((i) => k.sg[i] === '1') && segsOfPage(201).every((i) => mk[i] === 'free'));

  // ===== 45: محاولات التلاعب المباشر =====
  const bUid = B.cfg.auth.currentUser!.uid;
  const mainDoc = doc(B.cfg.db, 'khatmas', K);
  check('45a', 'تلاعب: إعلان اكتمال الختمة دون القراءة', await denied(() => updateDoc(mainDoc, { status: 'done', doneCount: 1, doneAt: serverTimestamp(), updatedAt: serverTimestamp() })));
  check('45b', 'تلاعب: إنقاص التقدّم (مسح المقروء)', await denied(() => updateDoc(mainDoc, { sg: '0'.repeat(SEG_COUNT), updatedAt: serverTimestamp() })));
  check('45c', 'تلاعب: إضافة مئات المقاطع دفعة واحدة', await denied(() => updateDoc(mainDoc, { sg: '1'.repeat(SEG_COUNT), updatedAt: serverTimestamp() })));
  check('45d', 'تلاعب: تغيير اسم المتوفى', await denied(() => updateDoc(mainDoc, { name: 'x', updatedAt: serverTimestamp() })));
  check('45e', 'تلاعب: قفز عدّاد المشاركات', await denied(() => updateDoc(mainDoc, { readers: 999, updatedAt: serverTimestamp() })));
  check('45f', 'تلاعب: بدء ختمة جديدة من زائر', await denied(() => updateDoc(mainDoc, { round: 2, updatedAt: serverTimestamp() })));
  check('45g', 'تلاعب: إنشاء مستند مقطع «مقروء» مباشرة', await denied(() => setDoc(doc(B.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', '600'), { s: 'd', u: bUid, t: serverTimestamp(), rid: 'x' })));
  check('45h', 'تلاعب: حجز بوقت مزوَّر', await denied(() => setDoc(doc(B.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', '601'), { s: 'r', u: bUid, t: new Date(2020, 0, 1), rid: 'x' })));
  check('45i', 'تلاعب: حجز باسم قارئ آخر', await denied(() => setDoc(doc(B.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', '602'), { s: 'r', u: aUid, t: serverTimestamp(), rid: 'x' })));
  check('45j', 'تلاعب: حذف مقطع مقروء', await denied(() => deleteDoc(doc(B.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', String(fatihaPage[0])))));
  check('45k', 'تلاعب: كتابة مقطع في ختمة لاحقة لم تبدأ', await denied(() => setDoc(doc(B.cfg.db, 'khatmas', K, 'rounds', '2', 'segs', '5'), { s: 'r', u: bUid, t: serverTimestamp(), rid: 'x' })));
  check('45l', 'تلاعب: رقم مقطع خارج المصحف', await denied(() => setDoc(doc(B.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', '999'), { s: 'r', u: bUid, t: serverTimestamp(), rid: 'x' })));
  check('42b', 'الزائر لا يقرأ سجل الإدارة', await denied(() => getDocs(collection(B.cfg.db, 'khatma_logs'))));
  check('42c', 'الزائر لا يغلق الختمة', await denied(() => B.svc.setKhatmaClosed(K, true)));

  // ===== 43، 44: المشرف والمالك =====
  await MOD.svc.setKhatmaClosed(K, true);
  k = await read(K);
  check('43a', 'المشرف يوقف المشاركة مؤقتاً', k.status === 'closed');
  check('43b', 'الزائر لا يحجز في ختمة موقوفة', /موقوفة/.test(await throwsKhatma(() => A.svc.reserveSegs(K, segsOfPage(10)))));
  await MOD.svc.setKhatmaClosed(K, false);
  const rStuck = await A.svc.reserveSegs(K, segsOfPage(10));
  await MOD.svc.adminReleaseReservation(K, rStuck.rid);
  k = await read(K);
  check('43c', 'المشرف يلغي حجزاً عالقاً فيعود متاحاً', !k.rs[rStuck.rid] && A.svc.segMarks(k, null)[rStuck.segs[0]] === 'free');
  const logs = await getDocs(collection(OWN.cfg.db, 'khatma_logs'));
  check('44a', 'الإجراءات الإدارية مسجلة في سجل العمليات', logs.size >= 3, `${logs.size} عملية`);
  // المطابقة تكشف ملخصاً مزوَّراً (نزرعه خارج القواعد)
  const fake = k.sg.split('');
  fake[650] = '1';
  await put(`khatmas/${K}`, { sg: fake.join('') }, ['sg']);
  const ver = await OWN.svc.adminVerifyKhatma(K);
  k = await read(K);
  check('44b', 'المالك يطابق الملخص مع الحقيقة ويصحّح المزوَّر', ver.diff === 1 && k.sg[650] === '0');

  // ===== 24، 25: صحة العدّ =====
  const truth = await getDocs(collection(A.cfg.db, 'khatmas', K, 'rounds', '1', 'segs'));
  const truthRead = new Set(truth.docs.filter((d) => d.data().s === 'd').map((d) => Number(d.id)));
  const sumRead = k.sg.split('').filter((c) => c === '1').length;
  check('24', 'شريط التقدّم = المقاطع المقروءة فعلاً', sumRead === truthRead.size && [...truthRead].every((i) => k.sg[i] === '1'));
  const pagesNow = donePages(k.sg);
  check('25', 'عدد الصفحات المقروءة والمتبقية صحيح', pagesNow + (604 - pagesNow) === 604 && pagesNow === Array.from({ length: 604 }, (_, p) => p + 1).filter((p) => segsOfPage(p).every((i) => truthRead.has(i))).length, `${pagesNow} صفحة`);

  // ===== 26، 27: اكتمال المصحف كله =====
  await A.svc.cancelReservation(K, r4.rid);
  await B.svc.cancelReservation(K, r5.rid);
  let finished = false;
  let guard = 0;
  while (!finished && guard++ < 60) {
    k = await read(K);
    const m = A.svc.segMarks(k, null);
    const free: number[] = [];
    for (let p = 1; p <= 604 && pagesOfSegs(free).length < 44; p++) for (const i of segsOfPage(p)) if (m[i] === 'free') free.push(i);
    if (!free.length) break;
    const who = guard % 2 ? A : B;
    const r = await who.svc.reserveSegs(K, free);
    finished = (await who.svc.completeReservation(K, r.rid)).finished;
  }
  k = await read(K);
  check('26', 'اكتمال قراءة المصحف كاملاً ← 100% وحالة «اكتملت»', finished && k.status === 'done' && k.sg === A.svc.ONES && donePages(k.sg) === 604);
  check('27', 'الختمة المكتملة محفوظة في السجل وعدّادها 1', k.doneCount === 1 && k.hist.length === 1 && k.hist[0].round === 1 && !!k.doneAt);
  check('11.done', 'لا حجز بعد الاكتمال', /اكتملت/.test(await throwsKhatma(() => A.svc.reserveSegs(K, segsOfPage(5)))));

  // ===== 28، 29: ختمة جديدة دون حذف السابقة، ومنع التكرار المتزامن =====
  const rounds = await Promise.allSettled([OWN.svc.startNewRound(K), MOD.svc.startNewRound(K)]);
  k = await read(K);
  const round1Docs = await getDocs(collection(A.cfg.db, 'khatmas', K, 'rounds', '1', 'segs'));
  check('29', 'مشرفان يبدآن ختمة جديدة في اللحظة نفسها: تبدأ واحدة فقط', k.round === 2 && rounds.filter((x) => x.status === 'fulfilled').length === 1);
  check('28', 'ختمة جديدة بالرابط نفسه تبدأ من الصفر والسابقة محفوظة', k.status === 'open' && k.sg === A.svc.ZEROS && k.doneCount === 1 && k.hist.length === 1 && round1Docs.size === SEG_COUNT);
  const r28 = await A.svc.reserveSegs(K, segsOfPage(1));
  check('28b', 'الحجز في الختمة الجديدة يعمل', r28.segs.length === segsOfPage(1).length);
  check('11.r2', 'مستند الختمة السابقة لا يُكتب بعد انتهائها', await denied(() => setDoc(doc(B.cfg.db, 'khatmas', K, 'rounds', '1', 'segs', '3'), { s: 'r', u: bUid, t: serverTimestamp(), rid: 'x' })));

  // ===== 32، 33: عدم تكرار البطاقة والإحصاءات =====
  const { query, where } = await import('firebase/firestore');
  const listed = await getDocs(query(collection(A.cfg.db, 'khatmas'), where('listed', '==', true)));
  const persons = listed.docs.map((d) => d.data().personKey);
  check('32', 'لا يتكرر المتوفى في قائمة المتابعة', new Set(persons).size === persons.length, persons.join(','));
  check('33', 'الإحصاءات من البيانات الفعلية: ختمتان ظاهرتان وختمة مكتملة واحدة', listed.size === 2 && listed.docs.reduce((a, d) => a + Number(d.data().doneCount?.integerValue ?? d.data().doneCount ?? 0), 0) === 1);

  // ======================= V3: الختمة القرآنية الجماعية =======================
  const C = A.svc.COLLECTIVE_ID;
  const before = (await getDocs(collection(A.cfg.db, 'khatmas'))).size;
  check('V3-6', 'الزائر لا يبدأ الختمة الجماعية', await denied(() => B.svc.startCollectiveKhatma()));
  const starts = await Promise.allSettled([OWN.svc.startCollectiveKhatma(), MOD.svc.startCollectiveKhatma()]);
  let ck = await read(C);
  check('V3-5', 'مشرفان يبدآن الختمة الجماعية معاً: ختمة واحدة رقم 1', ck.round === 1 && ck.kind === 'collective' && starts.filter((x) => x.status === 'fulfilled').length === 1);
  check('V3-6b', 'المشرف يبدأ الختمة الجماعية', ck.status === 'open' && ck.listed === true);
  check('V3-3', 'بدء الجماعية لا ينشئ ختمات فردية', (await getDocs(collection(A.cfg.db, 'khatmas'))).size === before + 1);
  // 1: كل الزوار في الختمة نفسها
  const ca = await A.svc.reserveSegs(C, segsOfPage(10));
  ck = await read(C);
  check('V3-1', 'زائران يريان الختمة نفسها: حجز A يظهر محجوزاً عند B', B.svc.segMarks(ck, B.cfg.auth.currentUser!.uid)[segsOfPage(10)[0]] === 'other');
  check('V3-11', 'لا تداخل في الحجوزات بين الزوار', /سبقك/.test(await throwsKhatma(() => B.svc.reserveSegs(C, segsOfPage(10)))));
  await A.svc.completeReservation(C, ca.rid, undefined, 1);
  // 12: حجز قديم في ختمة جديدة (إعادة بدء بالقوة بعد حجز B)
  const cb = await B.svc.reserveSegs(C, segsOfPage(20));
  await OWN.svc.startNewRound(C, true);
  ck = await read(C);
  check('V3-12', 'لا يُؤكَّد حجز قديم في الختمة الجديدة', ck.round === 2 && /ختمة جديدة/.test(await throwsKhatma(() => B.svc.completeReservation(C, cb.rid, undefined, 1))));
  check('V3-12b', 'القواعد ترفض الكتابة في مقاطع الختمة السابقة', await denied(() => updateDoc(doc(B.cfg.db, 'khatmas', C, 'rounds', '1', 'segs', String(cb.segs[0])), { s: 'd', u: B.cfg.auth.currentUser!.uid, t: serverTimestamp(), rid: cb.rid })));
  // 13: الإحصاءات = الحقيقة
  const r2 = await A.svc.reserveSegs(C, [...segsOfPage(30), ...segsOfPage(31)]);
  await A.svc.completeReservation(C, r2.rid, undefined, 2);
  ck = await read(C);
  const truth2 = await A.svc.countReadSegs(C, 2);
  check('V3-13', 'إحصاءات الختمة الجماعية تطابق القراءات المسجلة', truth2 === ck.sg.split('').filter((c) => c === '1').length && truth2 === segsOfPage(30).length + segsOfPage(31).length && ck.readers === 1);
  // أمان: اكتمال مزوَّر في الملخص لا يُعتمد (الحقيقة ناقصة)
  await put(`khatmas/${C}`, { sg: A.svc.ONES, status: 'done' }, ['sg', 'status']);
  check('V3-sec', 'اكتمال مزوَّر في الملخص: الحقيقة تكشفه (العدّ أقل من 680)', !(await A.svc.isTrulyComplete(C, 2)));
  check('V3-sec2', 'لا تبدأ ختمة جديدة على اكتمال غير حقيقي', /لا يطابق/.test(await throwsKhatma(() => OWN.svc.startCollectiveKhatma())));
  await OWN.svc.adminVerifyKhatma(C);
  ck = await read(C);
  check('V3-sec3', 'المطابقة تعيد الختمة مفتوحة بتقدّمها الحقيقي', ck.status === 'open' && ck.sg.split('').filter((c) => c === '1').length === truth2);
  // 7، 8، 9: الاكتمال والأرشيف وعدم البدء التلقائي وثبات الرابط
  let fin = false;
  for (let g = 0; g < 40 && !fin; g++) {
    ck = await read(C);
    const m = A.svc.segMarks(ck, null);
    const free: number[] = [];
    for (let p = 1; p <= 604 && pagesOfSegs(free).length < 44; p++) for (const i of segsOfPage(p)) if (m[i] === 'free') free.push(i);
    if (!free.length) break;
    const who = g % 2 ? A : B;
    const r = await who.svc.reserveSegs(C, free);
    fin = (await who.svc.completeReservation(C, r.rid, undefined, ck.round)).finished;
  }
  ck = await read(C);
  check('V3-7', 'اكتمال الختمة الجماعية (حقيقة 680) وحفظها في السجل', fin && ck.status === 'done' && (await A.svc.isTrulyComplete(C, 2)) && ck.hist.some((h) => h.round === 2 && !!h.at));
  await new Promise((r) => setTimeout(r, 1500));
  ck = await read(C);
  check('V3-8', 'لا تبدأ ختمة جديدة تلقائياً بعد الاكتمال', ck.status === 'done' && ck.round === 2);
  const nr = await OWN.svc.startCollectiveKhatma();
  ck = await read(C);
  check('V3-9', 'الختمة التالية بالمعرّف نفسه (الرابط ثابت) ومن الصفر', nr === 3 && ck.id === C && ck.round === 3 && ck.sg === A.svc.ZEROS && ck.doneCount === 1);
  // 10: البيانات الفردية السابقة باقية بعد الأرشفة
  const oldBefore = (await getDoc(doc(A.cfg.db, 'khatmas', K))).data()!;
  const archived = await OWN.svc.archiveIndividualKhatmas();
  const oldAfter = (await getDoc(doc(A.cfg.db, 'khatmas', K))).data()!;
  const oldSegs = await getDocs(collection(A.cfg.db, 'khatmas', K, 'rounds', '1', 'segs'));
  check('V3-10', 'أرشفة الفردية لا تحذف بياناتها ولا قراءاتها', archived >= 2 && oldAfter.archived === true && oldAfter.sg === oldBefore.sg && oldAfter.doneCount === oldBefore.doneCount && oldSegs.size === SEG_COUNT);
  check('V3-10b', 'الزائر لا يحجز في ختمة فردية مؤرشفة', /موقوفة/.test(await throwsKhatma(() => A.svc.reserveSegs(K, segsOfPage(50)))));
  // 11: حجز مزوّر في الملخص بوقت بعيد في المستقبل على المصحف كله لا يوقف الختمة
  await put(`khatmas/${C}`, { rs: { forged: { u: 'x', t: new Date(Date.now() + 10 * 365 * 86400000), s: [0, 679] } } }, ['rs']);
  const fr = await A.svc.reserveSegs(C, segsOfPage(50)).catch((e) => ({ segs: [], e: String(e?.message) }) as any);
  check('V3-11', 'حجز مزوّر بوقت مستقبلي لا يعطّل القرّاء', fr.segs.length > 0 && !(await read(C)).rs.forged, fr.e || '');

  const failed = results.filter((r) => !r.ok);
  fs.writeFileSync(process.env.REPORT || '/tmp/khatma-service-report.json', JSON.stringify(results, null, 2));
  console.log(`\nالنتيجة: ${results.length - failed.length} ناجح، ${failed.length} فاشل`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('خطأ في التشغيل:', e);
  process.exit(2);
});
