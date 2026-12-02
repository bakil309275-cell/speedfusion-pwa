// ============================================
// AL-AISAI CLOUD – Password Utilities
// ============================================
// أدوات مركزية لتشفير كلمات المرور والتحقق منها.
// يعتمد على bcryptjs (أنقى من bcrypt وأخف في Docker).
//
// ملاحظة أمنية: bcrypt يعالج أول 72 بايتاً فقط من كلمة المرور.
// لذلك نفرض حداً أقصى (128 حرفاً) للتحقق المبكر وتفادي السلوك المفاجئ.

import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;
const MAX_BYTES = 72;

/**
 * يولّد بصمة bcrypt آمنة لكلمة المرور.
 * @throws إذا كانت كلمة المرور غير صالحة
 */
export async function hashPassword(plain: string): Promise<string> {
  if (typeof plain !== "string" || plain.length < 6) {
    throw new Error("كلمة المرور قصيرة جداً");
  }
  if (Buffer.byteLength(plain, "utf8") > MAX_BYTES) {
    throw new Error("كلمة المرور طويلة جداً (تجاوزت 72 بايتاً)");
  }
  return bcrypt.hash(plain, SALT_ROUNDS);
}

/**
 * يتحقق من مطابقة كلمة المرور للبصمة.
 * يعيد false دائماً عند أي خطأ (لا يرمي استثناء).
 */
export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  if (typeof plain !== "string" || typeof hash !== "string" || !hash) {
    return false;
  }
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}