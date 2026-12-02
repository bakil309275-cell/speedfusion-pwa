import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useStore } from "../store";
import type { Project } from "../api";
import ProjectDetail from "./ProjectDetail";

// ============================================
// AL-AISAI CLOUD – Projects Page
// ============================================
export default function Projects() {
  const projects = useStore((s) => s.projects);
  const loading = useStore((s) => s.projectsLoading);
  const loadProjects = useStore((s) => s.loadProjects);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | Project["status"]
  >("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Project | null>(null);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header">
        <div>
          <h1>المشاريع</h1>
          <p>أنشئ مشاريعك، أدر نشرها، وتابع سجلاتها.</p>
        </div>
        <button
          className="btn btn-pri"
          onClick={() => setCreateOpen(true)}
        >
          + مشروع جديد
        </button>
      </div>

      {/* أدوات البحث والفلترة */}
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <input
          type="search"
          placeholder="ابحث بالاسم أو الرابط…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 200 }}
        />
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as typeof statusFilter)
          }
          style={{ minWidth: 160 }}
        >
          <option value="all">كل الحالات</option>
          <option value="draft">مسودة</option>
          <option value="building">قيد البناء</option>
          <option value="live">مباشر</option>
          <option value="failed">فشل</option>
        </select>
      </div>

      {/* القائمة */}
      {loading && projects.length === 0 ? (
        <div className="loading-block">
          <div className="spinner" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">🗂️</div>
          <h3>
            {projects.length === 0 ? "لا مشاريع بعد" : "لا نتائج مطابقة"}
          </h3>
          <p>
            {projects.length === 0
              ? "أضف أول مشروع لك لتبدأ البناء والنشر."
              : "جرّب تعديل البحث أو الفلتر."}
          </p>
          {projects.length === 0 && (
            <button
              className="btn btn-pri mt-2"
              onClick={() => setCreateOpen(true)}
            >
              إنشاء مشروع
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cards">
          {filtered.map((p) => (
            <button
              key={p.id}
              className="card"
              onClick={() => setSelected(p)}
              style={{
                textAlign: "start",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div className="row-between">
                <strong className="truncate" style={{ fontSize: 16 }}>
                  {p.name}
                </strong>
                <StatusBadge status={p.status} />
              </div>
              {p.description && (
                <p
                  className="text-small text-muted truncate"
                  style={{ margin: 0 }}
                >
                  {p.description}
                </p>
              )}
              <code
                className="mono text-muted"
                style={{ fontSize: 12 }}
                dir="ltr"
              >
                {p.slug}
              </code>
              <div className="row-between" style={{ marginTop: "auto" }}>
                <span className="text-small text-muted">
                  {p.deployType}
                </span>
                <span className="text-small text-muted">
                  {formatRel(p.updatedAt)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {createOpen && (
        <CreateProjectModal onClose={() => setCreateOpen(false)} />
      )}

      {selected && (
        <ProjectDetail
          project={
            projects.find((p) => p.id === selected.id) ?? selected
          }
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

// ============================================
// مودال الإنشاء
// ============================================
function CreateProjectModal({ onClose }: { onClose: () => void }) {
  const createProject = useStore((s) => s.createProject);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [deployType, setDeployType] =
    useState<Project["deployType"]>("static");
  const [repoUrl, setRepoUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("الاسم قصير جداً");
      return;
    }
    if (slug && !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) {
      setError(
        "الرابط: حروف لاتينية صغيرة وأرقام وشرطات فقط، ويبدأ/ينتهي بحرف أو رقم"
      );
      return;
    }

    setBusy(true);
    try {
      await createProject({
        name: name.trim(),
        slug: slug.trim() || undefined,
        description: description.trim() || undefined,
        deployType,
        repoUrl: repoUrl.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message || "فشل إنشاء المشروع");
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
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>مشروع جديد</h2>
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
            <label htmlFor="p-name">اسم المشروع *</label>
            <input
              id="p-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="متجر العيسائي"
              disabled={busy}
              required
            />
          </div>

          <div>
            <label htmlFor="p-slug">الرابط الفرعي (اختياري)</label>
            <input
              id="p-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="يُولَّد تلقائياً من الاسم"
              dir="ltr"
              disabled={busy}
            />
            <small className="text-muted" style={{ fontSize: 12 }}>
              سيظهر على:{" "}
              <code className="mono">
                {slug || "<تلقائي>"}.cloud.alaisai.pro
              </code>
            </small>
          </div>

          <div>
            <label htmlFor="p-desc">الوصف (اختياري)</label>
            <textarea
              id="p-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              disabled={busy}
            />
          </div>

          <div>
            <label htmlFor="p-type">نوع النشر</label>
            <select
              id="p-type"
              value={deployType}
              onChange={(e) =>
                setDeployType(e.target.value as Project["deployType"])
              }
              disabled={busy}
            >
              <option value="static">موقع ثابت (HTML/CSS/JS)</option>
              <option value="node">تطبيق Node.js</option>
              <option value="compose">Docker Compose</option>
            </select>
          </div>

          {deployType !== "static" && (
            <div>
              <label htmlFor="p-repo">رابط المستودع (اختياري)</label>
              <input
                id="p-repo"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/user/repo"
                dir="ltr"
                disabled={busy}
              />
            </div>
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
                "إنشاء"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================
// شارات وأدوات (مشتركة)
// ============================================
function StatusBadge({ status }: { status: Project["status"] }) {
  const map = {
    draft: { label: "مسودة", cls: "badge-muted" },
    building: { label: "قيد البناء", cls: "badge-warn" },
    live: { label: "مباشر", cls: "badge-ok" },
    failed: { label: "فشل", cls: "badge-bad" },
  } as const;
  const it = map[status];
  return <span className={`badge ${it.cls}`}>{it.label}</span>;
}

function formatRel(iso: string): string {
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return "الآن";
  if (diff < 3600) return `قبل ${Math.floor(diff / 60)} د`;
  if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} س`;
  if (diff < 604800) return `قبل ${Math.floor(diff / 86400)} يوم`;
  return new Date(iso).toLocaleDateString("ar-u-nu-latn");
}