// ============================================
// AL-AISAI CLOUD – API Client
// ============================================
// عميل HTTP موحّد للاتصال بالخادم الخلفي.
// - يخزّن JWT في localStorage
// - يتعامل مع انتهاء الصلاحية (401) بشكل نظيف
// - يفرّق بين أخطاء الشبكة (offline) وأخطاء الخادم
// - يطلق حدث custom عند تسجيل الخروج القسري
// - يدعم Timeout و Abort

// ============================================
// الأنواع
// ============================================
export interface ApiError extends Error {
  status: number;
  code: string;
  issues?: unknown;
  isNetworkError?: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string | null;
  status: "draft" | "building" | "live" | "failed";
  deployType: "static" | "node" | "compose";
  repoUrl: string | null;
  buildCommand: string | null;
  outputDir: string | null;
  customDomain: string | null;
  envVars: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface Deployment {
  id: string;
  projectId: string;
  status: "queued" | "building" | "success" | "failed";
  commitHash: string | null;
  log: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface StorageProvider {
  id: string;
  name: string;
  type: "s3" | "b2" | "r2" | "webdav" | "local";
  isActive: boolean;
  createdAt: string;
  config: Record<string, unknown>;
}

// ============================================
// التخزين المحلي للرمز
// ============================================
const TOKEN_KEY = "alaisai_cloud_token";
const USER_KEY = "alaisai_cloud_user";

export const tokenStore = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string): void {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* تجاهل */
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      /* تجاهل */
    }
  },
};

export const userStore = {
  get(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  },
  set(user: User): void {
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {
      /* تجاهل */
    }
  },
};

// حدث يُطلق عند انتهاء الصلاحية، يستمع له App لعرض شاشة الدخول
export const AUTH_EXPIRED_EVENT = "alaisai:auth-expired";

// ============================================
// الطلب الأساسي
// ============================================
const BASE = "/api";
const DEFAULT_TIMEOUT = 20_000;

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  body?: unknown;
  timeout?: number;
  auth?: boolean; // الافتراضي true
  signal?: AbortSignal;
}

async function request<T>(
  path: string,
  opts: RequestOptions = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    timeout = DEFAULT_TIMEOUT,
    auth = true,
    signal,
  } = opts;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (body !== undefined) headers["Content-Type"] = "application/json";

  if (auth) {
    const token = tokenStore.get();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  // دمج الإشارات إن وُجدت
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort());
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const isAbort = (err as Error).name === "AbortError";
    const e = new Error(
      isAbort
        ? "انتهت مهلة الطلب أو تم إلغاؤه"
        : "تعذّر الاتصال بالخادم، تحقق من اتصالك بالإنترنت"
    ) as ApiError;
    e.status = 0;
    e.code = isAbort ? "TIMEOUT" : "NETWORK";
    e.isNetworkError = !isAbort;
    throw e;
  }
  clearTimeout(timer);

  // 204 لا محتوى
  if (res.status === 204) return undefined as T;

  let data: unknown = null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    data = await res.text();
  }

  if (!res.ok) {
    // 401 يعني انتهاء الصلاحية
    if (res.status === 401 && auth) {
      tokenStore.clear();
      try {
        window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
      } catch {
        /* تجاهل */
      }
    }

    const errData = data as
      | { error?: string; message?: string; issues?: unknown }
      | null;
    const e = new Error(
      errData?.message ||
        errData?.error ||
        `فشل الطلب (HTTP ${res.status})`
    ) as ApiError;
    e.status = res.status;
    e.code = errData?.error || "HTTP_ERROR";
    e.issues = errData?.issues;
    throw e;
  }

  return data as T;
}

// ============================================
// الواجهة العامة
// ============================================
export const api = {
  // ---------- Auth ----------
  auth: {
    async register(input: {
      email: string;
      password: string;
      name: string;
    }): Promise<{ user: User; token: string }> {
      const r = await request<{ user: User; token: string }>(
        "/auth/register",
        { method: "POST", body: input, auth: false }
      );
      tokenStore.set(r.token);
      userStore.set(r.user);
      return r;
    },

    async login(input: {
      email: string;
      password: string;
    }): Promise<{ user: User; token: string }> {
      const r = await request<{ user: User; token: string }>("/auth/login", {
        method: "POST",
        body: input,
        auth: false,
      });
      tokenStore.set(r.token);
      userStore.set(r.user);
      return r;
    },

    async me(): Promise<{ user: User }> {
      const r = await request<{ user: User }>("/auth/me");
      userStore.set(r.user);
      return r;
    },

    async updateMe(input: {
      name?: string;
      password?: string;
    }): Promise<{ user: User }> {
      const r = await request<{ user: User }>("/auth/me", {
        method: "PATCH",
        body: input,
      });
      userStore.set(r.user);
      return r;
    },

    logout(): void {
      tokenStore.clear();
    },
  },

  // ---------- Projects ----------
  projects: {
    async list(params?: {
      status?: Project["status"];
      limit?: number;
    }): Promise<{ projects: Project[]; total: number }> {
      const q = new URLSearchParams();
      if (params?.status) q.set("status", params.status);
      if (params?.limit) q.set("limit", String(params.limit));
      const qs = q.toString();
      return request(`/projects${qs ? `?${qs}` : ""}`);
    },

    async create(input: {
      name: string;
      slug?: string;
      description?: string;
      deployType?: Project["deployType"];
      repoUrl?: string;
      buildCommand?: string;
      outputDir?: string;
      customDomain?: string;
      envVars?: Record<string, string>;
    }): Promise<{ project: Project }> {
      return request("/projects", { method: "POST", body: input });
    },

    async get(id: string): Promise<{ project: Project }> {
      return request(`/projects/${id}`);
    },

    async update(
      id: string,
      input: Partial<{
        name: string;
        slug: string;
        description: string;
        deployType: Project["deployType"];
        repoUrl: string;
        buildCommand: string;
        outputDir: string;
        customDomain: string;
        envVars: Record<string, string>;
      }>
    ): Promise<{ project: Project }> {
      return request(`/projects/${id}`, { method: "PATCH", body: input });
    },

    async remove(id: string): Promise<void> {
      await request(`/projects/${id}`, { method: "DELETE" });
    },

    async deploy(id: string): Promise<{ deployment: Deployment }> {
      return request(`/projects/${id}/deploy`, { method: "POST" });
    },

    async deployments(
      id: string,
      limit = 20
    ): Promise<{ deployments: Deployment[]; total: number }> {
      return request(`/projects/${id}/deployments?limit=${limit}`);
    },
  },

  // ---------- Storage ----------
  storage: {
    async list(): Promise<{ providers: StorageProvider[]; total: number }> {
      return request("/storage");
    },

    async create(input: {
      name: string;
      type: StorageProvider["type"];
      config: Record<string, unknown>;
    }): Promise<{ provider: StorageProvider }> {
      return request("/storage", { method: "POST", body: input });
    },

    async get(id: string): Promise<{ provider: StorageProvider }> {
      return request(`/storage/${id}`);
    },

    async update(
      id: string,
      input: Partial<{
        name: string;
        isActive: boolean;
        config: Record<string, unknown>;
      }>
    ): Promise<{ provider: StorageProvider }> {
      return request(`/storage/${id}`, { method: "PATCH", body: input });
    },

    async remove(id: string): Promise<void> {
      await request(`/storage/${id}`, { method: "DELETE" });
    },

    async test(
      id: string
    ): Promise<{
      providerId: string;
      name: string;
      type: string;
      result: {
        ok: boolean;
        message: string;
        details?: Record<string, unknown>;
      };
    }> {
      return request(`/storage/${id}/test`, { method: "POST" });
    },

    async unionStatus(): Promise<{
      union: {
        name: string;
        about: { total: number; used: number; free: number } | null;
        remotes: { name: string; type: string }[];
      };
    }> {
      return request("/storage/union/status");
    },
  },

  // ---------- Health ----------
  async health(): Promise<{
    status: "ok" | "degraded" | "down";
    service: string;
    version: string;
    checks: { database: boolean; rclone: boolean };
    uptime: number;
    latencyMs: number;
    timestamp: string;
  }> {
    return request("/health", { auth: false });
  },
};

export function isApiError(e: unknown): e is ApiError {
  return (
    typeof e === "object" &&
    e !== null &&
    "status" in e &&
    "code" in e &&
    typeof (e as ApiError).status === "number"
  );
}