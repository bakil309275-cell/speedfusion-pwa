import { useEffect, useState, type FormEvent } from "react";
import { api, isApiError } from "../api";
import { useStore } from "../store";

// ============================================
// AL-AISAI CLOUD – Settings Page
// ============================================
export default function Settings() {
  const user = useStore((s) => s.user);
  const showToast = useStore((s) => s.showToast);
  const logout = useStore((s) => s.logout);

  const [name, setName] = useState(user?.name ?? "");
  const [savingName, setSavingName] = useState(false);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const [health, setHealth] = useState<{
    status: string;
    checks: { database: boolean; rclone: boolean };
    latencyMs: number;
    timestamp: string;
  } | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  useEffect(() => {
    setName(user?.name ?? "");
  }, [user?.name]);

  async function refreshHealth() {
    setHealthLoading(true);
    try {
      const r = await api.health();
      setHealth({
        status: r.status,
        checks: r.checks,
        latencyMs: r.latencyMs,
        timestamp: r.timestamp,
      });
    } catch (err) {
      setHealth(null);
      showToast(
        isApiError(err) ? err.message : "تعذّر جلب حالة النظام",
        "bad"
      );
    } finally {
      setHealthLoading(false);
    }
  }

  useEffect(() => {
    void refreshHealth();
  }, []);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    if (name.trim() === user?.name) return;
    setSavingName(true);
    try {
      const r = await api.auth.updateMe({ name: name.trim() });
      useStore.setState({ user: r.user });
      showToast("حُفظ الاسم", "ok");
    } catch (err) {
      showToast(
        isApiError(err) ? err.message : "فشل الحفظ",
        "bad"
      );
    } finally {
      setSavingName(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPwError(null);

    if (!currentPw || !newPw || !confirmPw) {
      setPwError("أكمل جميع الحقول");
      return;
    }
    if (newPw.length < 8) {
      setPwError("كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل");
      return;
    }
    if (newPw !== confirmPw) {
      setPwError("كلمتا المرور غير متطابقتين");
      return;
    }

    setSavingPw(true);
    try {
      // تحديث مباشر — التغيير الحقيقي عبر API
      await api.auth.updateMe({ password: newPw });
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      showToast("حُدّثت كلمة المرور", "ok");
    } catch (err) {
      setPwError(
        isApiError(err) ? err.message : "فشل تحديث كلمة المرور"
      );
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 24, maxWidth: 720 }}>
      <div className="page-header">
        <div>
          <h1>الإعدادات</h1>
          <p>حسابك، أمانك، وحالة النظام.</p>
        </div>
      </div>

      {/* الملف الشخصي */}
      <section className="card">
        <h2 style={{ fontSize: "1.05rem", marginBottom: 14 }}>
          الملف الشخصي
        </h2>
        <form onSubmit={saveName} className="stack">
          <div>
            <label htmlFor="s-name">الاسم</label>
            <input
              id="s-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={savingName}
            />
          </div>
          <div>
            <label>البريد الإلكتروني</label>
            <input
              value={user?.email ?? ""}
              disabled
              dir="ltr"
              style={{ opacity: 0.6 }}
            />
            <small className="text-muted" style={{ fontSize: 12 }}>
              لا يمكن تعديل البريد بعد التسجيل.
            </small>
          </div>
          <div>
            <button
              type="submit"
              className="btn btn-pri"
              disabled={savingName || name.trim() === user?.name}
            >
              {savingName ? (
                <>
                  <div className="spinner" /> حفظ…
                </>
              ) : (
                "حفظ التغييرات"
              )}
            </button>
          </div>
        </form>
      </section>

      {/* الأمان */}
      <section className="card">
        <h2 style={{ fontSize: "1.05rem", marginBottom: 14 }}>
          كلمة المرور
        </h2>
        <form onSubmit={changePassword} className="stack">
          <div>
            <label htmlFor="s-cpw">كلمة المرور الحالية</label>
            <input
              id="s-cpw"
              type="password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              disabled={savingPw}
              autoComplete="current-password"
            />
          </div>
          <div>
            <label htmlFor="s-npw">كلمة المرور الجديدة</label>
            <input
              id="s-npw"
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              disabled={savingPw}
              autoComplete="new-password"
              minLength={8}
            />
          </div>
          <div>
            <label htmlFor="s-cfpw">تأكيد كلمة المرور</label>
            <input
              id="s-cfpw"
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              disabled={savingPw}
              autoComplete="new-password"
              minLength={8}
            />
          </div>
          {pwError && <div className="alert alert-bad">{pwError}</div>}
          <div>
            <button
              type="submit"
              className="btn btn-pri"
              disabled={savingPw}
            >
              {savingPw ? (
                <>
                  <div className="spinner" /> جارٍ…
                </>
              ) : (
                "تحديث كلمة المرور"
              )}
            </button>
          </div>
        </form>
      </section>

      {/* حالة النظام */}
      <section className="card">
        <div className="row-between mb-2">
          <h2 style={{ fontSize: "1.05rem", margin: 0 }}>حالة النظام</h2>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => void refreshHealth()}
            disabled={healthLoading}
          >
            {healthLoading ? <div className="spinner" /> : "⟳ تحديث"}
          </button>
        </div>

        {health ? (
          <div className="stack" style={{ gap: 8 }}>
            <HealthRow
              label="الحالة العامة"
              ok={health.status === "ok"}
              value={health.status}
            />
            <HealthRow
              label="قاعدة البيانات"
              ok={health.checks.database}
              value={health.checks.database ? "متصلة" : "غير متصلة"}
            />
            <HealthRow
              label="التخزين (rclone)"
              ok={health.checks.rclone}
              value={
                health.checks.rclone
                  ? "متاح"
                  : "غير متاح (قد يحتاج إعداداً إضافياً)"
              }
            />
            <div className="row-between text-small text-muted">
              <span>زمن الاستجابة</span>
              <span className="mono">{health.latencyMs}ms</span>
            </div>
            <div className="row-between text-small text-muted">
              <span>آخر فحص</span>
              <span>
                {new Date(health.timestamp).toLocaleString("ar-u-nu-latn")}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-muted text-small">
            {healthLoading ? "جارٍ الفحص…" : "تعذّر جلب الحالة."}
          </p>
        )}
      </section>

      {/* منطقة الخطر */}
      <section className="card" style={{ borderColor: "var(--bad)" }}>
        <h2
          style={{ fontSize: "1.05rem", marginBottom: 8, color: "var(--bad)" }}
        >
          تسجيل الخروج
        </h2>
        <p className="text-small text-muted">
          سيتم مسح البيانات المحلية والجلسة. ستحتاج لتسجيل الدخول مجدداً.
        </p>
        <button
          className="btn btn-danger"
          onClick={() => void logout()}
        >
          تسجيل الخروج الآن
        </button>
      </section>
    </div>
  );
}

function HealthRow({
  label,
  ok,
  value,
}: {
  label: string;
  ok: boolean;
  value: string;
}) {
  return (
    <div className="row-between" style={{ padding: "6px 0" }}>
      <span className="text-small text-muted">{label}</span>
      <span
        className="row"
        style={{ gap: 6, fontSize: 13.5, fontWeight: 500 }}
      >
        <span className={`status-dot ${ok ? "ok" : "bad"}`} />
        {value}
      </span>
    </div>
  );
}