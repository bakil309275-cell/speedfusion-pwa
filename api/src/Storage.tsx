import { useEffect, useState, type FormEvent } from "react";
import { api, type StorageProvider } from "../api";
import { useStore } from "../store";

// ============================================
// AL-AISAI CLOUD – Storage Page
// ============================================
export default function Storage() {
  const providers = useStore((s) => s.providers);
  const loading = useStore((s) => s.providersLoading);
  const loadProviders = useStore((s) => s.loadProviders);
  const deleteProvider = useStore((s) => s.deleteProvider);
  const testProvider = useStore((s) => s.testProvider);
  const showToast = useStore((s) => s.showToast);

  const [addOpen, setAddOpen] = useState(false);
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [union, setUnion] = useState<{
    total: number;
    used: number;
    free: number;
  } | null>(null);

  useEffect(() => {
    void loadProviders();
    void api.storage
      .unionStatus()
      .then((r) => setUnion(r.union.about))
      .catch(() => setUnion(null));
  }, [loadProviders]);

  async function onTest(id: string) {
    setTesting((s) => ({ ...s, [id]: true }));
    const res = await testProvider(id);
    setTesting((s) => ({ ...s, [id]: false }));
    showToast(res.message, res.ok ? "ok" : "bad");
  }

  async function onDelete(p: StorageProvider) {
    if (
      !window.confirm(
        `حذف مزود «${p.name}»؟ لا يؤثر على البيانات المخزنة مسبقاً.`
      )
    )
      return;
    try {
      await deleteProvider(p.id);
    } catch {
      /* الرسالة تُعرض عبر المتجر */
    }
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header">
        <div>
          <h1>مزودو التخزين</h1>
          <p>
            اربط عدة مصادر (B2، R2، S3، WebDAV، محلي) في سحابة موحّدة.
          </p>
        </div>
        <button className="btn btn-pri" onClick={() => setAddOpen(true)}>
          + مزود جديد
        </button>
      </div>

      {/* حالة Union */}
      <div className="card" style={{ padding: 18 }}>
        <div className="row-between mb-2">
          <strong>الحالة الموحّدة (Union)</strong>
          <span className="text-small text-muted">rclone</span>
        </div>
        {union ? (
          <>
            <UsageBar used={union.used} total={union.total} />
            <div
              className="row"
              style={{ marginTop: 10, gap: 20, flexWrap: "wrap" }}
            >
              <Stat label="المستخدم" value={formatBytes(union.used)} />
              <Stat label="المتاح" value={formatBytes(union.free)} />
              <Stat label="الإجمالي" value={formatBytes(union.total)} />
            </div>
          </>
        ) : (
          <p className="text-muted text-small" style={{ margin: 0 }}>
            تعذّر جلب حالة Union. تحقّق من إعداد rclone.
          </p>
        )}
      </div>

      {/* القائمة */}
      {loading && providers.length === 0 ? (
        <div className="loading-block">
          <div className="spinner" />
        </div>
      ) : providers.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">☁️</div>
          <h3>لا مزودين بعد</h3>
          <p>أضف أول مزود تخزين لتوسيع سحابتك.</p>
          <button
            className="btn btn-pri mt-2"
            onClick={() => setAddOpen(true)}
          >
            إضافة مزود
          </button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          {providers.map((p) => (
            <div
              key={p.id}
              className="card"
              style={{ padding: 14, borderRadius: 12 }}
            >
              <div className="row-between" style={{ gap: 12 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="row" style={{ gap: 8, marginBottom: 4 }}>
                    <strong className="truncate">{p.name}</strong>
                    <span className="badge badge-info">{p.type}</span>
                    {!p.isActive && (
                      <span className="badge badge-muted">معطّل</span>
                    )}
                  </div>
                  <div
                    className="text-small text-muted"
                    style={{ display: "flex", gap: 12, flexWrap: "wrap" }}
                  >
                    <span>
                      أُضيف:{" "}
                      {new Date(p.createdAt).toLocaleDateString("ar-u-nu-latn")}
                    </span>
                    <span className="mono" dir="ltr" style={{ fontSize: 11.5 }}>
                      {summarizeConfig(p.config)}
                    </span>
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => void onTest(p.id)}
                    disabled={testing[p.id]}
                    title="اختبار الاتصال"
                  >
                    {testing[p.id] ? (
                      <div className="spinner" />
                    ) : (
                      "اختبار"
                    )}
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => void onDelete(p)}
                    style={{ color: "var(--bad)" }}
                    title="حذف"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {addOpen && <AddProviderModal onClose={() => setAddOpen(false)} />}
    </div>
  );
}

// ============================================
// مودال الإضافة
// ============================================
type ProviderType = StorageProvider["type"];

function AddProviderModal({ onClose }: { onClose: () => void }) {
  const createProvider = useStore((s) => s.createProvider);
  const [name, setName] = useState("");
  const [type, setType] = useState<ProviderType>("b2");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // حقول كل نوع
  const [endpoint, setEndpoint] = useState("");
  const [region, setRegion] = useState("");
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [bucket, setBucket] = useState("");
  const [keyId, setKeyId] = useState("");
  const [applicationKey, setApplicationKey] = useState("");
  const [accountId, setAccountId] = useState("");
  const [webdavUrl, setWebdavUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [localPath, setLocalPath] = useState("");

  function buildConfig(): Record<string, unknown> | null {
    switch (type) {
      case "b2":
        if (!keyId || !applicationKey || !bucket) return null;
        return {
          keyId,
          applicationKey,
          bucket,
          region: region || "us-west-002",
        };
      case "r2":
        if (!accountId || !accessKeyId || !secretAccessKey || !bucket)
          return null;
        return { accountId, accessKeyId, secretAccessKey, bucket };
      case "s3":
        if (!endpoint || !accessKeyId || !secretAccessKey || !bucket)
          return null;
        return {
          endpoint,
          region: region || "us-east-1",
          accessKeyId,
          secretAccessKey,
          bucket,
          pathStyle: true,
        };
      case "webdav":
        if (!webdavUrl) return null;
        return {
          url: webdavUrl,
          username: username || undefined,
          password: password || undefined,
        };
      case "local":
        if (!localPath) return null;
        return { path: localPath };
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("أدخل اسم المزود");
      return;
    }

    const config = buildConfig();
    if (!config) {
      setError("أكمل جميع الحقول المطلوبة");
      return;
    }

    setBusy(true);
    try {
      await createProvider({ name: name.trim(), type, config });
      onClose();
    } catch (err) {
      setError((err as Error).message || "فشل إضافة المزود");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal">
        <div className="row-between mb-2">
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>مزود تخزين جديد</h2>
          <button
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>

        <form onSubmit={onSubmit} className="stack" noValidate>
          <div>
            <label htmlFor="s-name">الاسم *</label>
            <input
              id="s-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="B2 الاحتياطي"
              disabled={busy}
              required
            />
          </div>

          <div>
            <label htmlFor="s-type">النوع *</label>
            <select
              id="s-type"
              value={type}
              onChange={(e) => setType(e.target.value as ProviderType)}
              disabled={busy}
            >
              <option value="b2">Backblaze B2</option>
              <option value="r2">Cloudflare R2</option>
              <option value="s3">S3 متوافق</option>
              <option value="webdav">WebDAV</option>
              <option value="local">مسار محلي</option>
            </select>
          </div>

          {type === "b2" && (
            <>
              <Field label="Key ID *" value={keyId} onChange={setKeyId} disabled={busy} dir="ltr" />
              <Field label="Application Key *" value={applicationKey} onChange={setApplicationKey} disabled={busy} dir="ltr" type="password" />
              <Field label="Bucket *" value={bucket} onChange={setBucket} disabled={busy} dir="ltr" />
              <Field label="Region" value={region} onChange={setRegion} disabled={busy} dir="ltr" placeholder="us-west-002" />
            </>
          )}

          {type === "r2" && (
            <>
              <Field label="Account ID *" value={accountId} onChange={setAccountId} disabled={busy} dir="ltr" />
              <Field label="Access Key ID *" value={accessKeyId} onChange={setAccessKeyId} disabled={busy} dir="ltr" />
              <Field label="Secret Access Key *" value={secretAccessKey} onChange={setSecretAccessKey} disabled={busy} dir="ltr" type="password" />
              <Field label="Bucket *" value={bucket} onChange={setBucket} disabled={busy} dir="ltr" />
            </>
          )}

          {type === "s3" && (
            <>
              <Field label="Endpoint *" value={endpoint} onChange={setEndpoint} disabled={busy} dir="ltr" placeholder="https://..." />
              <Field label="Region" value={region} onChange={setRegion} disabled={busy} dir="ltr" placeholder="us-east-1" />
              <Field label="Access Key ID *" value={accessKeyId} onChange={setAccessKeyId} disabled={busy} dir="ltr" />
              <Field label="Secret Access Key *" value={secretAccessKey} onChange={setSecretAccessKey} disabled={busy} dir="ltr" type="password" />
              <Field label="Bucket *" value={bucket} onChange={setBucket} disabled={busy} dir="ltr" />
            </>
          )}

          {type === "webdav" && (
            <>
              <Field label="URL *" value={webdavUrl} onChange={setWebdavUrl} disabled={busy} dir="ltr" placeholder="https://..." />
              <Field label="Username" value={username} onChange={setUsername} disabled={busy} dir="ltr" />
              <Field label="Password" value={password} onChange={setPassword} disabled={busy} dir="ltr" type="password" />
            </>
          )}

          {type === "local" && (
            <Field label="Path *" value={localPath} onChange={setLocalPath} disabled={busy} dir="ltr" placeholder="/data/local" />
          )}

          {error && <div className="alert alert-bad">{error}</div>}

          <div className="row" style={{ justifyContent: "flex-end", marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              disabled={busy}
            >
              إلغاء
            </button>
            <button type="submit" className="btn btn-pri" disabled={busy}>
              {busy ? (
                <>
                  <div className="spinner" /> جارٍ…
                </>
              ) : (
                "إضافة"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================
// مكونات صغيرة
// ============================================
function Field({
  label,
  value,
  onChange,
  disabled,
  dir,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  dir?: "ltr" | "rtl";
  type?: string;
  placeholder?: string;
}) {
  return (
    <div>
      <label>{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        dir={dir}
        type={type}
        placeholder={placeholder}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "grid", gap: 2 }}>
      <span className="text-small text-muted">{label}</span>
      <strong style={{ fontSize: 15 }}>{value}</strong>
    </div>
  );
}

function UsageBar({ used, total }: { used: number; total: number }) {
  const pct =
    total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  const color =
    pct >= 90 ? "var(--bad)" : pct >= 70 ? "var(--warn)" : "var(--ok)";
  return (
    <div>
      <div
        style={{
          height: 8,
          background: "var(--line)",
          borderRadius: 999,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: "100%",
            background: color,
            transition: "width 0.4s var(--ease)",
          }}
        />
      </div>
      <div
        className="text-small text-muted"
        style={{ marginTop: 4, textAlign: "end" }}
      >
        {pct}% مستخدم
      </div>
    </div>
  );
}

// ============================================
// أدوات
// ============================================
function formatBytes(n: number): string {
  if (!n || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(n) / Math.log(1024))
  );
  return `${(n / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function summarizeConfig(config: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(config)) {
    if (v === "***" || v === undefined) continue;
    if (typeof v === "string") {
      parts.push(`${k}=${v.length > 20 ? v.slice(0, 8) + "…" : v}`);
    } else if (typeof v === "boolean" || typeof v === "number") {
      parts.push(`${k}=${v}`);
    }
  }
  return parts.slice(0, 3).join(" · ");
}