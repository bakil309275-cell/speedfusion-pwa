// ============================================
// AL-AISAI CLOUD – Slug Utilities
// ============================================
// توليد روابط فرعية (slugs) صالحة وآمنة من نصوص
// عربية أو إنجليزية، مع دعم الترجمة الصوتية العربية.
// التصميم "نقي" (pure) قدر الإمكان، ويستقبل دالة
// فحص (checker) للتحقق من التفرّد حتى يبقى قابلاً للاختبار.

// ============================================
// خريطة الترجمة الصوتية العربية -> لاتينية
// ============================================
const ARABIC_MAP: Readonly<Record<string, string>> = {
  ا: "a",
  أ: "a",
  إ: "i",
  آ: "aa",
  ب: "b",
  ت: "t",
  ث: "th",
  ج: "j",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "dh",
  ر: "r",
  ز: "z",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "d",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "q",
  ك: "k",
  ل: "l",
  م: "m",
  ن: "n",
  ه: "h",
  و: "w",
  ي: "y",
  ى: "a",
  ة: "h",
  ء: "",
  ئ: "y",
  ؤ: "w",
};

const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g; // تشكيل وتطويل

// ============================================
// الترجمة الصوتية
// ============================================
function transliterate(input: string): string {
  // استبدال "لا" (لام ألف) قبل معالجة الحروف المفردة
  const prepared = input.replace(/لا/g, "la").replace(DIACRITICS, "");
  let out = "";
  for (const ch of prepared) {
    const mapped = ARABIC_MAP[ch];
    out += mapped !== undefined ? mapped : ch;
  }
  return out;
}

// ============================================
// slugify: تحويل نص إلى slug صالح
// ============================================
export function slugify(input: string): string {
  if (typeof input !== "string") return "";
  const translit = transliterate(input);
  return translit
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // إزالة علامات التشكيل اللاتينية
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

// ============================================
// لاحقة عشوائية قصيرة
// ============================================
function randomSuffix(len = 6): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

// ============================================
// التحقق من صيغة slug
// ============================================
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/.test(slug);
}

// ============================================
// توليد slug فريد
// ============================================
export type SlugExistsChecker = (slug: string) => Promise<boolean>;

export async function generateUniqueSlug(
  base: string,
  exists: SlugExistsChecker,
  maxAttempts = 5
): Promise<string> {
  const root = slugify(base) || "project";

  // محاولة الاسم النقي أولاً
  if (!(await exists(root))) return root;

  // ثم لاحقة عشوائية
  for (let i = 0; i < maxAttempts; i++) {
    const candidate = `${root}-${randomSuffix()}`;
    if (!(await exists(candidate))) return candidate;
  }

  // شبكة أمان أخيرة
  return `project-${randomSuffix(12)}`;
}