import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../store";

// ============================================
// AL-AISAI CLOUD – Dashboard
// ============================================
export default function Dashboard() {
  const user = useStore((s) => s.user);
  const projects = useStore((s) => s.projects);
  const providers = useStore((s) => s.providers);
  const loadingProjects = useStore((s) => s.projectsLoading);
  const loadingProviders = useStore((s) => s.providersLoading);
  const pending = useStore((s) => s.pendingSyncCount);
  const online = useStore((s) => s.online);
  const loadProjects = useStore((s) => s.loadProjects);
  const loadProviders = useStore((s) => s.loadProviders);

  useEffect(() => {
    void loadProjects();
    void loadProviders();
  }, [loadProjects, loadProviders]);

  const stats = useMemo(() => {
    const total = projects.length;
    const live = projects.filter((p) => p.status === "live").length;
    const building = projects.filter(
      (p) => p.status === "building"
    ).length;
    const failed = projects.filter((p) => p.status === "failed").length;
    return { total, live, building, failed };
  }, [projects]);

  const recent = useMemo(
    () =>
      [...projects]
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() -
            new Date(a.updatedAt).getTime()
        )
        .slice(0, 5),
    [projects]
  );

  const greeting = getGreeting();
  const displayName = (user?.name || "").split(/\s+/)[0] || "بك";

  return (
    <div className="stack" style={{ gap: 24 }}>
      {/* ترحيب */}
      <div>
        <h1 style={{ marginBottom: 4 }}>
          {greeting}، {displayName} 👋
        </h1>
        <p className="text-muted" style={{ margin: 0 }}>
          هذه لوحة تحكم سحابتك الخاصة. من هنا تُدير مشاريعك، تخزينك، ونشرك.
        </p>
      </div>

      {/* إحصائيات */}
      <div className="grid grid-2" style={{ gap: 16 }}>
        <StatCard
          title="المشاريع"
          value={stats.total}
          hint={`${stats.live} مباشر · ${stats.building} قيد البناء`}
          accent="var(--primary-soft)"
          icon="🗂️"
          loading={loadingProjects}
        />
        <StatCard
          title="مزودو التخزين"
          value={providers.length}
          hint={`${providers.filter((p) => p.isActive).length} نشط`}
          accent="var(--gold)"
          icon="☁️"
          loading={loadingProviders}
        />
        <StatCard
          title="حالة الاتصال"
          value={online ? "متصل" : "محلي"}
          hint={online ? "تزامن تلقائي مفعّل" : "العمل من الكاش"}
          accent={online ? "var(--ok)" : "var(--warn)"}
          icon={online ? "🌐" : "📴"}
        />
        <StatCard
          title="عمليات معلّقة"
          value={pending}
          hint={pending > 0 ? "ستُزامن عند الاتصال" : "لا شيء معلّق"}
          accent={pending > 0 ? "var(--warn)" : "var(--muted)"}
          icon="⏳"
        />
      </div>

      {/* إجراءات سريعة */}
      <div>
        <h2 style={{ marginBottom: 12 }}>إجراءات سريعة</h2>
        <div className="grid grid-2" style={{ gap: 12 }}>
          <Link
            to="/projects"
            className="card"
            style={{ textDecoration: "none" }}
          >
            <div className="row-between">
              <div>
                <h3 style={{ marginBottom: 2 }}>مشروع جديد</h3>
                <p
                  className="text-small text-muted"
                  style={{ margin: 0 }}
                >
                  أنشئ موقعاً أو تطبيقاً جديداً
                </p>
              </div>
              <span style={{ fontSize: 28 }}>✨</span>
            </div>
          </Link>
          <Link
            to="/storage"
            className="card"
            style={{ textDecoration: "none" }}
          >
            <div className="row-between">
              <div>
                <h3 style={{ marginBottom: 2 }}>إضافة تخزين</h3>
                <p
                  className="text-small text-muted"
                  style={{ margin: 0 }}
                >
                  اربط B2 أو R2 أو WebDAV
                </p>
              </div>
              <span style={{ fontSize: 28 }}>🔗</span>
            </div>
          </Link>
        </div>
      </div>

      {/* أحدث المشاريع */}
      <div>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>أحدث المشاريع</h2>
          {projects.length > 0 && (
            <Link to="/projects" className="text-small">
              عرض الكل ←
            </Link>
          )}
        </div>

        {loadingProjects && projects.length === 0 ? (
          <div className="loading-block">
            <div className="spinner" />
          </div>
        ) : recent.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">🗂️</div>
            <h3>لا مشاريع بعد</h3>
            <p>أضف أول مشروع لك لتبدأ البناء والنشر.</p>
            <Link to="/projects" className="btn btn-pri mt-2">
              إنشاء مشروع
            </Link>
          </div>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {recent.map((p) => (
              <div
                key={p.id}
                className="card"
                style={{ padding: 14, borderRadius: 12 }}
              >
                <div className="row-between">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      className="row"
                      style={{ gap: 8, marginBottom: 2 }}
                    >
                      <strong
                        className="truncate"
                        style={{ fontSize: 15 }}
                      >
                        {p.name}
                      </strong>
                      <StatusBadge status={p.status} />
                    </div>
                    <code
                      className="mono text-muted"
                      style={{ fontSize: 12 }}
                      dir="ltr"
                    >
                      {p.slug}
                    </code>
                  </div>
                  <span
                    className="text-small text-muted"
                    style={{ whiteSpace: "nowrap" }}
                  >
                    {formatRel(p.updatedAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================
// مكوّنات مساعدة
// ============================================
function StatCard({
  title,
  value,
  hint,
  accent,
  icon,
  loading,
}: {
  title: string;
  value: string | number;
  hint: string;
  accent: string;
  icon: string;
  loading?: boolean;
}) {
  return (
    <div className="card" style={{ padding: 18 }}>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <span
          className="text-small"
          style={{ color: "var(--ink-3)", fontWeight: 500 }}
        >
          {title}
        </span>
        <span style={{ fontSize: 20 }}>{icon}</span>
      </div>
      <div
        style={{
          fontSize: 26,
          fontWeight: 700,
          color: accent,
          lineHeight: 1.1,
          marginBottom: 4,
        }}
      >
        {loading ? "…" : value}
      </div>
      <div className="text-small text-muted">{hint}</div>
    </div>
  );
}

function StatusBadge({
  status,
}: {
  status: "draft" | "building" | "live" | "failed";
}) {
  const map = {
    draft: { label: "مسودة", cls: "badge-muted" },
    building: { label: "قيد البناء", cls: "badge-warn" },
    live: { label: "مباشر", cls: "badge-ok" },
    failed: { label: "فشل", cls: "badge-bad" },
  } as const;
  const it = map[status];
  return <span className={`badge ${it.cls}`}>{it.label}</span>;
}

// ============================================
// أدوات
// ============================================
function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "صباح الخير";
  if (h < 17) return "مساء الخير";
  return "مساء الخير";
}

function formatRel(iso: string): string {
  const now = Date.now();
  const t = new Date(iso).getTime();
  const diff = Math.round((now - t) / 1000);
  if (diff < 60) return "الآن";
  if (diff < 3600) return `قبل ${Math.floor(diff / 60)} دقيقة`;
  if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} ساعة`;
  if (diff < 604800) return `قبل ${Math.floor(diff / 86400)} يوم`;
  return new Date(iso).toLocaleDateString("ar-u-nu-latn");
}