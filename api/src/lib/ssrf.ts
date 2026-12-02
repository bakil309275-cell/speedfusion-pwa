import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
const BLOCKED_RANGES = [/^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2[0-9]|3[0-1])\./, /^169\.254\./, /^0\./, /^100\.(6[4-9]|[7-9][0-9]|1[0-2][0-7])\./, /^224\./, /^240\./];
function isBlockedIp(ip: string): boolean {
  if (ip === "::1" || ip === "0:0:0:0:0:0:0:1") return true;
  if (ip.startsWith("fe80:")) return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  return BLOCKED_RANGES.some((rx) => rx.test(ip));
}
export class SsrfError extends Error { constructor(msg: string) { super(msg); this.name = "SsrfError"; } }
export async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new SsrfError("رابط غير صالح"); }
  if (!["http:", "https:"].includes(url.protocol)) throw new SsrfError("يُسمح فقط بروابط HTTP و HTTPS");
  if (isIP(url.hostname)) { if (isBlockedIp(url.hostname)) throw new SsrfError("عنوان IP خاص غير مسموح"); return url; }
  try {
    const addresses = await lookup(url.hostname, { all: true });
    if (addresses.length === 0) throw new SsrfError("تعذّر حل اسم النطاق");
    for (const addr of addresses) { if (isBlockedIp(addr.address)) throw new SsrfError(`النطاق يحل إلى IP محظور (${addr.address})`); }
  } catch (err: any) { if (err instanceof SsrfError) throw err; throw new SsrfError(`فشل التحقق من النطاق: ${err.message}`); }
  return url;
}
