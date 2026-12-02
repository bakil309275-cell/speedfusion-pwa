// ============================================
// AL-AISAI CLOUD – Sync Engine
// ============================================
// يستمع لتغيّر حالة الشبكة، ويفرّغ طابور المزامنة
// عند عودة الاتصال، مع تحديث حالة المتجر تلقائياً.
// - يعمل مرة واحدة فقط حتى لو استُدعي عدة مرات.
// - يفرّغ الطابور أيضاً كل 60 ثانية كإجراء احتياطي.

import { syncQueue } from "./db";
import { useStore } from "./store";

let started = false;
let intervalId: number | null = null;

async function updatePending(): Promise<void> {
  try {
    const count = await syncQueue.count();
    useStore.getState().setPendingSync(count);
  } catch {
    /* تجاهل */
  }
}

async function flushNow(): Promise<void> {
  const store = useStore.getState();
  if (!store.isAuthenticated) return;
  if (store.syncing) return;

  const pending = await syncQueue.count();
  if (pending === 0) return;

  store.setSyncing(true);
  try {
    const { processed, failed } = await syncQueue.flush();
    if (processed > 0) {
      useStore.getState().showToast(
        `تمت مزامنة ${processed} عملية`,
        "ok"
      );
    }
    if (failed > 0) {
      useStore
        .getState()
        .showToast(`تعذّرت ${failed} عملية، سيُعاد المحاولة`, "bad");
    }
    useStore.getState().setLastSyncAt(Date.now());
    // إعادة تحميل البيانات بعد المزامنة
    if (processed > 0) {
      await Promise.all([
        useStore.getState().loadProjects(),
        useStore.getState().loadProviders(),
      ]);
    }
  } finally {
    useStore.getState().setSyncing(false);
    await updatePending();
  }
}

export function startSync(): void {
  if (started) return;
  started = true;

  const store = useStore.getState();

  // الحالة الأولية
  store.setOnline(navigator.onLine);
  void updatePending();

  // الاستماع لتغيّر الشبكة
  const onOnline = () => {
    useStore.getState().setOnline(true);
    useStore.getState().showToast("عاد الاتصال — جارٍ المزامنة", "info");
    void flushNow();
  };
  const onOffline = () => {
    useStore.getState().setOnline(false);
    useStore.getState().showToast("انقطع الاتصال — العمل بوضع محلي", "info");
  };
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);

  // مزامنة عند إخفاء الصفحة (مغادرة التطبيق)
  const onVisibility = () => {
    if (document.visibilityState === "hidden" && navigator.onLine) {
      void flushNow();
    }
  };
  document.addEventListener("visibilitychange", onVisibility);

  // مزامنة دورية (احتياطي)
  intervalId = window.setInterval(() => {
    if (navigator.onLine) void flushNow();
  }, 60_000);

  // مزامنة أولية إن كان هناك اتصال
  if (navigator.onLine) {
    setTimeout(() => void flushNow(), 1500);
  }

  // تحديث العدّاد بشكل دوري بسيط
  window.setInterval(() => void updatePending(), 15_000);
}

export function stopSync(): void {
  if (!started) return;
  started = false;
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

export { flushNow };