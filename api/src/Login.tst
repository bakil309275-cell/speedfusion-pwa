import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../store";
import { isApiError } from "../api";

// ============================================
// AL-AISAI CLOUD – Login / Register
// ============================================
type Mode = "login" | "register";

export default function Login() {
  const navigate = useNavigate();
  const login = useStore((s) => s.login);
  const register = useStore((s) => s.register);
  const showToast = useStore((s) => s.showToast);

  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    // تحقق بسيط محلي
    if (mode === "register" && name.trim().length < 2) {
      setError("أدخل اسماً صحيحاً (حرفان على الأقل)");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("أدخل بريداً إلكترونياً صحيحاً");
      return;
    }
    if (password.length < 8) {
      setError("كلمة المرور يجب أن تكون 8 أحرف على الأقل");
      return;
    }

    setBusy(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
        showToast("أهلاً بك", "ok");
      } else {
        await register(name.trim(), email.trim(), password);
        showToast("أُنشئ الحساب بنجاح", "ok");
      }
      navigate("/", { replace: true });
    } catch (err) {
      const msg = isApiError(err)
        ? err.message
        : "تعذّر إتمام العملية، حاول مجدداً";
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: Mode) {
    if (busy) return;
    setMode(next);
    setError(null);
    if (next === "login") setName("");
  }

  return (
    <div className="screen-full">
      <div
        className="card-glass"
        style={{ width: "100%", maxWidth: 420, padding: 32 }}
      >
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div
            className="sidebar-logo"
            style={{ margin: "0 auto 14px", width: 56, height: 56, fontSize: 24 }}
          >
            A
          </div>
          <h1 style={{ fontSize: "1.35rem", marginBottom: 4 }}>
            العيسائي كلاود
          </h1>
          <p className="text-muted text-small">AL-AISAI CLOUD Platform</p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 4,
            padding: 4,
            background: "var(--line)",
            borderRadius: 12,
            marginBottom: 20,
          }}
        >
          <button
            type="button"
            onClick={() => switchMode("login")}
            className={`btn btn-sm${mode === "login" ? " btn-pri" : " btn-ghost"}`}
            style={{ justifyContent: "center" }}
            disabled={busy}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            onClick={() => switchMode("register")}
            className={`btn btn-sm${mode === "register" ? " btn-pri" : " btn-ghost"}`}
            style={{ justifyContent: "center" }}
            disabled={busy}
          >
            حساب جديد
          </button>
        </div>

        <form onSubmit={onSubmit} className="stack" noValidate>
          {mode === "register" && (
            <div>
              <label htmlFor="name">الاسم</label>
              <input
                id="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="اسمك الكامل"
                disabled={busy}
                required
              />
            </div>
          )}

          <div>
            <label htmlFor="email">البريد الإلكتروني</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              disabled={busy}
              required
            />
          </div>

          <div>
            <label htmlFor="password">كلمة المرور</label>
            <input
              id="password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === "register" ? "8 أحرف على الأقل" : "••••••••"
              }
              disabled={busy}
              required
              minLength={8}
            />
          </div>

          {error && <div className="alert alert-bad">{error}</div>}

          <button
            type="submit"
            className="btn btn-pri btn-block"
            disabled={busy}
            style={{ marginTop: 8 }}
          >
            {busy ? (
              <>
                <div className="spinner" />
                جارٍ…
              </>
            ) : mode === "login" ? (
              "تسجيل الدخول"
            ) : (
              "إنشاء الحساب"
            )}
          </button>
        </form>

        <p
          className="text-center text-small text-muted"
          style={{ marginTop: 20 }}
        >
          بالمتابعة أنت توافق على شروط الاستخدام وسياسة الخصوصية.
        </p>
      </div>
    </div>
  );
}