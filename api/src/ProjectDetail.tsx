import { useCallback, useEffect, useState } from "react";
import { api, isApiError, type Deployment, type Project } from "../api";
import { useStore } from "../store";

// ============================================
// AL-AISAI CLOUD – Project Detail Modal
// ============================================
interface Props {
  project: Project;
  onClose: () => void;
}

export default function ProjectDetail({ project, onClose }: Props) {
  const showToast = useStore((s) => s.showToast);
  const deleteProject = useStore((s) => s.deleteProject);

  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [loadingDeps, setLoadingDeps] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const activeDeployment = deployments.find(
    (d) => d.status === "queued" || d.status === "building"
  );

  const fetchDeployments = useCallback(async () => {
    try {
      const r = await api.projects.deployments(project.id, 20);
      setDeployments(r.deployments);
    } catch (err) {
      if (!isApiError(err) || !err.isNetworkError) {
        // لا نزعج المستخدم بأخطاء الشبكة البسيطة
        console.warn("فشل جلب سجل النشرات", err);
      }
    }
  }, [project.id]);

  useEffect(() => {
    setLoadingDeps(true);
    void fetchDeployments().finally(() => setLoadingDeps(false));
  }, [fetchDeployments]);

  // استعلام دوري أثناء وجود نشر نشط
  useEffect(() => {
    if (!activeDeployment) return;
    const id = window.setInterval(() => {
      void fetchDeployments();
    }, 3000);
    return () => window.clearInterval(id);
  }, [activeDeployment, fetchDeployments]);

  async function deploy() {
    if (deploying || activeDeployment) return;
    setDeploying(true);
    try {
      await api.projects.deploy(project.id);
      showToast("بدأ النشر", "ok");
      await fetchDeployments();
    } catch (err) {
      showToast(
        isApiError(err) ? err.message : "فشل بدء النشر",
        "bad"
      );
    } finally {
      setDeploying(false);
    }
  }

  async function remove() {
    try {
      await deleteProject(project.id);
      onClose();
    } catch {
      /* الرسالة تُعرض عبر المتجر */
    }
  }

  const liveUrl = `https://${project.slug}.cloud.alaisai.pro`;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        style={{ maxWidth: 640, maxHeight: "90vh", overflowY: "auto" }}
      >
        <div className="row-between mb-2">
          <div>
            <h2 style={{ margin: 0, fontSize: "1.2rem" }}>
              {project.name}
            </h2>
            <code
              className="mono text-muted"
              style={{ fontSize: 12 }}
              dir="ltr"
            >
              {project.slug}
            </code>
          </div>
          <button
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>

        {/* المعلومات */}
        <div className="card" style={{ padding: 16, marginBottom: 16 }}>
          <Row label="الحالة" value={<StatusBadge status={project.status} />} />
          <Row label="نوع النشر" value={<code className="mono">{project.deployType}</code>} />
          <Row
            label="الرابط"
            value={
              <a
                href={liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                dir="ltr"
                style={{ fontSize: 13 }}
              >
                {liveUrl} ↗
              </a>
            }
          />
          {project.repoUrl && (
            <Row
              label="المستودع"
              value={
                <a
                  href={project.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  style={{ fontSize: 13 }}
                >
                  {project.repoUrl.replace(/^https?:\/\//, "")} ↗
                </a>
              }
            />
          )}
          {project.description && (
            <Row label="الوصف" value={project.description} />
          )}
          <Row
            label="أُنشئ"
            value={new Date(project.createdAt).toLocaleString("ar-u-nu-latn")}
          />
          <Row
            label="آخر تحديث"
            value={new Date(project.updatedAt).toLocaleString("ar-u-nu-latn")}
          />
        </div>

        {/* زر النشر */}
        <div className="row mb-2" style={{ gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn btn-pri grow"
            onClick={() => void deploy()}
            disabled={deploying || !!activeDeployment}
          >
            {deploying ? (
              <>
                <div className="spinner" /> جارٍ الإرسال…
              </>
            ) : activeDeployment ? (
              <>
                <div className="spinner" /> نشر جارٍ…
              </>
            ) : (
              "🚀 نشر الآن"
            )}
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => void fetchDeployments()}
            disabled={loadingDeps}
            title="تحديث السجل"
          >
            ⟳
          </button>
        </div>

        {/* سجل النشرات */}
        <div>
          <h3 style={{ fontSize: "1rem", marginBottom: 10 }}>
            سجل النشرات
          </h3>
          {loadingDeps && deployments.length === 0 ? (
            <div className="loading-block">
              <div className="spinner" />
            </div>
          ) : deployments.length === 0 ? (
            <p className="text-muted text-small">
              لا نشرات بعد. اضغط "نشر الآن" لبدء أول عملية.
            </p>
          ) : (
            <div className="stack" style={{ gap: 6 }}>
              {deployments.map((d) => (
                <DeploymentRow key={d.id} deployment={d} />
              ))}
            </div>
          )}
        </div>

        {/* حذف */}
        <div className="hr" />
        {confirmDelete ? (
          <div className="alert alert-bad">
            <p style={{ margin: "0 0 8px" }}>
              سيُحذف المشروع وكل سجل نشراته نهائياً. متأكد؟
            </p>
            <div className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmDelete(false)}
              >
                إلغاء
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => void remove()}
              >
                نعم، احذف
              </button>
            </div>
          </div>
        ) : (
          <button
            className="btn btn-danger btn-sm"
            onClick={() => setConfirmDelete(true)}
            disabled={!!activeDeployment}
            title={
              activeDeployment
                ? "لا يمكن الحذف أثناء وجود نشر"
                : "حذف المشروع"
            }
          >
            🗑️ حذف المشروع
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================
// مكونات مساعدة
// ============================================
function Row({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div
      className="row-between"
      style={{
        padding: "8px 0",
        borderBottom: "1px solid var(--line)",
        gap: 12,
      }}
    >
      <span className="text-small text-muted" style={{ flexShrink: 0 }}>
        {label}
      </span>
      <span style={{ textAlign: "end", minWidth: 0 }}>{value}</span>
    </div>
  );
}

function DeploymentRow({ deployment }: { deployment: Deployment }) {
  const map = {
    queued: { label: "في الانتظار", cls: "badge-muted" },
    building: { label: "قيد البناء", cls: "badge-warn" },
    success: { label: "نجح", cls: "badge-ok" },
    failed: { label: "فشل", cls: "badge-bad" },
  } as const;
  const it = map[deployment.status];
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="card"
      style={{ padding: 10, borderRadius: 10, fontSize: 13 }}
    >
      <div className="row-between">
        <div className="row" style={{ gap: 8 }}>
          <span className={`badge ${it.cls}`}>{it.label}</span>
          <span className="text-muted text-small">
            {new Date(deployment.startedAt).toLocaleString("ar-u-nu-latn")}
          </span>
        </div>
        {deployment.log && (
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setExpanded((v) => !v)}
            style={{ padding: "2px 8px", minHeight: 28 }}
          >
            {expanded ? "إخفاء السجل" : "عرض السجل"}
          </button>
        )}
      </div>
      {expanded && deployment.log && (
        <pre
          className="mono"
          style={{
            marginTop: 8,
            padding: 10,
            background: "var(--bg)",
            borderRadius: 8,
            fontSize: 12,
            overflow: "auto",
            maxHeight: 220,
            whiteSpace: "pre-wrap",
            direction: "ltr",
            textAlign: "start",
          }}
        >
          {deployment.log}
        </pre>
      )}
    </div>
  );
}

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