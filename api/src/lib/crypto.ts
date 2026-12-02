// ============================================
// AL-AISAI CLOUD – Crypto Utilities
// ============================================
// تشفير آمن للبيانات الحساسة (مفاتيح مزودي التخزين)
// باستخدام AES-256-GCM (تشفير مصادَق).
//
// مفتاح التشفير يُشتق من JWT_SECRET عبر HKDF-SHA256،
// مما يجنّبنا متغير بيئة إضافياً. تنبيه مهم: تغيير
// JWT_SECRET يُبطل القدرة على فك تشفير البيانات المخزنة.
//
// الصيغة المخزّنة: base64( IV(12) || TAG(16) || CIPHERTEXT )

import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";

const ALG = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;

let cachedKey: Buffer | null = null;

function getMasterKey(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET غير معرّف أو قصير جداً، لا يمكن تشفير البيانات الحساسة"
    );
  }
  const derived = hkdfSync(
    "sha256",
    Buffer.from(secret, "utf8"),
    Buffer.from("alaisai-cloud-storage-v1", "utf8"),
    Buffer.from("storage-providers-encryption", "utf8"),
    KEY_LEN
  );
  cachedKey = Buffer.from(derived);
  return cachedKey;
}

/**
 * يشفّر نصاً ويعيد base64 يحتوي IV + TAG + CIPHERTEXT.
 */
export function encryptString(plain: string): string {
  if (typeof plain !== "string") {
    throw new Error("encryptString: المدخل يجب أن يكون نصاً");
  }
  const key = getMasterKey();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALG, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

/**
 * يفك تشفير نص مُخزَّن سابقاً. يرمي استثناء عند التلاعب.
 */
export function decryptString(payload: string): string {
  if (typeof payload !== "string" || payload.length === 0) {
    throw new Error("decryptString: payload مطلوب");
  }
  const buf = Buffer.from(payload, "base64");
  if (buf.length < IV_LEN + TAG_LEN + 1) {
    throw new Error("decryptString: payload غير صالح");
  }
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const ciphertext = buf.subarray(IV_LEN + TAG_LEN);
  const key = getMasterKey();
  const decipher = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return plain.toString("utf8");
}

/** يشفر كائناً JSON. */
export function encryptJson(obj: unknown): string {
  return encryptString(JSON.stringify(obj));
}

/** يفك تشفير كائن JSON. */
export function decryptJson<T = unknown>(payload: string): T {
  return JSON.parse(decryptString(payload)) as T;
}