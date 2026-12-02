// ============================================
// AL-AISAI CLOUD – Global Store (Zustand)
// ============================================
// يدير: الجلسة، المشاريع، مزودي التخزين، التنبيهات، حالة المزامنة.
// استراتيجية العمل:
//   - القراءة: من الكاش (Dexie) أولاً، ثم من الخادم
//   - الكتابة: للخادم أولاً؛ عند فشل الشبكة تُدرج في طابور المزامنة
// ============================================

import { create } from "zustand";
import {
  api,
  isApiError,
  tokenStore,
  userStore,
  type Project,
  type StorageProvider,
  type User,
} from "./api";
import { projectCache, providerCache, syncQueue } from "./db";

// ============================================
// الأنواع
// ============================================
export type ToastType = "info" | "ok" | "bad";

export interface Toast {
  id: string;
  message: string;
  type: ToastType;
}

type CreateProjectInput = Parameters<typeof api.projects.create>[0];
type UpdateProjectInput = Parameters<typeof api.projects.update>[1];
type CreateProviderInput = Parameters<typeof api.storage.create>[0];

interface StoreState {
  // ----- Auth -----
  user: User | null;
  isAuthenticated: boolean;
  authReady: boolean;

  // ----- Projects -----
  projects: Project[];
  projectsLoading: boolean;

  // ----- Providers -----
  providers: StorageProvider[];
  providersLoading: boolean;

  // ----- Sync -----
  pendingSyncCount: number;
  syncing: boolean;
  lastSyncAt: number | null;
  online: boolean;

  // ----- Toasts -----
  toasts: Toast[];

  // ----- Actions -----
  initAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;

  loadProjects: () => Promise<void>;
  createProject: (input: CreateProjectInput) => Promise<Project>;
  updateProject: (id: string, input: UpdateProjectInput) => Promise<Project>;
  deleteProject: (id: string) => Promise<void>;

  loadProviders: () => Promise<void>;
  createProvider: (input: CreateProviderInput) => Promise<StorageProvider>;
  deleteProvider: (id: string) => Promise<void>;
  testProvider: (id: string) => Promise<{
    ok: boolean;
    message: string;
    details?: Record<string, unknown>;
  }>;

  showToast: (message: string, type?: ToastType) => void;
  dismissToast: (id: string) => void;

  setOnline: (v: boolean) => void;
  setPendingSync: (n: number) => void;
  setSyncing: (v: boolean) => void;
  setLastSyncAt: (t: number | null) => void;
}

// ============================================
// Store
// ============================================
export const useStore = create<StoreState>()((set, get) => ({
  // ---------- Initial ----------
  user: userStore.get(),
  isAuthenticated: !!tokenStore.get(),
  authReady: false,

  projects: [],
  projectsLoading: false,

  providers: [],
  providersLoading: false,

  pendingSyncCount: 0,
  syncing: false,
  lastSyncAt: null,
  online: typeof navigator !== "undefined" ? navigator.onLine : true,

  toasts: [],

  // ---------- Auth ----------
  async initAuth() {
    const token = tokenStore.get();
    if (!token) {
      set({ authReady: true, isAuthenticated: false, user: null });
      return;
    }

    try {
      const { user } = await api.auth.me();
      set({ user, isAuthenticated: true, authReady: true });
    } catch (err) {
      if (isApiError(err) && err.isNetworkError) {
        // لا اتصال: نستخدم بيانات المستخدم المخزنة
        const cached = userStore.get();
        if (cached) {
          set({ user: cached, isAuthenticated: true, authReady: true });
        } else {
          tokenStore.clear();
          set({ user: null, isAuthenticated: false, authReady: true });
        }
      } else {
        tokenStore.clear();
        set({ user: null, isAuthenticated: false, authReady: true });
      }
    }
  },

  async login(email, password) {
    const { user } = await api.auth.login({ email, password });
    set({ user, isAuthenticated: true });
  },

  async register(name, email, password) {
    const { user } = await api.auth.register({ name, email, password });
    set({ user, isAuthenticated: true });
  },

  async logout() {
    api.auth.logout();
    await Promise.all([
      projectCache.clear(),
      providerCache.clear(),
    ]);
    set({
      user: null,
      isAuthenticated: false,
      projects: [],
      providers: [],
      pendingSyncCount: 0,
    });
  },

  // ---------- Projects ----------
  async loadProjects() {
    set({ projectsLoading: true });
    // الكاش أولاً (سريع، يعمل بدون شبكة)
    try {
      const cached = await projectCache.all();
      if (cached.length > 0) set({ projects: cached });
    } catch {
      /* تجاهل أخطاء الكاش */
    }
    // ثم الخادم
    try {
      const r = await api.projects.list();
      set({ projects: r.projects, projectsLoading: false });
      await projectCache.replaceAll(r.projects);
    } catch (err) {
      set({ projectsLoading: false });
      if (!isApiError(err) || !err.isNetworkError) {
        get().showToast(
          isApiError(err) ? err.message : "فشل تحميل المشاريع",
          "bad"
        );
      }
    }
  },

  async createProject(input) {
    try {
      const r = await api.projects.create(input);
      set((s) => ({ projects: [r.project, ...s.projects] }));
      await projectCache.upsert(r.project);
      get().showToast("أُنشئ المشروع", "ok");
      return r.project;
    } catch (err) {
      if (isApiError(err) && err.isNetworkError) {
        await syncQueue.enqueue({
          kind: "project.create",
          entityId: null,
          payload: input as unknown as Record<string, unknown>,
        });
        get().showToast(
          "أنت غير متصل — سيُنشأ المشروع عند عودة الاتصال",
          "info"
        );
        // نرجع كائناً مؤقتاً دون إضافته للقائمة
        const now = new Date().toISOString();
        return {
          id: "pending-" + crypto.randomUUID(),
          ownerId: get().user?.id ?? "",
          name: input.name,
          slug: input.slug ?? "",
          description: input.description ?? null,
          status: "draft",
          deployType: input.deployType ?? "static",
          repoUrl: input.repoUrl ?? null,
          buildCommand: input.buildCommand ?? null,
          outputDir: input.outputDir ?? "dist",
          customDomain: input.customDomain ?? null,
          envVars: input.envVars ?? {},
          createdAt: now,
          updatedAt: now,
        };
      }
      get().showToast(
        isApiError(err) ? err.message : "فشل إنشاء المشروع",
        "bad"
      );
      throw err;
    }
  },

  async updateProject(id, input) {
    const prev = get().projects;
    // تحديث متفائل
    set({
      projects: prev.map((p) =>
        p.id === id
          ? ({ ...p, ...(input as Partial<Project>) } as Project)
          : p
      ),
    });
    try {
      const r = await api.projects.update(id, input);
      set({
        projects: get().projects.map((p) => (p.id === id ? r.project : p)),
      });
      await projectCache.upsert(r.project);
      return r.project;
    } catch (err) {
      if (isApiError(err) && err.isNetworkError) {
        await syncQueue.enqueue({
          kind: "project.update",
          entityId: id,
          payload: input as unknown as Record<string, unknown>,
        });
        const current = get().projects.find((p) => p.id === id);
        if (current) await projectCache.upsert(current);
        get().showToast("غير متصل — سيُحدَّث عند عودة الاتصال", "info");
        return current!;
      }
      // تراجع
      set({ projects: prev });
      get().showToast(
        isApiError(err) ? err.message : "فشل التحديث",
        "bad"
      );
      throw err;
    }
  },

  async deleteProject(id) {
    const prev = get().projects;
    set({ projects: prev.filter((p) => p.id !== id) });
    await projectCache.remove(id);
    try {
      await api.projects.remove(id);
      get().showToast("حُذف المشروع", "ok");
    } catch (err) {
      if (isApiError(err) && err.isNetworkError) {
        await syncQueue.enqueue({
          kind: "project.delete",
          entityId: id,
          payload: {},
        });
        get().showToast("غير متصل — سيُحذف عند عودة الاتصال", "info");
        return;
      }
      // تراجع
      set({ projects: prev });
      const restored = prev.find((p) => p.id === id);
      if (restored) await projectCache.upsert(restored);
      get().showToast(
        isApiError(err) ? err.message : "فشل الحذف",
        "bad"
      );
      throw err;
    }
  },

  // ---------- Providers ----------
  async loadProviders() {
    set({ providersLoading: true });
    try {
      const cached = await providerCache.all();
      if (cached.length > 0) set({ providers: cached });
    } catch {
      /* تجاهل */
    }
    try {
      const r = await api.storage.list();
      set({ providers: r.providers, providersLoading: false });
      await providerCache.replaceAll(r.providers);
    } catch (err) {
      set({ providersLoading: false });
      if (!isApiError(err) || !err.isNetworkError) {
        get().showToast(
          isApiError(err) ? err.message : "فشل تحميل مزودي التخزين",
          "bad"
        );
      }
    }
  },

  async createProvider(input) {
    try {
      const r = await api.storage.create(input);
      set((s) => ({ providers: [r.provider, ...s.providers] }));
      get().showToast("أُضيف مزود التخزين", "ok");
      return r.provider;
    } catch (err) {
      if (isApiError(err) && err.isNetworkError) {
        await syncQueue.enqueue({
          kind: "storage.create",
          entityId: null,
          payload: input as unknown as Record<string, unknown>,
        });
        get().showToast(
          "غير متصل — سيُضاف عند عودة الاتصال",
          "info"
        );
        throw err;
      }
      get().showToast(
        isApiError(err) ? err.message : "فشل إضافة المزود",
        "bad"
      );
      throw err;
    }
  },

  async deleteProvider(id) {
    const prev = get().providers;
    set({ providers: prev.filter((p) => p.id !== id) });
    try {
      await api.storage.remove(id);
      get().showToast("حُذف المزود", "ok");
    } catch (err) {
      if (isApiError(err) && err.isNetworkError) {
        await syncQueue.enqueue({
          kind: "storage.delete",
          entityId: id,
          payload: {},
        });
        get().showToast("غير متصل — سيُحذف عند عودة الاتصال", "info");
        return;
      }
      set({ providers: prev });
      get().showToast(
        isApiError(err) ? err.message : "فشل الحذف",
        "bad"
      );
      throw err;
    }
  },

  async testProvider(id) {
    try {
      const r = await api.storage.test(id);
      return r.result;
    } catch (err) {
      return {
        ok: false,
        message: isApiError(err) ? err.message : "فشل الاختبار",
      };
    }
  },

  // ---------- Toasts ----------
  showToast(message, type = "info") {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts, { id, message, type }] }));
    setTimeout(() => get().dismissToast(id), 3500);
  },

  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  // ---------- Sync setters ----------
  setOnline(v) {
    set({ online: v });
  },
  setPendingSync(n) {
    set({ pendingSyncCount: n });
  },
  setSyncing(v) {
    set({ syncing: v });
  },
  setLastSyncAt(t) {
    set({ lastSyncAt: t });
  },
}));