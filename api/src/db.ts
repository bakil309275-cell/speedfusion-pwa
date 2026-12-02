// ============================================
// AL-AISAI CLOUD – Local Database (Dexie)
// ============================================
// قاعدة بيانات محلية في IndexedDB لتخزين:
// - نسخ من بيانات الخادم (كاش للعمل دون اتصال)
// - طابور عمليات (sync queue) لتنفيذها عند الاتصال
// - بيانات اعتماد محلية للعمل دون إنترنت
//
// استراتيجية المزامنة:
//   - القراءة: نعرض الكاش المحلي فوراً ثم نحدّثه بالخادم
//   - الكتابة: تُنفَّذ على الخادم، وعند الفشل تُضاف للطابور
//   - عند عودة الاتصال: يُفرَّغ الطابور تلقائياً

import Dexie, { type Table } from "dexie";
import { api, tokenStore, type Project, type StorageProvider } from "./api";

// ============================================
// الأنواع
// ============================================
export interface CachedProject extends Project {
  _cachedAt: number;
}

export interface CachedProvider extends StorageProvider {
  _cachedAt: number;
}

export type SyncOperationKind =
  | "project.create"
  | "project.update"
  | "project.delete"
  | "storage.create"
  | "storage.update"
  | "storage.delete";

export interface SyncQueueItem {
  id?: number;
  kind: SyncOperationKind;
  entityId: string | null; // null للإنشاء (يُعطى id مؤقت محلي)
  payload: Record<string, unknown>;
  attempts: number;
  lastError: string | null;
  createdAt: number;
}

// ============================================
// قاعدة البيانات
// ============================================
class AlAisaiDB extends Dexie {
  projects!: Table<CachedProject, string>;
  providers!: Table<CachedProvider, string>;
  queue!: Table<SyncQueueItem, number>;

  constructor() {
    super("alaisai_cloud_db");
    this.version(1).stores({
      // id كـ primary، _cachedAt مفهرس للفرز
      projects: "id, slug, status, _cachedAt",
      providers: "id, type, isActive, _cachedAt",
      queue: "++id, kind, createdAt",
    });
  }
}

export const db = new AlAisaiDB();

// ============================================
// كاش المشاريع
// ============================================
export const projectCache = {
  async replaceAll(projects: Project[]): Promise<void> {
    const now = Date.now();
    await db.transaction("rw", db.projects, async () => {
      await db.projects.clear();
      await db.projects.bulkAdd(
        projects.map((p) => ({ ...p, _cachedAt: now }))
      );
    });
  },

  async upsert(project: Project): Promise<void> {
    await db.projects.put({ ...project, _cachedAt: Date.now() });
  },

  async remove(id: string): Promise<void> {
    await db.projects.delete(id);
  },

  async all(): Promise<CachedProject[]> {
    return db.projects.orderBy("_cachedAt").reverse().toArray();
  },

  async get(id: string): Promise<CachedProject | undefined> {
    return db.projects.get(id);
  },

  async clear(): Promise<void> {
    await db.projects.clear();
  },
};

// ============================================
// كاش مزودي التخزين
// ============================================
export const providerCache = {
  async replaceAll(providers: StorageProvider[]): Promise<void> {
    const now = Date.now();
    await db.transaction("rw", db.providers, async () => {
      await db.providers.clear();
      await db.providers.bulkAdd(
        providers.map((p) => ({ ...p, _cachedAt: now }))
      );
    });
  },

  async all(): Promise<CachedProvider[]> {
    return db.providers.orderBy("_cachedAt").reverse().toArray();
  },

  async clear(): Promise<void> {
    await db.providers.clear();
  },
};

// ============================================
// طابور المزامنة
// ============================================
export const syncQueue = {
  async enqueue(item: Omit<SyncQueueItem, "id" | "attempts" | "lastError" | "createdAt">): Promise<number> {
    return db.queue.add({
      ...item,
      attempts: 0,
      lastError: null,
      createdAt: Date.now(),
    });
  },

  async all(): Promise<SyncQueueItem[]> {
    return db.queue.orderBy("createdAt").toArray();
  },

  async count(): Promise<number> {
    return db.queue.count();
  },

  async remove(id: number): Promise<void> {
    await db.queue.delete(id);
  },

  async clear(): Promise<void> {
    await db.queue.clear();
  },

  /** يعالج كل عناصر الطابور بالترتيب. يعيد { processed, failed }. */
  async flush(): Promise<{ processed: number; failed: number }> {
    const items = await this.all();
    let processed = 0;
    let failed = 0;

    for (const item of items) {
      try {
        await applyOperation(item);
        await this.remove(item.id!);
        processed++;
      } catch (err) {
        failed++;
        const message = (err as Error).message || "فشل غير معروف";
        // تحديث العدّاد والخطأ
        await db.queue.update(item.id!, {
          attempts: item.attempts + 1,
          lastError: message,
        });
        // إذا فشل ثلاث مرات متتالية، نحذفه حتى لا يعطّل الباقي
        if (item.attempts + 1 >= 3) {
          await this.remove(item.id!);
        }
      }
    }

    return { processed, failed };
  },
};

// ============================================
// تنفيذ عملية واحدة من الطابور
// ============================================
async function applyOperation(item: SyncQueueItem): Promise<void> {
  const { kind, entityId, payload } = item;

  switch (kind) {
    case "project.create": {
      const r = await api.projects.create(payload as never);
      await projectCache.upsert(r.project);
      return;
    }
    case "project.update": {
      if (!entityId) throw new Error("entityId مفقود لعملية التحديث");
      const r = await api.projects.update(entityId, payload as never);
      await projectCache.upsert(r.project);
      return;
    }
    case "project.delete": {
      if (!entityId) throw new Error("entityId مفقود لعملية الحذف");
      await api.projects.remove(entityId);
      await projectCache.remove(entityId);
      return;
    }
    case "storage.create": {
      await api.storage.create(payload as never);
      const list = await api.storage.list();
      await providerCache.replaceAll(list.providers);
      return;
    }
    case "storage.update": {
      if (!entityId) throw new Error("entityId مفقود");
      await api.storage.update(entityId, payload as never);
      const list = await api.storage.list();
      await providerCache.replaceAll(list.providers);
      return;
    }
    case "storage.delete": {
      if (!entityId) throw new Error("entityId مفقود");
      await api.storage.remove(entityId);
      const list = await api.storage.list();
      await providerCache.replaceAll(list.providers);
      return;
    }
    default: {
      const _exhaustive: never = kind;
      throw new Error(`نوع عملية غير معروف: ${_exhaustive}`);
    }
  }
}

// ============================================
// حالة الاتصال والمسح الشامل
// ============================================
export function isOnline(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

/** مسح كل البيانات المحلية (عند تسجيل الخروج) */
export async function wipeLocal(): Promise<void> {
  await Promise.all([
    projectCache.clear(),
    providerCache.clear(),
    syncQueue.clear(),
  ]);
  tokenStore.clear();
}