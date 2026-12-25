
import { FamilyTreeProcessed, ProcessedPerson, MotherInfo, SpouseInfo } from '../types/family';
import { normalizeArabic, formatLineageString, getQuadLineageName, ARABIC_ORDINALS, HISTORICAL_ROOTS_LINE, hasHistoricalRootsSubtitle, getGraveMapLink, computeAgeAtDeath } from './treeManager';
import { analyzeKinship, getAncestorsPath, KinshipResult } from './kinshipAnalyzer';
import { anniversaryOrdinal, buildHijriLookahead, daysUntilLabel, formatGregorianAr, formatHijriAr, hijriYearRangeAr, nextGregorianAnniversary, nextHijriAnniversary, parseIsoDate, toHijri, todayYMD } from '../utils/hijri';

export interface PersonDeepProfile {
  person: ProcessedPerson;
  fullLineageText: string;
  ancestorsChain: ProcessedPerson[];
  father: ProcessedPerson | null;
  paternalGrandfather: ProcessedPerson | null;
  paternalGreatGrandfather: ProcessedPerson | null;
  motherInfo: MotherInfo | null;
  motherPerson: ProcessedPerson | null;
  paternalGrandmotherInfo: MotherInfo | null;
  paternalGrandmotherPerson: ProcessedPerson | null;
  maternalGrandfather: ProcessedPerson | null;
  maternalGrandmotherInfo: MotherInfo | null;
  maternalGrandmotherPerson: ProcessedPerson | null;
  paternalUncles: ProcessedPerson[]; // الأعمام
  paternalAunts: ProcessedPerson[];  // العمات
  maternalUncles: ProcessedPerson[]; // الأخوال
  maternalAunts: ProcessedPerson[];  // الخالات
  brothers: ProcessedPerson[];       // الإخوة
  sisters: ProcessedPerson[];        // الأخوات
  maternalSiblings: ProcessedPerson[]; // الإخوة لأم
  sons: ProcessedPerson[];           // الأبناء
  daughters: ProcessedPerson[];      // البنات
  totalDescendantsCount: number;
  spouses: SpouseInfo[];
  husbandsFromTree: ProcessedPerson[]; // إذا كانت أنثى ومرتبطة كزوجة لفرد في الشجرة
  daughtersInLawAndSonsInLaw: { child: ProcessedPerson; spouseName: string; origin?: string }[];
  /** For "سبط" members (children of a family daughter): the father's name from outside the family */
  externalFatherName?: string;
}

export interface AdvisorResponse {
  query: string;
  queryType: 'kinship_two_people' | 'person_deep_profile' | 'family_overview' | 'not_found';
  title: string;
  spokenText: string; // نص عربي فصيح مهيأ للقراءة الصوتية الواضحة
  sections: {
    heading: string;
    content: string;
    badge?: string;
    tone?: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate';
  }[];
  matchedPrimaryPerson?: ProcessedPerson;
  matchedSecondaryPerson?: ProcessedPerson;
  kinshipResult?: KinshipResult | null;
  alternativeCandidates?: ProcessedPerson[];
  /** Conversation extras */
  followUpPrompt?: string;
  followUps?: AdvisorFollowUp[];
  clarification?: AdvisorClarification;
  /** رابط موقع القبر على الخريطة (عند السؤال عن الوفاة أو القبر أو الذكرى) */
  mapUrl?: string;
}

/** A suggested next question shown as a button under the answer */
export interface AdvisorFollowUp {
  label: string;
  query: string;
  personKey?: string;
  personBKey?: string;
  /** true = put the text in the input box and let the user complete it */
  prefill?: boolean;
}

/** Asked when a name matches several people */
export interface AdvisorClarification {
  question: string;
  originalQuery: string;
  options: { label: string; personKey: string; generation: number }[];
  /** All tied candidates (the father's name in the next reply narrows them down) */
  allKeys?: string[];
}

/** What the advisor remembers between questions */
export interface AdvisorContext {
  personKey?: string;
  personBKey?: string;
  /** Waiting for "which one?" — the candidates, the original question and the name that was asked about */
  pendingKeys?: string[];
  pendingQuery?: string;
  pendingNameTokens?: string[];
  /** The question the advisor just offered ("هل تريد أن تعرف أعمامه؟") — answered by "نعم" */
  suggested?: AdvisorFollowUp;
  /** Topics already answered about personKey (so they are not offered again) */
  covered?: AdvisorIntent[];
}

/**
 * Counts all descendants of a person recursively
 */
function countAllDescendants(personKey: string, people: Map<string, ProcessedPerson>): number {
  const visited = new Set<string>();
  function dfs(k: string): number {
    const p = people.get(k);
    if (!p) return 0;
    let total = 0;
    for (const childKey of p.childrenKeys) {
      if (!visited.has(childKey)) {
        visited.add(childKey);
        const child = people.get(childKey);
        if (child && !child.deleted) {
          total += 1 + dfs(childKey);
        }
      }
    }
    return total;
  }
  return dfs(personKey);
}

/**
 * Builds a complete, deep genealogical profile for a single person:
 * - Lineage up to Sheikh Ali
 * - Mother, Paternal Grandmother (أم الأب), Maternal Grandmother (أم الأم), Maternal Grandfather (أبو الأم)
 * - Paternal Uncles & Aunts (الأعمام والعمات)
 * - Maternal Uncles & Aunts (الأخوال والخالات)
 * - Siblings (الإخوة والأخوات)
 * - Spouses & In-Laws (المصاهرات والأصهار)
 * - Children & Descendants (الأبناء والبنات والذرية)
 */
export function buildPersonDeepProfile(
  personKey: string,
  people: Map<string, ProcessedPerson>
): PersonDeepProfile | null {
  const person = people.get(personKey);
  if (!person || person.deleted) return null;

  const ancestorsChain = getAncestorsPath(person.key, people);
  const fullLineageText = formatLineageString(person.key, people);

  const father = person.parentKey ? people.get(person.parentKey) || null : null;
  const paternalGrandfather = father?.parentKey ? people.get(father.parentKey) || null : null;
  const paternalGreatGrandfather = paternalGrandfather?.parentKey
    ? people.get(paternalGrandfather.parentKey) || null
    : null;

  // Mother & Maternal side
  const motherInfo = person.mother || null;
  let motherPerson: ProcessedPerson | null = null;
  if (motherInfo?.personKey) {
    motherPerson = people.get(motherInfo.personKey) || null;
  } else if (motherInfo?.isFromFamily && motherInfo.name) {
    // Try to resolve mother from tree by normalized lineage name if personKey was not linked
    const normMother = normalizeArabic(motherInfo.name);
    for (const candidate of people.values()) {
      if (candidate.deleted || candidate.gender !== 'f') continue;
      const candQuad = normalizeArabic(getQuadLineageName(candidate.key, people, 4));
      if (candQuad === normMother || (normMother.includes(normalizeArabic(candidate.name)) && normMother.split(' ').length >= 3 && candQuad.startsWith(normMother))) {
        motherPerson = candidate;
        break;
      }
    }
  }

  // Paternal Grandmother (أم الأب)
  const paternalGrandmotherInfo = father?.mother || null;
  const paternalGrandmotherPerson = paternalGrandmotherInfo?.personKey
    ? people.get(paternalGrandmotherInfo.personKey) || null
    : null;

  // Maternal Grandfather (جد لأم - والد الأم) & Maternal Grandmother (جدة لأم - والدة الأم)
  const maternalGrandfather = motherPerson?.parentKey
    ? people.get(motherPerson.parentKey) || null
    : null;
  const maternalGrandmotherInfo = motherPerson?.mother || null;
  const maternalGrandmotherPerson = maternalGrandmotherInfo?.personKey
    ? people.get(maternalGrandmotherInfo.personKey) || null
    : null;

  // Paternal Uncles (الأعمام) & Paternal Aunts (العمات)
  const paternalUncles: ProcessedPerson[] = [];
  const paternalAunts: ProcessedPerson[] = [];
  if (paternalGrandfather && father) {
    for (const childKey of paternalGrandfather.childrenKeys) {
      if (childKey === father.key) continue;
      const siblingOfFather = people.get(childKey);
      if (siblingOfFather && !siblingOfFather.deleted) {
        if (siblingOfFather.gender === 'm') {
          paternalUncles.push(siblingOfFather);
        } else {
          paternalAunts.push(siblingOfFather);
        }
      }
    }
  }

  // Maternal Uncles (الأخوال) & Maternal Aunts (الخالات)
  const maternalUncles: ProcessedPerson[] = [];
  const maternalAunts: ProcessedPerson[] = [];
  if (maternalGrandfather && motherPerson) {
    for (const childKey of maternalGrandfather.childrenKeys) {
      if (childKey === motherPerson.key) continue;
      const siblingOfMother = people.get(childKey);
      if (siblingOfMother && !siblingOfMother.deleted) {
        if (siblingOfMother.gender === 'm') {
          maternalUncles.push(siblingOfMother);
        } else {
          maternalAunts.push(siblingOfMother);
        }
      }
    }
  }

  // Siblings from Father (الإخوة والأخوات)
  const brothers: ProcessedPerson[] = [];
  const sisters: ProcessedPerson[] = [];
  if (father) {
    for (const childKey of father.childrenKeys) {
      if (childKey === person.key) continue;
      const sib = people.get(childKey);
      if (sib && !sib.deleted) {
        if (sib.gender === 'm') {
          brothers.push(sib);
        } else {
          sisters.push(sib);
        }
      }
    }
  }

  // Maternal Half-Siblings (الإخوة لأم إن وجدوا من أب آخر)
  const maternalSiblings: ProcessedPerson[] = [];
  if (motherPerson) {
    for (const p of people.values()) {
      if (p.deleted || p.key === person.key || p.parentKey === person.parentKey) continue;
      if (p.mother?.personKey === motherPerson.key) {
        maternalSiblings.push(p);
      }
    }
  }

  // Children (الأبناء والبنات)
  const sons: ProcessedPerson[] = [];
  const daughters: ProcessedPerson[] = [];
  for (const childKey of person.childrenKeys) {
    const child = people.get(childKey);
    if (child && !child.deleted) {
      if (child.gender === 'm') {
        sons.push(child);
      } else {
        daughters.push(child);
      }
    }
  }

  const totalDescendantsCount = countAllDescendants(person.key, people);

  // Spouses & Husbands from tree
  const spouses = person.spouses || [];
  const husbandsFromTree: ProcessedPerson[] = [];
  if (person.gender === 'f') {
    for (const p of people.values()) {
      if (p.deleted || !p.spouses) continue;
      if (p.spouses.some(s => s.personKey === person.key)) {
        husbandsFromTree.push(p);
      }
    }
  }

  // Children's spouses (أصهار الأبناء والبنات)
  const daughtersInLawAndSonsInLaw: { child: ProcessedPerson; spouseName: string; origin?: string }[] = [];
  for (const childKey of person.childrenKeys) {
    const child = people.get(childKey);
    if (!child || child.deleted) continue;
    if (child.spouses && child.spouses.length > 0) {
      for (const sp of child.spouses) {
        daughtersInLawAndSonsInLaw.push({
          child,
          spouseName: sp.name,
          origin: sp.isFromFamily ? 'من عائلة الفردان' : sp.familyOrigin
        });
      }
    }
  }

  const profile: PersonDeepProfile = {
    person,
    fullLineageText,
    ancestorsChain,
    father,
    paternalGrandfather,
    paternalGreatGrandfather,
    motherInfo,
    motherPerson,
    paternalGrandmotherInfo,
    paternalGrandmotherPerson,
    maternalGrandfather,
    maternalGrandmotherInfo,
    maternalGrandmotherPerson,
    paternalUncles,
    paternalAunts,
    maternalUncles,
    maternalAunts,
    brothers,
    sisters,
    maternalSiblings,
    sons,
    daughters,
    totalDescendantsCount,
    spouses,
    husbandsFromTree,
    daughtersInLawAndSonsInLaw
  };

  // "سبط" member: the tree parent is the MOTHER (a family daughter) and the father is from outside the family.
  // Swap the roles so the mother's brothers become أخوال (not أعمام).
  if (person.isSibtLineage && father && father.gender === 'f') {
    return {
      ...profile,
      father: null,
      paternalGrandfather: null,
      paternalGreatGrandfather: null,
      paternalGrandmotherInfo: null,
      paternalGrandmotherPerson: null,
      motherInfo: { name: father.name, isFromFamily: true, personKey: father.key },
      motherPerson: father,
      maternalGrandfather: paternalGrandfather,
      maternalGrandmotherInfo: paternalGrandmotherInfo,
      maternalGrandmotherPerson: paternalGrandmotherPerson,
      paternalUncles: [],
      paternalAunts: [],
      maternalUncles: paternalUncles,
      maternalAunts: paternalAunts,
      externalFatherName: motherInfo?.name || undefined
    };
  }
  return profile;
}

/**
 * Cleans filler words from a person-name segment in a natural Arabic question
 */
// ======================================================================
//  Arabic-aware query tokenizer & person matcher
//  (JavaScript's \b does NOT work with Arabic letters, so we tokenize on spaces)
// ======================================================================

const QUESTION_WORDS = [
  'ما', 'ماهو', 'ماهي', 'هو', 'هي', 'من', 'منو', 'مين', 'هم', 'هن', 'هل', 'كيف', 'اين', 'وين', 'متي',
  'كم', 'وش', 'شنو', 'ايش', 'شو', 'لي', 'قل', 'قلي', 'اخبرني', 'خبرني', 'حدثني', 'اعرف', 'ابي', 'ابغي', 'ابغى',
  'اريد', 'عرفني', 'بين', 'وبين', 'مع', 'عن', 'في', 'عند', 'لدي', 'الي', 'يا', 'له', 'لها',
  'منه', 'منها', 'هذا', 'هذه', 'ذلك', 'يكون', 'تكون', 'كان', 'كانت', 'الذي', 'التي',
  'المرحوم', 'المرحومه', 'المغفور',
  'عدد', 'اسم', 'شخص', 'اشخاص', 'فرد', 'افراد', 'جميع', 'كل', 'الكامل',
  'تفاصيل', 'معلومات', 'بيانات', 'تحليل', 'ارجو', 'لو', 'سمحت', 'يعني', 'بالنسبه', 'الحين', 'الان'
];

const NAME_CONNECTORS = ['بن', 'ابن', 'بنت', 'ابنه', 'ابنت', 'بنو', 'ابو'];

// Honorific titles are ignored on BOTH sides (question and tree names), so "سيد حسين" = "حسين"
const TITLE_WORDS = new Set<string>(['سيد', 'السيد', 'سيده', 'السيده', 'شيخ', 'الشيخ', 'حاج', 'الحاج', 'الحاجه', 'ملا', 'الملا', 'الشهيد', 'المرحوم', 'المرحومه']);

const FAMILY_WORDS = ['الفردان', 'الكرزكاني', 'كرزكان', 'عائله', 'العائله', 'شجره', 'الشجره', 'اسره', 'الاسره', 'ال'];

// Intent keyword groups (normalized with normalizeArabic)
const INTENT_WORDS: Record<string, string[]> = {
  kinship: ['صله', 'علاقه', 'قرابه', 'القرابه', 'يقرب', 'تقرب', 'يقربون', 'القرابات', 'علاقته', 'علاقتها', 'صلته', 'صلتها', 'قرابته', 'قرابتها', 'يصير', 'تصير'],
  lineage: ['نسب', 'النسب', 'نسبه', 'سلسله', 'عمود', 'اصل', 'اصول', 'جذور', 'ينتسب', 'تنتسب'],
  paternalUncles: ['اعمام', 'الاعمام', 'عمام', 'عموم', 'عمومه', 'عمه', 'عماته', 'عمات', 'العمات', 'اعمامه', 'اعمامها'],
  maternalUncles: ['اخوال', 'الاخوال', 'خوال', 'خال', 'الخال', 'خاله', 'خالات', 'الخالات', 'اخواله', 'اخوالها'],
  siblings: ['اخوه', 'الاخوه', 'اخوان', 'الاخوان', 'اخوات', 'الاخوات', 'اخوته', 'اخوتها', 'اخ', 'اخت', 'شقيق', 'شقيقه', 'اشقاء'],
  children: ['ابناء', 'الابناء', 'اولاد', 'الاولاد', 'ابنا', 'عيال', 'بنات', 'البنات', 'ابناوه', 'ابنائه', 'اولاده', 'بناته', 'ذريه', 'ذريته', 'الذريه', 'نسل', 'عقب', 'احفاد', 'الاحفاد', 'احفاده'],
  spouses: ['زوجه', 'زوجات', 'الزوجه', 'الزوجات', 'زوج', 'الزوج', 'ازواج', 'زوجته', 'زوجاته', 'زوجها', 'متزوج', 'متزوجه', 'تزوج', 'تزوجت', 'مصاهره', 'مصاهرات', 'نسيب', 'انساب', 'اصهار'],
  parents: ['ام', 'الام', 'امه', 'امها', 'والدته', 'والدتها', 'ابوه', 'ابوها', 'اب', 'الاب', 'والد', 'الوالد', 'والدها', 'والده', 'الوالده', 'جد', 'الجد', 'جده', 'الجده', 'جدات', 'الجدات', 'جدته', 'جدها', 'اجداد', 'الاجداد', 'اجداده'],
  death: ['توفي', 'توفيت', 'وفاه', 'الوفاه', 'وفاته', 'وفاتها', 'مات', 'ماتت', 'متوفي', 'متوفيه', 'رحل', 'رحيله', 'انتقل', 'المتوفي', 'حيا', 'حي', 'عايش'],
  anniversary: ['ذكري', 'ذكرى', 'الذكري', 'الذكرى', 'ذكراه', 'ذكراها', 'سنويه', 'السنويه', 'سنويته', 'سنويتها', 'باقي', 'متبقي', 'يتبقي'],
  grave: ['قبر', 'قبره', 'قبرها', 'القبر', 'مدفن', 'مدفنه', 'دفن', 'دفنت', 'مدفون', 'مدفونه', 'مقبره', 'المقبره', 'يرقد', 'ترقد', 'ضريح'],
  age: ['عمره', 'عمرها', 'سنه', 'سن', 'سنوات', 'سنين'],
  birth: ['ولد', 'ولدت', 'ولادته', 'ولادتها', 'ميلاد', 'الميلاد', 'ميلاده', 'مواليد', 'مولود', 'مولده'],
  overview: ['تاريخ', 'فروع', 'الفروع', 'فرع', 'اجيال', 'الاجيال', 'جيل', 'ذكور', 'اناث', 'المؤسس', 'مؤسس', 'نبذه']
};

// Make sure every keyword is in the same normalized form as the tokens (أ→ا، ة→ه، ئ→ي ...)
for (const key of Object.keys(INTENT_WORDS)) {
  INTENT_WORDS[key] = INTENT_WORDS[key].map(w => normalizeArabic(w));
}
// Greetings / thanks / politeness — never part of a name
const SMALL_TALK_WORDS = [
  'السلام', 'عليكم', 'عليك', 'وعليكم', 'ورحمه', 'وبركاته', 'مرحبا', 'هلا', 'اهلا', 'اهلين', 'هاي',
  'الخير', 'النور', 'حياك', 'حياكم', 'جزيلا', 'كثيرا', 'جزيل', 'شكرا', 'مشكور', 'مشكوره', 'يعطيك', 'العافيه', 'تسلم', 'جزاك', 'خيرا', 'ممتاز', 'رائع',
  'انت', 'تستطيع', 'تقدر', 'تساعدني', 'ساعدني', 'مساعده', 'وظيفتك', 'تعرف', 'تفعل', 'تسوي', 'ممكن', 'لو', 'سمحت', 'ماذا', 'ان', 'عنك', 'نفسك',
  // Gulf colloquial fillers
  'عطني', 'اعطني', 'ابغا', 'ودي', 'ابيك', 'تقول', 'قول', 'شوف', 'ابحث', 'دور', 'بينهم', 'بينهما', 'بيني', 'وبينهم',
  // yes / no / ordinals (answers to the advisor's own questions)
  'نعم', 'ايوه', 'اكيد', 'اوكي', 'تمام', 'يب', 'بلي', 'لا', 'كلا', 'خلاص', 'طيب',
  'الاول', 'اول', 'الاولي', 'واحد', 'الثاني', 'ثاني', 'الثانيه', 'اثنين', 'اثنان', 'الثالث', 'ثالث', 'الثالثه', 'ثلاثه',
  'الرابع', 'رابع', 'الرابعه', 'اربعه', 'الخامس', 'خامس', 'الخامسه', 'خمسه', 'السادس', 'سادس', 'السادسه', 'سته', 'رقم',
  // التقويم: «بالهجري» «بالميلادي» (التاريخان يُعرضان دائماً معاً)
  'هجري', 'الهجري', 'بالهجري', 'ميلادي', 'بالميلادي', 'التقويم', 'يوم', 'تبقي', 'بقي'
].map(w => normalizeArabic(w));

const STOP_SET = new Set<string>([
  ...SMALL_TALK_WORDS,
  ...QUESTION_WORDS.map(w => normalizeArabic(w)),
  ...NAME_CONNECTORS,
  ...FAMILY_WORDS.map(w => normalizeArabic(w)),
  'عائله', 'العائله', 'عايله', 'العايله',
  ...Object.values(INTENT_WORDS).flat()
]);

const ALL_INTENT_WORDS = new Set<string>(Object.values(INTENT_WORDS).flat());

export type AdvisorIntent =
  | 'kinship' | 'lineage' | 'paternalUncles' | 'maternalUncles' | 'siblings' | 'children'
  | 'spouses' | 'parents' | 'death' | 'grave' | 'age' | 'birth' | 'overview' | 'anniversary';

/** Splits a raw Arabic question into normalized tokens (punctuation removed). */
export function tokenizeArabicQuery(raw: string): string[] {
  if (!raw) return [];
  const cleaned = normalizeArabic(
    raw
      // «كم باقي على ذكرى…»: «على» هنا حرف جر لا الاسم «علي»
      .replace(/(باقي|باقى|بقي|بقى|تبقى|يتبقى|متبقي|متبقى)\s+على(?=\s|$)/g, '$1')
      .replace(/(^|\s)على\s+(?=(?:ال)?ذكر)/g, '$1')
      .replace(/[؟?!.,،؛:"'«»()\[\]{}\-_/\\|*~`]/g, ' ')
      .replace(/[0-9٠-٩]+/g, ' ')
  );
  const tokens: string[] = [];
  for (let tok of cleaned.split(' ')) {
    if (!tok) continue;
    // "وأعمام" / "والأخوال" → strip a leading conjunction و only when the rest is a known keyword
    if (tok.length > 2 && tok.startsWith('و') && !STOP_SET.has(tok) && STOP_SET.has(tok.slice(1))) {
      tokens.push('و');
      tok = tok.slice(1);
    }
    tokens.push(tok);
  }
  return tokens;
}

/** Detects which intents are present in the tokens. */
export function detectIntents(tokens: string[]): Set<AdvisorIntent> {
  const found = new Set<AdvisorIntent>();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    for (const [intent, words] of Object.entries(INTENT_WORDS)) {
      if (words.includes(t)) found.add(intent as AdvisorIntent);
    }
    // "كم عمر فلان" (عمر is also a real first name, so only treat it as age right after كم)
    if (t === 'عمر' && tokens[i - 1] === 'كم') found.add('age');
    // "كم ابن عند فلان" / "كم بنت" / "كم ولد"
    if ((t === 'ابن' || t === 'بنت' || t === 'ولد') && tokens[i - 1] === 'كم') found.add('children');
  }
  return found;
}

/** Removes question/intent/connector words, leaving only the name tokens in order. */
/** Name tokens in order, plus the positions where the question said "بن/بنت" (person boundaries). */
type NameTokens = string[] & { boundaries?: Set<number> };

function extractNameTokens(tokens: string[]): NameTokens {
  const out: NameTokens = [];
  const boundaries = new Set<number>();
  let pendingBoundary = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (NAME_CONNECTORS.includes(t)) {
      if (out.length > 0) pendingBoundary = true;
      continue;
    }
    if (t === 'و') continue;
    if (t === 'عمر' && tokens[i - 1] === 'كم') continue;
    // "آل فردان" = the family name, not the ancestor فردان
    if (t === 'فردان' && tokens[i - 1] === 'ال') continue;
    if (STOP_SET.has(t)) continue;
    if (t.length < 2) continue;
    if (TITLE_WORDS.has(t)) continue;
    if (pendingBoundary) boundaries.add(out.length);
    pendingBoundary = false;
    out.push(t);
  }
  out.boundaries = boundaries;
  return out;
}

/** Kept for backward compatibility with older callers. */
function cleanNameSegment(raw: string): string {
  return extractNameTokens(tokenizeArabicQuery(raw)).join(' ');
}

// A lineage is a list of name "units" (one unit per person; a unit may hold 2 words like "محمد علي")
interface LineageForm {
  tokens: string[];
  unitStarts: Set<number>;
}

const lineageFormsCache = new WeakMap<Map<string, ProcessedPerson>, Map<string, LineageForm[]>>();

function unitsToForm(units: string[]): LineageForm {
  const tokens: string[] = [];
  const unitStarts = new Set<number>();
  for (const unit of units) {
    const words = normalizeArabic(unit)
      .split(' ')
      .filter(w => w && !NAME_CONNECTORS.includes(w) && !TITLE_WORDS.has(w));
    if (words.length === 0) continue;
    unitStarts.add(tokens.length);
    tokens.push(...words);
  }
  return { tokens, unitStarts };
}

function getLineageForms(person: ProcessedPerson, people: Map<string, ProcessedPerson>): LineageForm[] {
  let cache = lineageFormsCache.get(people);
  if (!cache) {
    cache = new Map();
    lineageFormsCache.set(people, cache);
  }
  const cached = cache.get(person.key);
  if (cached) return cached;
  // 1. The displayed lineage (what users see and say, incl. external fathers such as "بن سيد جعفر العلوي")
  const displayed = formatLineageString(person.key, people) || person.name;
  const displayedUnits = displayed.split(/\s+(?:بن|بنت|ابن|ابنة)\s+/);
  // 2. The paternal chain up to the founders (so "أيوب بن عبد الحسين" works for the branch heads)
  const chainUnits = getAncestorsPath(person.key, people).map(p => p.name);
  const forms = [unitsToForm(displayedUnits), unitsToForm(chainUnits)];
  cache.set(person.key, forms);
  return forms;
}

function scoreAgainstForm(nameTokens: string[], boundaries: Set<number>, form: LineageForm): number {
  const lineage = form.tokens;
  if (nameTokens.length === 0 || lineage.length === 0) return 0;
  if (lineage[0] !== nameTokens[0]) return 0;
  // "بن" in the question must fall on a person boundary in the tree ("محمد بن علي" ≠ "محمد علي")
  let boundaryBonus = 50;
  for (const b of boundaries) {
    if (b < nameTokens.length && !form.unitStarts.has(b)) boundaryBonus = -50;
  }
  // 1. Exact consecutive prefix: "عبدالله عبدالكريم حسين" → person, father, grandfather
  let prefix = 0;
  while (prefix < nameTokens.length && prefix < lineage.length && lineage[prefix] === nameTokens[prefix]) prefix++;
  if (prefix === nameTokens.length) {
    // exact full-length match (the question names the whole lineage) gets a small extra
    const fullBonus = lineage.length === nameTokens.length ? 20 : 0;
    return 1000 + nameTokens.length * 100 + boundaryBonus + fullBonus;
  }
  // 2. Ordered subsequence (skipping a generation): "عبدالله حسين" → عبدالله بن عبدالكريم بن حسين
  let li = 1;
  let gaps = 0;
  for (let qi = 1; qi < nameTokens.length; qi++) {
    let found = false;
    while (li < lineage.length) {
      if (lineage[li] === nameTokens[qi]) {
        found = true;
        li++;
        break;
      }
      li++;
      gaps++;
    }
    if (!found) return 0;
  }
  return 600 + nameTokens.length * 100 - gaps * 15;
}

function scorePerson(
  nameTokens: string[],
  boundaries: Set<number>,
  person: ProcessedPerson,
  people: Map<string, ProcessedPerson>
): number {
  let best = 0;
  for (const form of getLineageForms(person, people)) {
    best = Math.max(best, scoreAgainstForm(nameTokens, boundaries, form));
  }
  return best;
}

export interface PersonMatchResult {
  best: ProcessedPerson | null;
  alternatives: ProcessedPerson[];
  /** number of people sharing the top score (>1 means the name is ambiguous) */
  tiedCount: number;
  nameTokens: string[];
}

function rankPeopleForTokens(
  nameTokens: NameTokens,
  people: Map<string, ProcessedPerson>,
  excludeFemales: boolean
): { person: ProcessedPerson; score: number }[] {
  const scored: { person: ProcessedPerson; score: number }[] = [];
  if (nameTokens.length === 0) return scored;
  for (const person of people.values()) {
    if (person.deleted) continue;
    if (excludeFemales && person.gender === 'f') continue;
    const s = scorePerson(nameTokens, nameTokens.boundaries || new Set<number>(), person, people);
    if (s > 0) scored.push({ person, score: s });
  }
  // Highest score first; on ties prefer the earlier (more senior) generation, then males
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.person.generation - b.person.generation ||
      (a.person.gender === b.person.gender ? 0 : a.person.gender === 'm' ? -1 : 1)
  );
  return scored;
}

function matchByNameTokens(
  inputTokens: NameTokens,
  people: Map<string, ProcessedPerson>,
  excludeFemales: boolean
): PersonMatchResult {
  let nameTokens: NameTokens = inputTokens;
  let ranked = rankPeopleForTokens(nameTokens, people, excludeFemales);
  // "لحسين" / "بعلي" / "وحسن": retry without a leading ل / ب / و when the token itself is not a name
  if (ranked.length === 0 && nameTokens.length > 0) {
    const first = nameTokens[0];
    if (first.length > 3 && ['ل', 'ب', 'و'].includes(first[0])) {
      const retryTokens: NameTokens = [first.slice(1), ...nameTokens.slice(1)];
      retryTokens.boundaries = nameTokens.boundaries;
      const retry = rankPeopleForTokens(retryTokens, people, excludeFemales);
      if (retry.length > 0) {
        ranked = retry;
        nameTokens = retryTokens;
      }
    }
  }
  if (ranked.length === 0) return { best: null, alternatives: [], tiedCount: 0, nameTokens };
  const top = ranked[0].score;
  const tiedCount = ranked.filter(r => r.score === top).length;
  return {
    best: ranked[0].person,
    alternatives: ranked.slice(1, 7).map(r => r.person),
    tiedCount,
    nameTokens
  };
}

/**
 * Finds the best matching person(s) in the tree for a given name query segment
 */
export function matchPersonFromText(
  rawSegment: string,
  people: Map<string, ProcessedPerson>,
  excludeFemales: boolean = false
): PersonMatchResult {
  const nameTokens = extractNameTokens(tokenizeArabicQuery(rawSegment));
  return matchByNameTokens(nameTokens, people, excludeFemales);
}

/**
 * Tries to split a question into two people ("بين X و Y", "X و Y", "X مع Y", "X وY").
 */
function splitTwoPeople(
  tokens: string[],
  people: Map<string, ProcessedPerson>,
  excludeFemales: boolean
): { a: PersonMatchResult; b: PersonMatchResult } | null {
  const candidates: number[] = [];
  tokens.forEach((t, i) => {
    if (t === 'و' || t === 'وبين' || t === 'مع') candidates.push(i);
  });

  const trySplit = (left: string[], right: string[]) => {
    const la = extractNameTokens(left);
    const rb = extractNameTokens(right);
    if (la.length === 0 || rb.length === 0) return null;
    const a = matchByNameTokens(la, people, excludeFemales);
    const b = matchByNameTokens(rb, people, excludeFemales);
    if (a.best && b.best && a.best.key !== b.best.key) return { a, b };
    return null;
  };

  for (const idx of candidates) {
    const res = trySplit(tokens.slice(0, idx), tokens.slice(idx + 1));
    if (res) return res;
  }

  // Attached prefix: "محمد وحسين" / "لحسين" / "بحسين" (only if the whole token is not itself a name)
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.length > 3 && ['و', 'ل', 'ب'].includes(t[0]) && !ALL_INTENT_WORDS.has(t)) {
      const rest = t.slice(1);
      if (rankPeopleForTokens([t], people, excludeFemales).length > 0) continue;
      const res = trySplit(tokens.slice(0, i), [rest, ...tokens.slice(i + 1)]);
      if (res) return res;
    }
  }
  return null;
}


/**
 * Formats a person's Deep Profile into eloquent Classical Arabic (الفصحى) sections and spoken summary
 */
export function formatDeepProfileResponse(
  query: string,
  profile: PersonDeepProfile,
  people: Map<string, ProcessedPerson>,
  alternatives: ProcessedPerson[] = [],
  isPrivacyRestricted: boolean = false
): AdvisorResponse {
  const { person } = profile;
  const isMale = person.gender === 'm';
  const genOrdinal = ARABIC_ORDINALS[person.generation] || `الجيل ${person.generation}`;

  const sections: AdvisorResponse['sections'] = [];

  // 1. عمود النسب المتصل والجذور التاريخية
  const rootsSub = hasHistoricalRootsSubtitle(person.key, people) ? `\n${HISTORICAL_ROOTS_LINE}` : '';
  const lineageParagraph = `${isMale ? 'هو' : 'هي'} «${profile.fullLineageText}»، ${isMale ? 'ينتمي' : 'تنتمي'} إلى ${genOrdinal} في شجرة عائلة الفردان الكرزكاني (${person.branchName || 'الأصل الجامع'}).${rootsSub}`;
  sections.push({
    heading: '١. عمود النسب المتصل والجذور التاريخية',
    content: lineageParagraph,
    badge: genOrdinal,
    tone: 'emerald'
  });

  // 2. الوالدة والجدات (للأب وللأم) — مخفي في وضع الزوار العام
  if (!isPrivacyRestricted) {
    const grandmothersLines: string[] = [];
    if (profile.motherInfo) {
      const motherOriginText = profile.motherPerson
        ? `من ذرية عائلة الفردان (${formatLineageString(profile.motherPerson.key, people)})`
        : profile.motherInfo.isFromFamily
        ? 'من كرائم عائلة الفردان'
        : profile.motherInfo.familyOrigin
        ? `من عائلة «${profile.motherInfo.familyOrigin}» الكريمة`
        : 'موثقة في سجل الأمهات';
      grandmothersLines.push(`• الوالدة الكريمة: «${profile.motherInfo.name}» (${motherOriginText}).`);
    } else {
      grandmothersLines.push(`• الوالدة الكريمة: لم يُدرج اسم الوالدة تفصيلاً في البطاقة الحالية بعد.`);
    }

    if (profile.paternalGrandmotherInfo) {
      const patGmLineage = profile.paternalGrandmotherPerson
        ? ` (${getQuadLineageName(profile.paternalGrandmotherPerson.key, people, 4)})`
        : profile.paternalGrandmotherInfo.familyOrigin
        ? ` (من عائلة ${profile.paternalGrandmotherInfo.familyOrigin})`
        : '';
      grandmothersLines.push(`• الجدة لأب (والدة الأب «${profile.father?.name || ''}»): السيدة «${profile.paternalGrandmotherInfo.name}»${patGmLineage}.`);
    } else if (profile.father) {
      grandmothersLines.push(`• الجدة لأب (والدة الأب «${profile.father.name}»): غير مسجلة حالياً في بطاقة الوالد.`);
    }

    if (profile.maternalGrandfather || profile.maternalGrandmotherInfo) {
      if (profile.maternalGrandfather) {
        grandmothersLines.push(
          `• الجد لأم (والد الوالدة): «${getQuadLineageName(profile.maternalGrandfather.key, people, 4)}».`
        );
      }
      if (profile.maternalGrandmotherInfo) {
        const matGmLineage = profile.maternalGrandmotherPerson
          ? ` (${getQuadLineageName(profile.maternalGrandmotherPerson.key, people, 4)})`
          : profile.maternalGrandmotherInfo.familyOrigin
          ? ` (من عائلة ${profile.maternalGrandmotherInfo.familyOrigin})`
          : '';
        grandmothersLines.push(`• الجدة لأم (والدة الأم): السيدة «${profile.maternalGrandmotherInfo.name}»${matGmLineage}.`);
      }
    }

    sections.push({
      heading: '٢. الوالدة والجدات (للأب وللأم)',
      content: grandmothersLines.join('\n'),
      badge: 'الأمهات والجدات',
      tone: 'rose'
    });
  }

  // 3. الأعمام والعمات (إخوة وأخوات الأب)
  const paternalRelativesLines: string[] = [];
  if (profile.paternalUncles.length > 0) {
    paternalRelativesLines.push(
      `• الأعمام (${profile.paternalUncles.length}): ${profile.paternalUncles.map(u => `«${u.name}»`).join('، ')}.`
    );
  } else {
    paternalRelativesLines.push(`• الأعمام: لا يوجد أعمام ذكور مسجلون غير الوالد.`);
  }

  if (!isPrivacyRestricted) {
    if (profile.paternalAunts.length > 0) {
      paternalRelativesLines.push(
        `• العمات (${profile.paternalAunts.length}): ${profile.paternalAunts.map(a => `«${a.name}»`).join('، ')}.`
      );
    } else {
      paternalRelativesLines.push(`• العمات: لا توجد عمات مسجلات في نفس الفرع المباشر.`);
    }
  }

  sections.push({
    heading: isPrivacyRestricted ? '٢. الأعمام (إخوة الأب)' : '٣. الأعمام والعمات (إخوة وأخوات الأب)',
    content: paternalRelativesLines.join('\n'),
    badge: isPrivacyRestricted
      ? `${profile.paternalUncles.length} أعمام`
      : `${profile.paternalUncles.length} أعمام · ${profile.paternalAunts.length} عمات`,
    tone: 'amber'
  });

  // 4. الأخوال والخالات (إخوة وأخوات الأم) — مخفي في وضع الزوار العام
  if (!isPrivacyRestricted) {
    const maternalRelativesLines: string[] = [];
    if (profile.motherPerson) {
      if (profile.maternalUncles.length > 0) {
        maternalRelativesLines.push(
          `• الأخوال المباشرون (${profile.maternalUncles.length}): ${profile.maternalUncles.map(u => `«${u.name}»`).join('، ')} (أبناء الجد لأم «${profile.maternalGrandfather?.name || ''}»).`
        );
      } else {
        maternalRelativesLines.push(`• الأخوال: لا يوجد أشقاء ذكور مسجلون للوالدة «${profile.motherPerson.name}».`);
      }
      if (profile.maternalAunts.length > 0) {
        maternalRelativesLines.push(
          `• الخالات المباشرات (${profile.maternalAunts.length}): ${profile.maternalAunts.map(a => `«${a.name}»`).join('، ')}.`
        );
      } else {
        maternalRelativesLines.push(`• الخالات: لا توجد شقيقات مسجلات للوالدة «${profile.motherPerson.name}».`);
      }
    } else if (profile.motherInfo?.familyOrigin) {
      maternalRelativesLines.push(
        `• الأخوال والخالات: من عائلة «${profile.motherInfo.familyOrigin}» الكريمة (خارج المشجر المباشر لعائلة الفردان).`
      );
    } else {
      maternalRelativesLines.push(
        `• الأخوال والخالات: يتطلب عرض أسماء الأخوال والخالات توثيق ارتباط الوالدة في سجل الأمهات.`
      );
    }

    sections.push({
      heading: '٤. الأخوال والخالات (قرابة جهة الأم)',
      content: maternalRelativesLines.join('\n'),
      badge: profile.motherPerson ? `${profile.maternalUncles.length} أخوال · ${profile.maternalAunts.length} خالات` : 'جهة الأم',
      tone: 'indigo'
    });
  }

  // 5. الإخوة والأخوات، المصاهرات، والأبناء
  const familyUnitLines: string[] = [];
  if (profile.brothers.length > 0 || (!isPrivacyRestricted && profile.sisters.length > 0)) {
    if (profile.brothers.length > 0) {
      familyUnitLines.push(`• الإخوة (${profile.brothers.length}): ${profile.brothers.map(b => `«${b.name}»`).join('، ')}.`);
    }
    if (!isPrivacyRestricted && profile.sisters.length > 0) {
      familyUnitLines.push(`• الأخوات (${profile.sisters.length}): ${profile.sisters.map(s => `«${s.name}»`).join('، ')}.`);
    }
  } else {
    familyUnitLines.push(`• الإخوة: لا يوجد إخوة مسجلون.`);
  }

  if (!isPrivacyRestricted) {
    if (profile.spouses.length > 0) {
      const spouseDescriptions = profile.spouses.map(sp => {
        if (sp.isFromFamily && sp.personKey && people.has(sp.personKey)) {
          return `«${getQuadLineageName(sp.personKey, people, 4)}» (من عائلة الفردان)`;
        }
        return `«${sp.name}»${sp.familyOrigin ? ` (من عائلة ${sp.familyOrigin})` : ''}`;
      });
      familyUnitLines.push(`• المصاهرة والزواج: اقترن بـ ${spouseDescriptions.join('، و')}.`);
    } else if (profile.husbandsFromTree.length > 0) {
      familyUnitLines.push(
        `• المصاهرة والزواج: مقترنة بـ ${profile.husbandsFromTree.map(h => `«${getQuadLineageName(h.key, people, 4)}»`).join('، و')}.`
      );
    }
  }

  if (profile.sons.length > 0 || profile.daughters.length > 0) {
    if (profile.sons.length > 0) {
      familyUnitLines.push(`• الأبناء الذكور (${profile.sons.length}): ${profile.sons.map(s => `«${s.name}»`).join('، ')}.`);
    }
    if (profile.daughters.length > 0) {
      if (isPrivacyRestricted) {
        const dCountText = profile.daughters.length === 1 ? 'بنت واحدة' : profile.daughters.length === 2 ? 'بنتان' : `${profile.daughters.length} بنات`;
        familyUnitLines.push(`• البنات: ${dCountText}.`);
      } else {
        familyUnitLines.push(`• البنات (${profile.daughters.length}): ${profile.daughters.map(d => `«${d.name}»`).join('، ')}.`);
      }
    }
    if (profile.totalDescendantsCount > profile.sons.length + profile.daughters.length) {
      familyUnitLines.push(`• إجمالي الذرية والأحفاد المسجلين في الشجرة: ${profile.totalDescendantsCount} فرداً.`);
    }
  } else {
    familyUnitLines.push(`• الأبناء والذرية: لا يوجد أبناء مسجلون حالياً في البطاقة.`);
  }

  sections.push({
    heading: isPrivacyRestricted ? '٣. الإخوة والأبناء والذرية' : '٥. الإخوة، المصاهرات، والأبناء والذرية',
    content: familyUnitLines.join('\n'),
    badge: `${profile.sons.length + profile.daughters.length} أبناء مباشرين`,
    tone: 'slate'
  });

  // Short, warm spoken summary (the full detail stays in the written sections)
  const spokenParts: string[] = [
    `${person.name}، ${isMale ? 'هو' : 'هي'} ${profile.fullLineageText}، من ${genOrdinal}.`
  ];
  if (!isPrivacyRestricted && profile.motherInfo) {
    spokenParts.push(
      `${isMale ? 'والدته' : 'والدتها'} ${profile.motherInfo.name}${
        profile.motherPerson && profile.maternalGrandfather ? ` بنت ${profile.maternalGrandfather.name}` : ''
      }.`
    );
  }
  if (profile.externalFatherName) {
    spokenParts.push(`${isMale ? 'أعمامه' : 'أعمامها'} من عائلة والده.`.replace('والده', isMale ? 'والده' : 'والدها'));
  } else if (profile.paternalUncles.length > 0) {
    spokenParts.push(
      profile.paternalUncles.length === 1
        ? `${isMale ? 'عمه' : 'عمها'} ${profile.paternalUncles[0].name}.`
        : `${isMale ? 'أعمامه' : 'أعمامها'}: ${spokenList(profile.paternalUncles, 8)}.`
    );
  }
  const childCount = profile.sons.length + (isPrivacyRestricted ? 0 : profile.daughters.length);
  if (childCount > 0) {
    spokenParts.push(
      `${isMale ? 'وله' : 'ولها'} من ${isPrivacyRestricted ? 'الأبناء' : 'الأبناء والبنات'} ${childCount}، ومجموع ${isMale ? 'ذريته' : 'ذريتها'} في الشجرة ${profile.totalDescendantsCount} فرداً.`
    );
  }

  return {
    query,
    queryType: 'person_deep_profile',
    title: `التحليل التفصيلي لنسب وقرابات «${getQuadLineageName(person.key, people, 4)}»`,
    spokenText: spokenParts.join(' '),
    sections,
    matchedPrimaryPerson: person,
    alternativeCandidates: alternatives
  };
}

/**
 * Formats a two-person Kinship Analysis into eloquent Classical Arabic (الفصحى) sections and spoken summary
 */
export function formatTwoPersonKinshipResponse(
  query: string,
  personA: ProcessedPerson,
  personB: ProcessedPerson,
  people: Map<string, ProcessedPerson>,
  alternatives: ProcessedPerson[] = [],
  isPrivacyRestricted: boolean = false
): AdvisorResponse {
  const kinship = analyzeKinship(personA.key, personB.key, people);
  const profileA = buildPersonDeepProfile(personA.key, people);
  const profileB = buildPersonDeepProfile(personB.key, people);

  const quadA = getQuadLineageName(personA.key, people, 4);
  const quadB = getQuadLineageName(personB.key, people, 4);

  if (!kinship) {
    return {
      query,
      queryType: 'not_found',
      title: 'تعذر إتمام المقارنة',
      spokenText: 'عذراً، تعذر إتمام تحليل صلة القرابة بين الاسمين المحددين.',
      sections: []
    };
  }

  // Kinship that passes through a woman (a family daughter) is from the MOTHER's side:
  // fix the most common titles and add a clear note for the rest.
  const pathA = kinship.pathFromAToAncestor || [];
  const pathB = kinship.pathFromBToAncestor || [];
  const isMaleA = personA.gender === 'm';
  let maternalSideNote = '';
  if (kinship.distanceA === 2 && kinship.distanceB === 1 && pathA[1]?.gender === 'f') {
    kinship.relationshipTitle = isMaleA ? 'ابن أخت' : 'بنت أخت';
    kinship.narrativeExplanation = `والدة «${personA.name}» هي «${pathA[1].name}»، وهي أخت «${personB.name}»؛ فـ«${personB.name}» ${personB.gender === 'm' ? 'خاله' : 'خالته'}.`;
  } else if (kinship.distanceA === 1 && kinship.distanceB === 2 && pathB[1]?.gender === 'f') {
    kinship.relationshipTitle = isMaleA ? 'خال' : 'خالة';
    kinship.narrativeExplanation = `«${personA.name}» ${isMaleA ? 'أخو' : 'أخت'} «${pathB[1].name}» والدة «${personB.name}».`;
  } else if (kinship.distanceA === 2 && kinship.distanceB === 0 && pathA[1]?.gender === 'f') {
    kinship.relationshipTitle = isMaleA ? 'حفيد من جهة البنت (سِبط)' : 'حفيدة من جهة البنت (سِبطة)';
    kinship.narrativeExplanation = `«${personA.name}» ${isMaleA ? 'ابن' : 'بنت'} «${pathA[1].name}» ابنة «${personB.name}».`;
  } else if (kinship.distanceA === 0 && kinship.distanceB === 2 && pathB[1]?.gender === 'f') {
    kinship.relationshipTitle = isMaleA ? 'جد لأم (والد الأم)' : 'جدة لأم (والدة الأم)';
    kinship.narrativeExplanation = `«${personA.name}» ${isMaleA ? 'والد' : 'والدة'} «${pathB[1].name}» أم «${personB.name}».`;
  } else {
    const womanA = pathA.slice(1, -1).find(x => x.gender === 'f');
    const womanB = pathB.slice(1, -1).find(x => x.gender === 'f');
    const via = [womanA, womanB].filter(Boolean) as ProcessedPerson[];
    if (via.length > 0) {
      maternalSideNote = `ملاحظة: هذه القرابة تمر عبر ${via.map(w => `«${w.name}»`).join(' و')}، أي أنها من جهة الأم وليست من جهة الأب؛ لذلك قد يختلف المسمى الدقيق (مثلاً: ابن عمة أو ابن خال بدلاً من ابن عم).`;
    }
  }

  const sections: AdvisorResponse['sections'] = [];
  if (maternalSideNote) {
    sections.push({ heading: 'تنبيه: قرابة من جهة الأم', content: maternalSideNote, badge: 'جهة الأم', tone: 'rose' });
  }

  // 1. الخلاصة المباشرة لصلة القرابة
  const summaryText = `«${quadA}» هو **${kinship.relationshipTitle}** بالنسبة إلى «${quadB}».\n${kinship.narrativeExplanation}${
    kinship.commonAncestor
      ? `\n• الجد المشترك الجامع لهما: «${getQuadLineageName(kinship.commonAncestor.key, people, 4)}» (يبعد عن الأول بـ ${kinship.distanceA} أجيال وعن الثاني بـ ${kinship.distanceB} أجيال).`
      : ''
  }`;

  sections.push({
    heading: `١. صلة القرابة من جهة الآباء (العصبة): ${kinship.relationshipTitle}`,
    content: summaryText.replace(/\*\*/g, ''),
    badge: kinship.relationshipTitle,
    tone: 'emerald'
  });

  // 2. تتبع عمود النسب للطرفين
  const rootsSubBoth =
    hasHistoricalRootsSubtitle(personA.key, people) || hasHistoricalRootsSubtitle(personB.key, people)
      ? [HISTORICAL_ROOTS_LINE]
      : [];
  const lineageBothText = [
    `• نسب الطرف الأول: ${formatLineageString(personA.key, people)} (الجيل ${personA.generation} - ${personA.branchName || 'الأصل'}).`,
    `• نسب الطرف الثاني: ${formatLineageString(personB.key, people)} (الجيل ${personB.generation} - ${personB.branchName || 'الأصل'}).`,
    ...rootsSubBoth
  ].join('\n');

  sections.push({
    heading: '٢. تتبع عمود النسب المتصل والجذور التاريخية',
    content: lineageBothText,
    badge: 'عمود النسب',
    tone: 'amber'
  });

  // 3 & 4: الأمهات والمصاهرة — مخفية في وضع الزوار العام
  if (!isPrivacyRestricted) {
    // 3. صلة القرابة من جهة الأمهات والجدات والأخوال
    const maternalLines: string[] = [];
    if (kinship.maternalKinship.hasMaternalRelation) {
      maternalLines.push(`• قرابة الأرحام والأخوال المشتركة: ${kinship.maternalKinship.maternalTitle} — ${kinship.maternalKinship.maternalExplanation}`);
    }
    if (profileA?.motherInfo) {
      maternalLines.push(
        `• والدة «${personA.name}»: السيدة «${profileA.motherInfo.name}»${
          profileA.paternalGrandmotherInfo ? `، وجدته لأبيه: «${profileA.paternalGrandmotherInfo.name}»` : ''
        }.`
      );
    }
    if (profileB?.motherInfo) {
      maternalLines.push(
        `• والدة «${personB.name}»: السيدة «${profileB.motherInfo.name}»${
          profileB.paternalGrandmotherInfo ? `، وجدته لأبيه: «${profileB.paternalGrandmotherInfo.name}»` : ''
        }.`
      );
    }
    if (maternalLines.length === 0) {
      maternalLines.push('• لا توجد قرابة مباشرة إضافية مسجلة من جهة الأمهات بين الطرفين بخلاف قرابة العصبة الأبوية.');
    }

    sections.push({
      heading: '٣. القرابة من جهة الأمهات والجدات والأخوال',
      content: maternalLines.join('\n'),
      badge: kinship.maternalKinship.hasMaternalRelation ? kinship.maternalKinship.maternalTitle : 'الأمهات والجدات',
      tone: 'rose'
    });

    // 4. صلة المصاهرة والزواج
    const inLawLines: string[] = [];
    if (kinship.inLawKinship.hasInLawRelation) {
      inLawLines.push(`• رابطة المصاهرة المباشرة: ${kinship.inLawKinship.spousalTitle} — ${kinship.inLawKinship.spousalExplanation}`);
      for (const item of kinship.inLawKinship.inLawsA) {
        if (item.explanation !== kinship.inLawKinship.spousalExplanation) {
          inLawLines.push(`• ${item.explanation}`);
        }
      }
      for (const item of kinship.inLawKinship.inLawsB) {
        if (item.explanation !== kinship.inLawKinship.spousalExplanation) {
          inLawLines.push(`• ${item.explanation}`);
        }
      }
    } else {
      inLawLines.push('• لا توجد رابطة مصاهرة مباشرة مسجلة بين الفردين، وتجمعهما رابطة الدم والنسب الأصيل في الشجرة.');
    }

    sections.push({
      heading: '٤. روابط المصاهرة والزواج',
      content: inLawLines.join('\n'),
      badge: kinship.inLawKinship.hasInLawRelation ? kinship.inLawKinship.spousalTitle : 'المصاهرة',
      tone: 'indigo'
    });
  }

  // Spoken Arabic summary (short and conversational)
  const spokenParts: string[] = [
    `${personA.name} بالنسبة إلى ${personB.name}: ${kinship.relationshipTitle}.`,
    kinship.narrativeExplanation
  ];
  if (!isPrivacyRestricted && kinship.maternalKinship.hasMaternalRelation) {
    spokenParts.push(`ومن جهة الأمهات والأخوال: ${kinship.maternalKinship.maternalExplanation}`);
  }
  if (!isPrivacyRestricted && kinship.inLawKinship.hasInLawRelation) {
    spokenParts.push(`ومن جهة المصاهرة: ${kinship.inLawKinship.spousalExplanation}`);
  }

  return {
    query,
    queryType: 'kinship_two_people',
    title: `صلة القرابة بين «${quadA}» و«${quadB}»`,
    spokenText: spokenParts.join(' '),
    sections,
    matchedPrimaryPerson: personA,
    matchedSecondaryPerson: personB,
    kinshipResult: kinship,
    alternativeCandidates: alternatives
  };
}

// ======================================================================
//  Direct-answer builders for focused single-person questions
// ======================================================================

function listNames(list: ProcessedPerson[], max: number = 25): string {
  if (list.length === 0) return '';
  const names = list.slice(0, max).map(p => `«${p.name}»`).join('، ');
  return list.length > max ? `${names}، وآخرون (${list.length - max})` : names;
}

function spokenList(list: ProcessedPerson[], max: number = 12): string {
  if (list.length === 0) return '';
  const names = list.slice(0, max).map(p => p.name);
  if (names.length === 1) return names[0];
  const head = names.slice(0, -1).join('، ');
  const tail = names[names.length - 1];
  return list.length > max ? `${names.join('، ')}، وغيرهم` : `${head} و${tail}`;
}

const PRIVATE_NOTE = 'هذه المعلومة تخص نساء العائلة، وهي متاحة لأفراد العائلة بعد إدخال رمز العائلة.';

// ===== نطق التواريخ والأعداد بعربية سليمة (للصوت الطبيعي وصوت الجهاز) =====
const DAY_ORDINALS = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
function spokenDayOrdinal(d: number): string {
  if (d <= 10) return DAY_ORDINALS[d];
  if (d === 11) return 'الحادي عشر';
  if (d < 20) return `${DAY_ORDINALS[d - 10]} عشر`;
  if (d === 20) return 'العشرين';
  if (d === 30) return 'الثلاثين';
  const tens = d < 30 ? 'العشرين' : 'الثلاثين';
  const one = d % 10 === 1 ? 'الحادي' : DAY_ORDINALS[d % 10];
  return `${one} و${tens}`;
}
/** العدد مجروراً: «سبعة وستين»، «مئتين»، «ألفين» (بعد «سنة» و«بعد») */
function genitiveNumber(n: number): string {
  return numberToArabicWords(n)
    .replace(/(عشر|ثلاث|أربع|خمس|ست|سبع|ثمان|تسع)ون/g, '$1ين')
    .replace(/مئتان/g, 'مئتين').replace(/ألفان/g, 'ألفين').replace(/اثنان/g, 'اثنين').replace(/اثنا/g, 'اثني');
}
/** «الثاني من يونيو سنة ألف وتسعمئة وخمسة وثمانين ميلادية، الموافق الثالث عشر من رمضان سنة ألف وأربعمئة وخمسة هجرية» */
function spokenDeathDate(iso: string | null | undefined): string | null {
  const g = parseIsoDate(iso);
  if (!g) return null;
  let out = `${spokenDayOrdinal(g.d)} من ${MONTHS[g.m - 1]} سنة ${genitiveNumber(g.y)} ميلادية`;
  try {
    const h = toHijri(g);
    if (h.y) out += `، الموافق ${spokenDayOrdinal(h.d)} من ${h.monthName} سنة ${genitiveNumber(h.y)} هجرية`;
  } catch {}
  return out;
}
/** «اليوم» «غداً» «بعد يومين» «بعد ثلاثة أيام» «بعد سبعة وستين يوماً» */
function spokenDaysLeft(n: number): string {
  if (n === 0) return 'اليوم';
  if (n === 1) return 'غداً';
  if (n === 2) return 'بعد يومين';
  if (n <= 10) return `بعد ${numberToArabicWords(n)} أيام`;
  return `بعد ${genitiveNumber(n)} يوماً`;
}

function buildDirectAnswer(
  intents: Set<AdvisorIntent>,
  profile: PersonDeepProfile,
  people: Map<string, ProcessedPerson>,
  isPrivacyRestricted: boolean
): { text: string; spoken: string; mapUrl?: string } | null {
  const p = profile.person;
  let mapUrl: string | undefined;
  const isMale = p.gender === 'm';
  const who = getQuadLineageName(p.key, people, 4);
  const lines: string[] = [];
  const spoken: string[] = [];

  if (intents.has('death') || intents.has('grave') || intents.has('age') || intents.has('anniversary')) {
    const deceased = !!(p.isDeceased || p.deathYear || p.deathDate);
    if (!deceased) {
      lines.push(`• لا يوجد في سجل الشجرة ما يفيد بوفاة «${who}».`);
      spoken.push(`لا يوجد في سجل الشجرة ما يفيد بوفاة ${p.name}.`);
      if (intents.has('age') && p.year) {
        const approx = new Date().getFullYear() - p.year;
        lines.push(`• سنة الميلاد المسجلة: ${p.year}، أي أن العمر التقريبي ${approx} سنة.`);
        spoken.push(`ولد سنة ${p.year}، وعمره التقريبي ${approx} سنة.`);
      } else if (intents.has('age')) {
        lines.push('• لم تُسجَّل سنة الميلاد في البطاقة، لذلك لا يمكن حساب العمر.');
        spoken.push('لم تسجل سنة الميلاد، لذلك لا يمكن حساب العمر.');
      }
    } else {
      const verb = isMale ? 'توفي' : 'توفيت';
      const gDate = formatGregorianAr(p.deathDate);
      const hDate = formatHijriAr(p.deathDate);
      const hYears = !gDate && p.deathYear ? hijriYearRangeAr(p.deathYear) : null;
      const rahimahu = isMale ? 'رحمه الله' : 'رحمها الله';
      if (gDate) {
        lines.push(`• ${verb} «${who}» بتاريخ ${gDate}م${hDate ? `، الموافق ${hDate}` : ''}.`);
        spoken.push(`${verb} ${p.name} في ${spokenDeathDate(p.deathDate)}، ${rahimahu}.`);
      } else if (p.deathYear) {
        lines.push(`• ${verb} «${who}» سنة ${p.deathYear}م${hYears ? ` (${hYears} تقريباً)` : ''}، ولم يُسجَّل اليوم والشهر.`);
        spoken.push(`${verb} ${p.name} سنة ${genitiveNumber(p.deathYear)} ميلادية، ${rahimahu}.`);
      } else {
        lines.push(`• ${verb} «${who}»، ولم يُسجَّل تاريخ الوفاة بعد.`);
        spoken.push(`${verb} ${p.name}، ${rahimahu}.`);
      }
      // الذكرى القادمة (ميلادياً ثم هجرياً) — تحتاج تاريخ الوفاة كاملاً
      if (intents.has('anniversary') || intents.has('death')) {
        if (gDate) {
          const today = todayYMD();
          const h = nextHijriAnniversary(p.deathDate, buildHijriLookahead(today, 360));
          const g = nextGregorianAnniversary(p.deathDate, today, 366);
          const at = (d: { y: number; m: number; d: number }) => formatGregorianAr(`${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`);
          // الميلادي هو الرسمي فيُذكر أولاً، ثم الهجري
          if (g) {
            lines.push(`• ${anniversaryOrdinal(g.years)}: ${daysUntilLabel(g.daysUntil)}${g.daysUntil > 1 ? ` (يوم ${at(g.date)}م)` : ''}.`);
            spoken.push(`${isMale ? 'وذكراه' : 'وذكراها'} ${spokenDaysLeft(g.daysUntil)}.`);
          }
          if (h) {
            lines.push(`• ${anniversaryOrdinal(h.years)} بالهجري: ${daysUntilLabel(h.daysUntil)}${h.daysUntil > 1 ? ` (يوم ${at(h.date)}م)` : ''}.`);
            if (intents.has('anniversary')) spoken.push(`وبالهجري ${spokenDaysLeft(h.daysUntil)}.`);
          }
        } else if (intents.has('anniversary')) {
          lines.push('• لا يمكن حساب موعد الذكرى: تاريخ الوفاة الكامل (اليوم والشهر) غير مسجل.');
          spoken.push('ولا يمكن حساب موعد الذكرى لأن تاريخ الوفاة الكامل غير مسجل.');
        }
      }
      if (p.deathPlace) lines.push(`• مكان الوفاة: ${p.deathPlace}.`);
      const age = computeAgeAtDeath(p);
      if (age === null && intents.has('age')) {
        lines.push('• العمر عند الوفاة: غير مسجل في البطاقة.');
        spoken.push('ولم يسجل عمره عند الوفاة.');
      }
      if (age !== null) {
        lines.push(`• العمر عند الوفاة: ${age} سنة تقريباً.`);
        if (intents.has('age') || intents.has('death')) spoken.push(`وكان عمره عند الوفاة ${age} سنة تقريباً.`.replace(isMale ? '' : 'عمره', isMale ? '' : 'عمرها'));
      }
      if (intents.has('grave') || intents.has('death')) {
        if (p.burialPlace) {
          lines.push(`• مكان الدفن: ${p.burialPlace}.`);
          spoken.push(`${isMale ? 'ودفن' : 'ودفنت'} في ${p.burialPlace}.`);
        } else {
          lines.push('• مكان الدفن: لم يُسجَّل بعد في سجل الراحلين.');
          if (intents.has('grave')) spoken.push('ولم يسجل مكان الدفن بعد في سجل الراحلين.');
        }
        const link = getGraveMapLink(p.graveMapUrl);
        if (link) {
          mapUrl = link;
          lines.push('• موقع القبر محدد على الخريطة: اضغط زر «موقع القبر على الخريطة» أسفل الإجابة.');
          if (intents.has('grave')) spoken.push('وموقع القبر محدد على الخريطة، اضغط زر موقع القبر أسفل الإجابة.');
        } else if (intents.has('grave')) {
          lines.push('• موقع القبر على الخريطة: لم يُحدَّد بعد.');
        }
      }
    }
  }

  if (intents.has('birth')) {
    if (p.birthDate || p.year) {
      lines.push(`• الميلاد: ${p.birthDate || `سنة ${p.year}`}.`);
      spoken.push(`${isMale ? 'ولد' : 'ولدت'} ${p.birthDate ? `بتاريخ ${p.birthDate}` : `سنة ${p.year}`}.`);
    } else {
      lines.push('• لم يُسجَّل تاريخ الميلاد في البطاقة بعد.');
      spoken.push('لم يسجل تاريخ الميلاد بعد.');
    }
  }

  if (intents.has('paternalUncles') && profile.externalFatherName) {
    lines.push(`• الأعمام من عائلة الوالد «${profile.externalFatherName}»، وهي غير مسجلة في الشجرة.`);
    spoken.push(`أعمامه من عائلة والده ${profile.externalFatherName}، وهي غير مسجلة في الشجرة.`);
  } else if (intents.has('paternalUncles')) {
    const u = profile.paternalUncles;
    lines.push(u.length ? `• الأعمام (${u.length}): ${listNames(u)}.` : '• لا يوجد أعمام مسجلون (الوالد بلا إخوة ذكور في الشجرة).');
    spoken.push(u.length ? `أعمامه: ${spokenList(u)}.` : 'لا يوجد أعمام مسجلون في الشجرة.');
    if (isPrivacyRestricted) lines.push(`• العمات: ${PRIVATE_NOTE}`);
    else if (profile.paternalAunts.length) {
      lines.push(`• العمات (${profile.paternalAunts.length}): ${listNames(profile.paternalAunts)}.`);
      spoken.push(`وعماته: ${spokenList(profile.paternalAunts)}.`);
    }
  }

  if (intents.has('maternalUncles')) {
    if (isPrivacyRestricted) {
      lines.push(`• الأخوال والخالات: ${PRIVATE_NOTE}`);
      spoken.push(PRIVATE_NOTE);
    } else if (!profile.motherInfo) {
      lines.push('• لم يُسجَّل اسم الوالدة في البطاقة، لذلك لا يمكن تحديد الأخوال.');
      spoken.push('لم يسجل اسم الوالدة، لذلك لا يمكن تحديد الأخوال.');
    } else if (!profile.maternalGrandfather) {
      lines.push(`• الوالدة «${profile.motherInfo.name}»${profile.motherInfo.familyOrigin ? ` من عائلة ${profile.motherInfo.familyOrigin}` : ''}، وأسرتها غير مسجلة في الشجرة، لذلك لا تتوفر أسماء الأخوال.`);
      spoken.push(`والدته ${profile.motherInfo.name}، وأسرتها غير مسجلة في الشجرة، لذلك لا تتوفر أسماء الأخوال.`);
    } else {
      const mu = profile.maternalUncles;
      const ma = profile.maternalAunts;
      lines.push(mu.length ? `• الأخوال (${mu.length}): ${listNames(mu)}.` : '• لا يوجد أخوال ذكور مسجلون.');
      if (ma.length) lines.push(`• الخالات (${ma.length}): ${listNames(ma)}.`);
      spoken.push(mu.length ? `أخواله: ${spokenList(mu)}.` : 'لا يوجد أخوال ذكور مسجلون.');
    }
  }

  if (intents.has('siblings')) {
    const b = profile.brothers;
    lines.push(b.length ? `• الإخوة (${b.length}): ${listNames(b)}.` : '• لا يوجد إخوة ذكور مسجلون.');
    spoken.push(b.length ? `إخوته: ${spokenList(b)}.` : 'لا يوجد إخوة ذكور مسجلون.');
    if (isPrivacyRestricted) lines.push(`• الأخوات: ${PRIVATE_NOTE}`);
    else if (profile.sisters.length) {
      lines.push(`• الأخوات (${profile.sisters.length}): ${listNames(profile.sisters)}.`);
      spoken.push(`وأخواته: ${spokenList(profile.sisters)}.`);
    }
  }

  if (intents.has('children')) {
    const s = profile.sons;
    const d = profile.daughters;
    lines.push(s.length ? `• الأبناء (${s.length}): ${listNames(s)}.` : '• لا يوجد أبناء ذكور مسجلون.');
    spoken.push(s.length ? `${isMale ? 'أبناؤه' : 'أبناؤها'}: ${spokenList(s)}.` : 'لا يوجد أبناء ذكور مسجلون.');
    if (isPrivacyRestricted) lines.push(`• البنات: ${PRIVATE_NOTE}`);
    else if (d.length) {
      lines.push(`• البنات (${d.length}): ${listNames(d)}.`);
      spoken.push(`و${isMale ? 'بناته' : 'بناتها'}: ${spokenList(d)}.`);
    }
    if (profile.totalDescendantsCount > s.length + d.length) {
      lines.push(`• مجموع الذرية المسجلة (أبناء وأحفاد): ${profile.totalDescendantsCount} فرداً.`);
      spoken.push(`ومجموع ذريته المسجلة ${profile.totalDescendantsCount} فرداً.`);
    }
  }

  if (intents.has('spouses')) {
    if (isPrivacyRestricted) {
      lines.push(`• الزوجات والمصاهرات: ${PRIVATE_NOTE}`);
      spoken.push(PRIVATE_NOTE);
    } else if (isMale) {
      const sp = profile.spouses;
      lines.push(sp.length ? `• الزوجات (${sp.length}): ${sp.map(x => `«${x.name}»${x.familyOrigin ? ` من عائلة ${x.familyOrigin}` : x.isFromFamily ? ' من عائلة الفردان' : ''}`).join('، ')}.` : '• لا توجد زوجات مسجلات في البطاقة.');
      spoken.push(sp.length ? `زوجاته: ${sp.map(x => x.name).join(' و')}.` : 'لا توجد زوجات مسجلات.');
    } else {
      const h = profile.husbandsFromTree;
      lines.push(h.length ? `• الزوج: ${h.map(x => `«${getQuadLineageName(x.key, people, 4)}»`).join('، ')}.` : '• لا يوجد زوج مسجل في الشجرة.');
      spoken.push(h.length ? `زوجها ${h.map(x => x.name).join(' و')}.` : 'لا يوجد زوج مسجل في الشجرة.');
    }
  }

  if (intents.has('parents')) {
    if (profile.externalFatherName) {
      lines.push(`• الوالد: «${profile.externalFatherName}» (من خارج عائلة الفردان).`);
      spoken.push(`والده ${profile.externalFatherName}.`);
    }
    if (profile.father) {
      lines.push(`• الوالد: «${getQuadLineageName(profile.father.key, people, 4)}».`);
      spoken.push(`${isMale ? 'والده' : 'والدها'} ${profile.father.name}.`);
    }
    if (profile.paternalGrandfather) {
      lines.push(`• الجد لأب: «${getQuadLineageName(profile.paternalGrandfather.key, people, 4)}».`);
      spoken.push(`وجده لأبيه ${profile.paternalGrandfather.name}.`);
    }
    if (isPrivacyRestricted) lines.push(`• الوالدة والجدات: ${PRIVATE_NOTE}`);
    else if (profile.motherInfo) {
      lines.push(`• الوالدة: «${profile.motherInfo.name}».`);
      spoken.push(`ووالدته ${profile.motherInfo.name}.`);
    }
  }

  if (lines.length === 0) return null;
  return { text: lines.join('\n'), spoken: spoken.join(' '), mapUrl };
}

function genderize(text: string, isMale: boolean): string {
  if (isMale) return text;
  return text
    .replace(/أعمامه/g, 'أعمامها').replace(/عماته/g, 'عماتها')
    .replace(/أخواله/g, 'أخوالها').replace(/إخوته/g, 'إخوتها').replace(/أخواته/g, 'أخواتها')
    .replace(/ووالدته/g, 'ووالدتها').replace(/والدته /g, 'والدتها ').replace(/وجده لأبيه/g, 'وجدها لأبيها')
    .replace(/ذريته/g, 'ذريتها').replace(/وكان عمره/g, 'وكان عمرها').replace(/يسجل عمره/g, 'يسجل عمرها').replace(/وعمره/g, 'وعمرها');
}

export function askGenealogyAdvisor(
  rawQuery: string,
  registry: FamilyTreeProcessed,
  explicitPersonAKey?: string,
  explicitPersonBKey?: string,
  isPrivacyRestricted: boolean = false
): AdvisorResponse {
  const query = (rawQuery || '').trim();
  const people = registry.people;
  const tokens = tokenizeArabicQuery(query);
  const intents = detectIntents(tokens);

  // 1. Explicit picks from the quick selector
  if (explicitPersonAKey && explicitPersonBKey) {
    const pA = people.get(explicitPersonAKey);
    const pB = people.get(explicitPersonBKey);
    if (pA && pB && !(isPrivacyRestricted && (pA.gender === 'f' || pB.gender === 'f'))) {
      return formatTwoPersonKinshipResponse(
        query || `ما صلة القرابة بين ${pA.name} و ${pB.name}؟`,
        pA, pB, people, [], isPrivacyRestricted
      );
    }
  } else if (explicitPersonAKey && !explicitPersonBKey) {
    const profile = buildPersonDeepProfile(explicitPersonAKey, people);
    if (profile && !(isPrivacyRestricted && profile.person.gender === 'f')) {
      const base = formatDeepProfileResponse(query || `تحليل نسب وقرابات ${profile.person.name}`, profile, people, [], isPrivacyRestricted);
      const direct = intents.size ? buildDirectAnswer(intents, profile, people, isPrivacyRestricted) : null;
      if (direct) {
        base.sections.unshift({ heading: 'الجواب المباشر', content: direct.text, badge: 'إجابة سؤالك', tone: 'amber' });
        base.spokenText = genderize(direct.spoken, profile.person.gender === 'm');
        if (direct.mapUrl) base.mapUrl = direct.mapUrl;
      }
      return base;
    }
  }

  // 2. Two people → kinship
  const pair = splitTwoPeople(tokens, people, isPrivacyRestricted);
  if (pair && pair.a.best && pair.b.best) {
    const alts = [...pair.a.alternatives.slice(0, 3), ...pair.b.alternatives.slice(0, 3)];
    const res = formatTwoPersonKinshipResponse(query, pair.a.best, pair.b.best, people, alts, isPrivacyRestricted);
    const notes: string[] = [];
    if (pair.a.tiedCount > 1) notes.push(`• الاسم «${pair.a.nameTokens.join(' بن ')}» مكرر في الشجرة (العدد: ${pair.a.tiedCount})، وتم اختيار «${getQuadLineageName(pair.a.best.key, people, 4)}».`);
    if (pair.b.tiedCount > 1) notes.push(`• الاسم «${pair.b.nameTokens.join(' بن ')}» مكرر في الشجرة (العدد: ${pair.b.tiedCount})، وتم اختيار «${getQuadLineageName(pair.b.best.key, people, 4)}».`);
    if (notes.length) {
      res.sections.unshift({
        heading: 'تنبيه: الاسم يحتمل أكثر من شخص',
        content: `${notes.join('\n')}\nلدقة أعلى اذكر اسم الأب والجد، أو اختر الشخص من قائمة «تحديد أسماء دقيقة».`,
        badge: 'تأكد من الاسم',
        tone: 'rose'
      });
    }
    return res;
  }

  // 3. Single person
  const nameTokens = extractNameTokens(tokens);
  const single = matchByNameTokens(nameTokens, people, isPrivacyRestricted);
  // سؤال عن الوفاة أو القبر أو الذكرى، والاسم مكرر: يُقدَّم المتوفى على الحي بالاسم نفسه
  const isDead = (x: ProcessedPerson) => !!(x.isDeceased || x.deathYear || x.deathDate);
  if (single.best && single.tiedCount > 1 && !isDead(single.best) && (intents.has('death') || intents.has('grave') || intents.has('anniversary'))) {
    const tied = single.alternatives.slice(0, single.tiedCount - 1);
    const dead = tied.find(isDead);
    if (dead) {
      single.alternatives = [single.best, ...single.alternatives.filter(x => x !== dead)];
      single.best = dead;
    }
  }
  if (single.best) {
    const profile = buildPersonDeepProfile(single.best.key, people);
    if (profile) {
      const base = formatDeepProfileResponse(query, profile, people, single.alternatives, isPrivacyRestricted);
      const isMale = profile.person.gender === 'm';
      const direct = intents.size ? buildDirectAnswer(intents, profile, people, isPrivacyRestricted) : null;
      if (direct) {
        base.sections.unshift({ heading: 'الجواب المباشر', content: direct.text, badge: 'إجابة سؤالك', tone: 'amber' });
        base.spokenText = genderize(direct.spoken, isMale);
        if (direct.mapUrl) base.mapUrl = direct.mapUrl;
      }
      if (single.tiedCount > 1) {
        const chosen = getQuadLineageName(single.best.key, people, 4);
        const others = single.alternatives.slice(0, 5).map(a => `«${getQuadLineageName(a.key, people, 4)}»`).join('، ');
        base.sections.unshift({
          heading: `تنبيه: الاسم مكرر في الشجرة (العدد: ${single.tiedCount})`,
          content: `تم عرض «${chosen}». ومن الأسماء المشابهة أيضاً: ${others}.\nلدقة أعلى اذكر اسم الأب والجد، مثل: «${[single.best.name, profile.father?.name, profile.paternalGrandfather?.name].filter(Boolean).join(' بن ')}».`,
          badge: 'تأكد من الاسم',
          tone: 'rose'
        });
        base.spokenText = `هذا الاسم مكرر في الشجرة، وسأجيبك عن ${chosen}. ${base.spokenText}`;
      }
      return base;
    }
  }

  // 3b. Privacy mode: the name belongs to a woman → explain instead of "not found"
  if (isPrivacyRestricted && nameTokens.length > 0) {
    const femaleMatch = matchByNameTokens(nameTokens, people, false);
    if (femaleMatch.best && femaleMatch.best.gender === 'f') {
      return {
        query,
        queryType: 'not_found',
        title: 'معلومات نساء العائلة محمية',
        spokenText: PRIVATE_NOTE,
        sections: [{ heading: 'خصوصية نساء العائلة', content: PRIVATE_NOTE, badge: 'خصوصية', tone: 'rose' }]
      };
    }
  }

  // 4. General family overview (no names in the question)
  const isOverview =
    nameTokens.length === 0 &&
    (intents.has('overview') || tokens.includes('عدد') || tokens.includes('عائله') || tokens.includes('الفردان') || tokens.includes('شجره'));
  if (isOverview) {
    return buildFamilyOverviewResponse(query, registry);
  }

  // 5. Nothing matched
  const unknownName = nameTokens.join(' ');
  const fallbackSpoken = unknownName
    ? `لم أجد في الشجرة اسماً يطابق «${unknownName}». تأكد من كتابة الاسم، أو اذكره مع اسم الأب والجد، مثل: محمد بن فردان.`
    : 'لم أفهم السؤال. اذكر اسم الشخص مع اسم أبيه أو جده، مثل: من هم أعمام عبدالله بن عبدالكريم؟';
  return {
    query,
    queryType: 'not_found',
    title: unknownName ? `لم يُعثر على «${unknownName}» في الشجرة` : 'يرجى توضيح السؤال',
    spokenText: fallbackSpoken,
    sections: [
      {
        heading: 'أمثلة على أسئلة يفهمها المستشار',
        content:
          '• صلة القرابة: «ما صلة القرابة بين محمد بن فردان و حسين بن فردان؟»\n' +
          '• النسب الكامل: «ما نسب عبدالله بن عبدالكريم؟»\n' +
          '• الأعمام والأخوال: «من هم أعمام وأخوال عبدالله عبدالكريم حسين؟»\n' +
          '• الأبناء والذرية: «كم عدد أبناء أيوب؟»\n' +
          '• الوفاة والقبر: «متى توفي حسين بن فردان؟ وأين قبره؟»\n' +
          '• الذكرى: «كم باقي على ذكرى محمد بن جعفر؟»\n' +
          '• عن العائلة: «كم عدد أفراد العائلة؟»\n' +
          'ويمكنك أيضاً اختيار الأشخاص مباشرة من زر «تحديد أسماء دقيقة من الشجرة».',
        badge: 'تلميح',
        tone: 'amber'
      }
    ]
  };
}

function buildFamilyOverviewResponse(query: string, registry: FamilyTreeProcessed): AdvisorResponse {
  const st = registry.stats;
  const deceased = Array.from(registry.people.values()).filter(p => !p.deleted && (p.isDeceased || p.deathYear || p.deathDate)).length;
  const spoken = `تضم شجرة عائلة الفردان الكرزكاني حالياً ${st.totalCount} اسماً عبر ${st.totalGenerations} أجيال، منهم ${st.maleCount} من الذكور و${st.femaleCount} من الإناث. تبدأ الشجرة من الجد الأكبر الشيخ علي الكرزكاني، فابنه يوسف، فعبد الحسين بن يوسف، الذي يتفرع عقبه إلى فرعين: فردان بن عبد الحسين ومنه محمد وحسين وذريتهما، وأيوب بن عبد الحسين وذريته.`;
  return {
    query,
    queryType: 'family_overview',
    title: 'نبذة عن شجرة عائلة الفردان الكرزكاني',
    spokenText: spoken,
    sections: [
      {
        heading: '١. الجذور والفروع',
        content: 'تبدأ الشجرة من الجد الأكبر «الشيخ علي الكرزكاني»، ومنه ابنه «يوسف»، ومنه «عبد الحسين بن يوسف» الذي يتفرع عقبه إلى:\n• «فردان بن عبد الحسين»، ومنه ابناه: محمد وحسين وذريتهما.\n• «أيوب بن عبد الحسين» وذريته.',
        badge: 'الأصول',
        tone: 'emerald'
      },
      {
        heading: '٢. أرقام من قاعدة البيانات',
        content: `• عدد الأسماء المسجلة: ${st.totalCount}.\n• عدد الأجيال: ${st.totalGenerations}.\n• الذكور: ${st.maleCount} | الإناث: ${st.femaleCount}.\n• الراحلون المسجلون في سجل الراحلين: ${deceased}.`,
        badge: `${st.totalCount} اسماً`,
        tone: 'amber'
      }
    ]
  };
}


// ======================================================================
//  Conversation layer: memory, clarifying questions and follow-up suggestions
// ======================================================================

const GREETING_WORDS = ['السلام', 'سلام', 'مرحبا', 'هلا', 'اهلا', 'اهلين', 'هاي', 'صباح', 'مساء', 'حياك', 'حياكم'];
const THANKS_WORDS = ['شكرا', 'مشكور', 'مشكوره', 'يعطيك', 'العافيه', 'تسلم', 'جزاك', 'ممتاز', 'رائع'];
const ABOUT_ME_WORDS = ['انت', 'تستطيع', 'تقدر', 'تساعدني', 'ساعدني', 'مساعده', 'وظيفتك', 'تفعل', 'تسوي', 'عنك', 'نفسك'];

function personFollowUps(
  person: ProcessedPerson,
  people: Map<string, ProcessedPerson>,
  asked: Set<AdvisorIntent>,
  isPrivacyRestricted: boolean
): { prompt: string; items: AdvisorFollowUp[] } {
  const m = person.gender === 'm';
  const items: AdvisorFollowUp[] = [];
  const add = (intent: AdvisorIntent, label: string, query: string) => {
    if (!asked.has(intent)) items.push({ label, query, personKey: person.key });
  };
  add('paternalUncles', m ? 'أعمامه' : 'أعمامها', m ? 'أعمامه' : 'أعمامها');
  // Maternal uncles come through women — hidden from visitors without the family code
  const hasMother = !!(person.mother && person.mother.name);
  if (!isPrivacyRestricted && hasMother) add('maternalUncles', m ? 'أخواله' : 'أخوالها', m ? 'أخواله' : 'أخوالها');
  add('children', m ? 'أبناؤه وذريته' : 'أبناؤها وذريتها', m ? 'أبنائه' : 'أبنائها');
  add('siblings', m ? 'إخوته' : 'إخوتها', m ? 'إخوته' : 'إخوتها');
  if (person.isDeceased || person.deathYear || person.deathDate) {
    add('death', m ? 'وفاته وقبره' : 'وفاتها وقبرها', m ? 'وفاته وقبره' : 'وفاتها وقبرها');
    if (person.deathDate) add('anniversary', m ? 'كم باقي على ذكراه' : 'كم باقي على ذكراها', m ? 'كم باقي على ذكراه' : 'كم باقي على ذكراها');
  }
  if (!isPrivacyRestricted) add('spouses', m ? 'زوجاته' : 'زوجها', m ? 'زوجاته' : 'زوجها');
  if (person.parentKey && people.get(person.parentKey)) {
    const parent = people.get(person.parentKey)!;
    // In sibt lineages the tree parent is the mother
    const parentIsMother = parent.gender === 'f';
    const rel = parentIsMother ? (m ? 'والدته' : 'والدتها') : (m ? 'والده' : 'والدها');
    if (!(parentIsMother && isPrivacyRestricted)) {
      items.push({ label: `عن ${rel} «${parent.name}»`, query: `${parentIsMother ? 'من هي' : 'من هو'} ${parent.name}`, personKey: parent.key });
    }
  }
  items.push({
    label: m ? 'قارنه بشخص آخر' : 'قارنها بشخص آخر',
    query: `ما صلة القرابة بين ${getQuadLineageName(person.key, people, 4)} و `,
    prefill: true
  });
  // Accusative forms for the spoken question ("أن تعرف أعمامه أو أبناءه")
  const accusative: [AdvisorIntent, string][] = [
    ['paternalUncles', m ? 'أعمامه' : 'أعمامها'],
    ['maternalUncles', m ? 'أخواله' : 'أخوالها'],
    ['children', m ? 'أبناءه' : 'أبناءها'],
    ['siblings', m ? 'إخوته' : 'إخوتها']
  ];
  const first = accusative
    .filter(([intent]) => !asked.has(intent) && !((isPrivacyRestricted || !hasMother) && intent === 'maternalUncles'))
    .slice(0, 2)
    .map(([, w]) => w);
  const prompt = first.length
    ? `هل تريد أن تعرف ${first.join(' أو ')}؟`
    : 'هل تريد أن تسأل عن شخص آخر؟';
  return { prompt, items: items.slice(0, 7) };
}

function kinshipFollowUps(res: AdvisorResponse, people: Map<string, ProcessedPerson>): { prompt: string; items: AdvisorFollowUp[] } {
  const items: AdvisorFollowUp[] = [];
  const a = res.matchedPrimaryPerson;
  const b = res.matchedSecondaryPerson;
  if (a) items.push({ label: `نسب ${a.name}`, query: `من هو ${a.name}`, personKey: a.key });
  if (b) items.push({ label: `نسب ${b.name}`, query: `من هو ${b.name}`, personKey: b.key });
  const lca = res.kinshipResult?.commonAncestor;
  if (lca) items.push({ label: `الجد المشترك «${lca.name}»`, query: `من هو ${lca.name}`, personKey: lca.key });
  if (a && b) items.push({ label: 'اعكس السؤال', query: `ما صلة القرابة بين ${b.name} و ${a.name}`, personKey: b.key, personBKey: a.key });
  return { prompt: 'هل تريد أن نتعمق في نسب أحدهما أو في الجد المشترك؟', items };
}

function overviewFollowUps(registry: FamilyTreeProcessed): AdvisorFollowUp[] {
  return (registry.heads || []).slice(0, 4).map(h => ({
    label: `ذرية ${h.name}`,
    query: 'أبنائه',
    personKey: h.key
  }));
}

function simpleReply(query: string, title: string, text: string, followUps: AdvisorFollowUp[]): AdvisorResponse {
  return {
    query,
    queryType: 'not_found',
    title,
    spokenText: text,
    sections: [{ heading: title, content: text, tone: 'emerald' }],
    followUps
  };
}

const STARTER_FOLLOWUPS: AdvisorFollowUp[] = [
  { label: 'من هو محمد بن فردان؟', query: 'من هو محمد بن فردان' },
  { label: 'كم عدد أفراد العائلة؟', query: 'كم عدد أفراد العائلة' },
  { label: 'صلة القرابة بين محمد وحسين ابني فردان', query: 'ما صلة القرابة بين محمد بن فردان و حسين بن فردان' }
];

// ───────────────────────── Conversation helpers ─────────────────────────

const nameVocabCache = new WeakMap<Map<string, ProcessedPerson>, Set<string>>();

/** Every word that appears in any name / lineage in the tree (normalized). */
function getNameVocabulary(people: Map<string, ProcessedPerson>): Set<string> {
  const cached = nameVocabCache.get(people);
  if (cached) return cached;
  const vocab = new Set<string>();
  for (const person of people.values()) {
    for (const form of getLineageForms(person, people)) {
      for (const t of form.tokens) vocab.add(t);
    }
    for (const t of normalizeArabic(person.name || '').split(/\s+/)) if (t) vocab.add(t);
  }
  nameVocabCache.set(people, vocab);
  return vocab;
}

function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (la > lb) i++;
    else if (lb > la) j++;
    else { i++; j++; }
  }
  return edits + (la - i) + (lb - j) <= 1;
}

const INTENT_WORD_SET = new Set<string>(Object.values(INTENT_WORDS).flat());

/**
 * Drops filler words that are not names and not genealogy words (e.g. colloquial "عطني"، "بالله"),
 * so "عطني أبناء أيوب" is understood as "أبناء أيوب". Near-misspellings of real names are kept.
 */
function dropUnknownWords(tokens: string[], people: Map<string, ProcessedPerson>): string[] {
  const vocab = getNameVocabulary(people);
  const known = (t: string) =>
    vocab.has(t) ||
    (t.length > 3 && /^[ولب]/.test(t) && vocab.has(t.slice(1))) ||
    (t.length > 4 && t.startsWith('ال') && vocab.has(t.slice(2)));
  return tokens.filter(t => {
    if (t.length < 2 || t === 'و' || t === 'ال') return true;
    if (STOP_SET.has(t) || INTENT_WORD_SET.has(t) || NAME_CONNECTORS.includes(t) || TITLE_WORDS.has(t)) return true;
    if (t === 'عمر' || t === 'ولد') return true;
    if (known(t)) return true;
    if (t.length >= 4) {
      for (const v of vocab) if (v.length >= 3 && withinOneEdit(t, v)) return true;
    }
    return false;
  });
}

const ORDINALS: string[][] = [
  ['الاول', 'اول', 'الاولي', 'واحد'],
  ['الثاني', 'ثاني', 'الثانيه', 'اثنين', 'اثنان'],
  ['الثالث', 'ثالث', 'الثالثه', 'ثلاثه'],
  ['الرابع', 'رابع', 'الرابعه', 'اربعه'],
  ['الخامس', 'خامس', 'الخامسه', 'خمسه'],
  ['السادس', 'سادس', 'السادسه', 'سته']
].map(list => list.map(w => normalizeArabic(w)));

/** "الأول" / "رقم 2" / "الثالث" → 0-based index (only for short replies) */
function detectOrdinal(raw: string, tokens: string[]): number | null {
  if (tokens.length > 4) return null;
  const digit = raw.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/(?:^|\s)([1-6])(?:\s|$)/);
  if (digit) return Number(digit[1]) - 1;
  for (const t of tokens) {
    for (let i = 0; i < ORDINALS.length; i++) {
      if (ORDINALS[i].includes(t)) return i;
    }
  }
  return null;
}

const YES_WORDS = ['نعم', 'ايوه', 'اكيد', 'اوكي', 'تمام', 'يب', 'بلي', 'طيب', 'ابي', 'ابغي', 'اريد', 'ياليت', 'لو', 'سمحت', 'تفضل', 'كمل', 'اكمل', 'زين', 'ممكن', 'و', 'حبيبي', 'اخي', 'يا', 'شكرا'].map(w => normalizeArabic(w));
const NO_WORDS = ['لا', 'كلا', 'خلاص', 'يكفي', 'كفايه'].map(w => normalizeArabic(w));

function isYesReply(raw: string, tokens: string[]): boolean {
  const r = raw.replace(/[؟?!.,،]/g, ' ').trim();
  if (/^(إيه|ايه|اي|إي|ايوا|أيوه|ايوه|أكيد|اوكي|أوكي|ok)$/i.test(r)) return true;
  if (!tokens.length || tokens.length > 4) return false;
  return tokens.some(t => YES_WORDS.slice(0, 7).includes(t) || t === normalizeArabic('ياليت')) && tokens.every(t => YES_WORDS.includes(t));
}

function isNoReply(tokens: string[]): boolean {
  if (!tokens.length || tokens.length > 4) return false;
  return NO_WORDS.includes(tokens[0]) && tokens.every(t => NO_WORDS.includes(t) || SMALL_TALK_WORDS.includes(t));
}

const ORDINAL_WORDS_SPOKEN = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];

/** "أيّهم تقصد؟" — lists the people who share the name (spoken: the first four, by number). */
function buildClarification(
  originalQuery: string,
  tied: ProcessedPerson[],
  shownName: string,
  people: Map<string, ProcessedPerson>
): AdvisorResponse {
  const options = tied.slice(0, 6).map(p => ({
    label: getQuadLineageName(p.key, people, 4),
    personKey: p.key,
    generation: p.generation
  }));
  const more = tied.length > options.length ? ` (وهناك ${tied.length - options.length} غيرهم؛ اذكر اسم الأب والجد للتحديد)` : '';
  const countText = tied.length === 2 ? 'شخصين' : tied.length <= 10 ? `${tied.length} أشخاص` : `${tied.length} شخصاً`;
  const question = `وجدت ${countText} باسم «${shownName}» في الشجرة. أيّهم تقصد؟${more}`;
  const spokenOptions = options.slice(0, 4).map((o, i) => `${ORDINAL_WORDS_SPOKEN[i]}: ${o.label}.`).join(' ');
  const spokenText = tied.length <= 4
    ? `عندي ${countText} باسم ${shownName}. ${spokenOptions} أيّهم تقصد؟ قل مثلاً: الأول، أو اذكر اسم أبيه.`
    : `عندي ${countText} باسم ${shownName}. ${spokenOptions} وغيرهم. أيّهم تقصد؟ قل رقمه، أو اذكر اسم أبيه وجده.`;
  return {
    query: originalQuery,
    queryType: 'not_found',
    title: 'أيّهم تقصد؟',
    spokenText,
    sections: [{ heading: 'الاسم يطابق أكثر من شخص', content: question, tone: 'amber', badge: 'توضيح' }],
    clarification: { question, originalQuery, options, allKeys: tied.slice(0, 40).map(p => p.key) }
  };
}

// ───────────────────────── Speech text ─────────────────────────

const ONES = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة',
  'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(HUNDREDS[h]);
  if (rest) {
    if (rest < 20) parts.push(ONES[rest]);
    else parts.push(rest % 10 ? `${ONES[rest % 10]} و${TENS[Math.floor(rest / 10)]}` : TENS[Math.floor(rest / 10)]);
  }
  return parts.join(' و');
}

/** Arabic words for a whole number (0 … 999,999) so the voice never reads digits one by one. */
export function numberToArabicWords(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n > 999999) return String(n);
  if (n === 0) return ONES[0];
  const th = Math.floor(n / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (th === 1) parts.push('ألف');
  else if (th === 2) parts.push('ألفان');
  else if (th >= 3 && th <= 10) parts.push(`${below1000(th)} آلاف`);
  else if (th > 10) parts.push(`${below1000(th)} ألفاً`);
  if (rest) parts.push(below1000(rest));
  return parts.join(' و');
}

/**
 * Turns display text into natural speech: joins "لـ فلان" → "لفلان", spells numbers and dates as words,
 * and removes symbols the voice would read out letter by letter.
 */
export function toSpeechText(text: string): string {
  let t = (text || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const dateWords = (y: string, m: string, d: string) => {
    const mi = Number(m) - 1;
    return `${numberToArabicWords(Number(d))} ${MONTHS[mi] || ''} ${numberToArabicWords(Number(y))}`;
  };
  t = t.replace(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/g, (_, y, m, d) => dateWords(y, m, d));
  t = t.replace(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/g, (_, d, m, y) => dateWords(y, m, d));
  t = t
    .replace(/(^|\s)([لب])ـ\s*/g, '$1$2')
    .replace(/ـ/g, '')
    .replace(/[«»"“”()\[\]{}•*#_|~]/g, ' ')
    .replace(/[:؛]/g, '،')
    .replace(/\s[—–-]\s/g, '، ')
    .replace(/\d+/g, m => numberToArabicWords(Number(m)))
    .replace(/\s+([،.؟!])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
}

/**
 * Conversational entry point: remembers the last person, asks for clarification
 * when a name is shared by several people, and suggests the next questions.
 */
export function askAdvisorInConversation(
  rawQuery: string,
  registry: FamilyTreeProcessed,
  context: AdvisorContext,
  explicitPersonAKey?: string,
  explicitPersonBKey?: string,
  isPrivacyRestricted: boolean = false
): { response: AdvisorResponse; context: AdvisorContext } {
  const rawText = (rawQuery || '').trim();
  const people = registry.people;
  // Remove colloquial filler that is neither a name nor a genealogy word ("عطني"، "بالله"…)
  const tokens = dropUnknownWords(tokenizeArabicQuery(rawText), people);
  const query = tokens.join(' ') || rawText;
  const intents = detectIntents(tokens);
  const nameTokens = extractNameTokens(tokens);

  const finish = (res: AdvisorResponse): { response: AdvisorResponse; context: AdvisorContext } => {
    res.query = rawText;
    // Pending questions only live for one turn
    let nextContext: AdvisorContext = { personKey: context.personKey, personBKey: context.personBKey };
    if (res.queryType === 'person_deep_profile' && res.matchedPrimaryPerson) {
      // A general "من هو" answer already mentions the paternal uncles, so offer the other topics first
      const samePerson = context.personKey === res.matchedPrimaryPerson.key;
      const covered = new Set<AdvisorIntent>([...intents, ...(samePerson ? context.covered || [] : [])]);
      if (intents.size === 0) covered.add('paternalUncles');
      const fu = personFollowUps(res.matchedPrimaryPerson, people, covered, isPrivacyRestricted);
      res.followUps = fu.items;
      res.followUpPrompt = fu.prompt;
      res.spokenText = `${res.spokenText} ${fu.prompt}`;
      nextContext = { personKey: res.matchedPrimaryPerson.key, suggested: fu.prompt.includes('أن تعرف') ? fu.items.find(i => !i.prefill) : undefined, covered: [...covered] };
    } else if (res.queryType === 'kinship_two_people') {
      const fu = kinshipFollowUps(res, people);
      res.followUps = fu.items;
      res.followUpPrompt = fu.prompt;
      res.spokenText = `${res.spokenText} ${fu.prompt}`;
      nextContext = {
        personKey: res.matchedPrimaryPerson?.key,
        personBKey: res.matchedSecondaryPerson?.key,
        suggested: fu.items[0]
      };
    } else if (res.queryType === 'family_overview') {
      res.followUps = overviewFollowUps(registry);
      res.followUpPrompt = 'هل تريد أن تتعرف على ذرية أحد الفروع؟';
    } else if (!res.followUps && !res.clarification) {
      res.followUps = STARTER_FOLLOWUPS;
    }
    if (res.clarification) {
      nextContext = {
        ...nextContext,
        pendingKeys: res.clarification.allKeys || res.clarification.options.map(o => o.personKey),
        pendingQuery: res.clarification.originalQuery,
        pendingNameTokens: [...nameTokens]
      };
    }
    return { response: res, context: nextContext };
  };

  // 1. Explicit picks (buttons, quick selector, clarification answers)
  if (explicitPersonAKey) {
    return finish(askGenealogyAdvisor(query, registry, explicitPersonAKey, explicitPersonBKey, isPrivacyRestricted));
  }

  // 1b. Answer to "أيّهم تقصد؟" — "الأول"، "رقم 2"، or the father's name ("ابن مكي")
  if (context.pendingKeys && context.pendingKeys.length && context.pendingQuery) {
    const pending = context.pendingKeys;
    const ord = detectOrdinal(rawText, tokens);
    if (ord !== null && ord < pending.length && intents.size === 0) {
      return finish(askGenealogyAdvisor(context.pendingQuery, registry, pending[ord], undefined, isPrivacyRestricted));
    }
    if (nameTokens.length > 0 && intents.size === 0) {
      const combined = [...(context.pendingNameTokens || []), ...nameTokens] as NameTokens;
      combined.boundaries = new Set([(context.pendingNameTokens || []).length]);
      const pendingSet = new Set(pending);
      const ranked = rankPeopleForTokens(combined, people, isPrivacyRestricted).filter(r => pendingSet.has(r.person.key));
      if (ranked.length === 1 || (ranked.length > 1 && ranked[0].score > ranked[1].score)) {
        return finish(askGenealogyAdvisor(context.pendingQuery, registry, ranked[0].person.key, undefined, isPrivacyRestricted));
      }
      if (ranked.length > 1) {
        // Still several — narrow the list and ask again
        const top = ranked[0].score;
        const tied = ranked.filter(r => r.score === top).map(r => r.person);
        const res = buildClarification(context.pendingQuery, tied, combined.join(' بن '), people);
        const out = finish(res);
        out.context.pendingNameTokens = [...combined];
        return out;
      }
    }
  }

  // 1c. "نعم" to the advisor's offer ("هل تريد أن تعرف أعمامه؟")
  if (context.suggested && isYesReply(rawText, tokens)) {
    const sg = context.suggested;
    return askAdvisorInConversation(sg.query, registry, { personKey: context.personKey, personBKey: context.personBKey, covered: context.covered }, sg.personKey, sg.personBKey, isPrivacyRestricted);
  }
  if (!context.suggested && isYesReply(rawText, tokens)) {
    return finish(simpleReply(rawText, 'تفضّل', 'تفضّل، اسألني عن أي شخص. قل مثلاً: من هو محفوظ محسن؟', STARTER_FOLLOWUPS));
  }
  if (isNoReply(tokens)) {
    return finish(simpleReply(rawText, 'حسناً', 'حسناً. اسألني عن أي شخص آخر متى شئت.', STARTER_FOLLOWUPS));
  }

  // 2a. "صباح الخير / مساء الخير" — صباح is also a real name in the tree, so only treat it as a greeting when paired with الخير/النور
  if (intents.size === 0 && nameTokens.length === 1 && (nameTokens[0] === 'صباح' || nameTokens[0] === 'مساء')
      && tokens.some(t => t === 'الخير' || t === 'النور')) {
    const morning = nameTokens[0] === 'صباح';
    return finish(simpleReply(query, morning ? 'صباح النور' : 'مساء النور',
      `${morning ? 'صباح النور' : 'مساء النور'}، أهلاً بك. أنا مستشار أنساب عائلة الفردان، اسألني عن نسب أي شخص، أو أعمامه وأخواله، أو صلة القرابة بين شخصين.`,
      STARTER_FOLLOWUPS));
  }

  // 2. Small talk (only when the message has no names and no genealogy question)
  if (nameTokens.length === 0 && intents.size === 0) {
    if (tokens.some(t => THANKS_WORDS.includes(t))) {
      return finish(simpleReply(query, 'العفو', 'العفو، يسعدني ذلك. هل لديك سؤال آخر عن أنساب العائلة؟', STARTER_FOLLOWUPS));
    }
    if (tokens.some(t => GREETING_WORDS.includes(t))) {
      return finish(simpleReply(query, 'أهلاً وسهلاً',
        'وعليكم السلام ورحمة الله، أهلاً بك. أنا مستشار أنساب عائلة الفردان، اسألني عن نسب أي شخص، أو أعمامه وأخواله، أو صلة القرابة بين شخصين.',
        STARTER_FOLLOWUPS));
    }
    if (tokens.some(t => ABOUT_ME_WORDS.includes(t))) {
      return finish(simpleReply(query, 'كيف أساعدك؟',
        'أستطيع أن أخبرك بنسب أي فرد في الشجرة، وأعمامه وأخواله وإخوته وأبنائه وذريته، وصلة القرابة بين أي شخصين، وتاريخ الوفاة ومكان القبر من سجل الراحلين. وأتذكر آخر شخص تحدثنا عنه، فيمكنك أن تسأل مثلاً: وأخواله؟',
        STARTER_FOLLOWUPS));
    }
  }

  // 3. Follow-up about the person we were just discussing ("وأخواله؟"، "متى توفي؟")
  const onlyOverview = intents.size === 1 && intents.has('overview');
  if (nameTokens.length === 0 && intents.size > 0 && !onlyOverview && context.personKey && people.get(context.personKey)) {
    if (intents.has('kinship') && context.personBKey && people.get(context.personBKey)) {
      return finish(askGenealogyAdvisor(query, registry, context.personKey, context.personBKey, isPrivacyRestricted));
    }
    return finish(askGenealogyAdvisor(query, registry, context.personKey, undefined, isPrivacyRestricted));
  }

  // 4. "وش علاقته بفلان؟" → kinship between the remembered person and the newly named one
  if (intents.has('kinship') && context.personKey && nameTokens.length > 0) {
    const pair = splitTwoPeople(tokens, people, isPrivacyRestricted);
    if (!pair) {
      const other = matchByNameTokens(nameTokens, people, isPrivacyRestricted);
      if (other.best && other.best.key !== context.personKey) {
        return finish(askGenealogyAdvisor(query, registry, context.personKey, other.best.key, isPrivacyRestricted));
      }
    }
  }

  // 5. Ambiguous single name → ask which one
  const pairCheck = splitTwoPeople(tokens, people, isPrivacyRestricted);
  if (!pairCheck && nameTokens.length > 0) {
    const ranked = rankPeopleForTokens(nameTokens, people, isPrivacyRestricted);
    if (ranked.length > 1 && ranked[0].score === ranked[1].score) {
      const top = ranked[0].score;
      const tied = ranked.filter(r => r.score === top).map(r => r.person);
      return finish(buildClarification(query, tied, nameTokens.join(' بن '), people));
    }
  }

  // 6. Normal answer
  return finish(askGenealogyAdvisor(query, registry, undefined, undefined, isPrivacyRestricted));
}
