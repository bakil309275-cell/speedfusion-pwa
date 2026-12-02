// ============================================
// AL-AISAI CLOUD – Rclone RC Client
// ============================================
// يتصل بـ rclone RC API (المنفذ 5572) للتحكم في
// التخزين الموحّد (Union)، قراءة، حذف، إدارة.
// المراجع: https://rclone.org/rc/

const RCLONE_API_URL = process.env.RCLONE_API_URL || "http://rclone:5572";
const RCLONE_API_USER = process.env.RCLONE_API_USER || "admin";
const RCLONE_API_PASS = process.env.RCLONE_API_PASS || "rclone_pass";

// استدعاء داخلي موحّد
async function rcCall<T = unknown>(
  method: string,
  params: Record<string, unknown> = {}
): Promise<T> {
  const auth = Buffer.from(
    `${RCLONE_API_USER}:${RCLONE_API_PASS}`
  ).toString("base64");

  const res = await fetch(`${RCLONE_API_URL}/${method}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Rclone RC "${method}" failed (${res.status}): ${text.slice(0, 300)}`
    );
  }

  return (await res.json()) as T;
}

// ============================================
// الأنواع
// ============================================
export interface RcloneRemote {
  name: string;
  type: string;
}

export interface RcloneDirEntry {
  Path: string;
  Name: string;
  Size: number;
  MimeType: string;
  ModTime: string;
  IsDir: boolean;
}

// ============================================
// الواجهة العامة (API)
// ============================================
export const rclone = {
  /** يختبر الاتصال بالـ RC API */
  async ping(): Promise<boolean> {
    try {
      await rcCall("rc/noop");
      return true;
    } catch {
      return false;
    }
  },

  /** يعيد قائمة الـ remotes المُعرَّفة في rclone.conf */
  async listRemotes(): Promise<RcloneRemote[]> {
    const out = await rcCall<{ remotes: string[] }>("config/listremotes");
    const names = (out.remotes || []).map((n) => n.replace(/:$/, ""));
    const result: RcloneRemote[] = [];
    for (const name of names) {
      let type = "unknown";
      try {
        const cfg = await rcCall<{ type?: string }>("config/get", { name });
        type = cfg.type || "unknown";
      } catch {
        /* تجاهل */
      }
      result.push({ name, type });
    }
    return result;
  },

  /** يعيد قائمة محتويات مسار داخل remote معيّن */
  async list(fs: string, remotePath = ""): Promise<RcloneDirEntry[]> {
    const out = await rcCall<{ list?: RcloneDirEntry[] }>("operations/list", {
      fs: `${fs.replace(/:$/, "")}:`,
      remote: remotePath,
    });
    return out.list || [];
  },

  /** يحذف ملفاً واحداً */
  async deleteFile(fs: string, remotePath: string): Promise<void> {
    await rcCall("operations/deletefile", {
      fs: `${fs.replace(/:$/, "")}:`,
      remote: remotePath,
    });
  },

  /** ينشئ مجلداً (بما فيه الآباء) */
  async mkdir(fs: string, remotePath: string): Promise<void> {
    await rcCall("operations/mkdir", {
      fs: `${fs.replace(/:$/, "")}:`,
      remote: remotePath,
    });
  },

  /** يعيد معلومات إحصائية عن Union remote */
  async about(fs = "union-remote"): Promise<{
    total: number;
    used: number;
    free: number;
  } | null> {
    try {
      const out = await rcCall<{ total?: number; used?: number; free?: number }>(
        "operations/about",
        { fs: `${fs.replace(/:$/, "")}:` }
      );
      return {
        total: out.total || 0,
        used: out.used || 0,
        free: out.free || 0,
      };
    } catch {
      return null;
    }
  },
};