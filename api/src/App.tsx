import { useEffect, lazy, Suspense, type ComponentType } from "react";
import {
  Routes,
  Route,
  Navigate,
  NavLink,
  useLocation,
} from "react-router-dom";
import { useStore } from "./store";
import { AUTH_EXPIRED_EVENT } from "./api";
import { startSync } from "./sync";
import "./layout.css";

// ============================================
// تحميل الصفحات تلقائياً من مجلد pages/
// أي ملف جديد يُضاف تلقائياً دون تعديل App.tsx
// ============================================
const pageModules = import.meta.glob<{ default: ComponentType }>(
  "./pages/*.tsx"
);

function getPage(name: string): ComponentType {
  const key = `./pages/${name}.tsx`;
  const loader = pageModules[key];
  if (!loader) {
    return () => <Placeholder title={name} />;
  }
  return lazy(async () => {
    try {
      const mod = await loader();
      const Comp = mod.default;
      if (typeof Comp !== "function") {
        return { default: () => <Placeholder title={name} /> };
      }
      return { default: Comp };
    } catch {
      return { default: () => <Placeholder title={name} /> };
    }
  });
}

const LoginPage = getPage("Login");
const DashboardPage = getPage("Dashboard");
const ProjectsPage = getPage("Projects");
const StoragePage = getPage("Storage");
const SettingsPage = getPage("Settings");

// ============================================
// أيقونات SVG مضمنة
// ============================================
function Icon({ name }: { name: string }) {
  const paths: Record<string, JSX.Element> = {
    home: (
      <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
    ),
    grid: (
      <>
        <rect x="4" y="4" width="7" height="7" rx="1.5" />
        <rect x="13" y="4" width="7" height="7" rx="1.5" />
        <rect x="4" y="13" width="7" height="7" rx="1.5" />
        <rect x="13" y="13" width="7" height="7" rx="1.5" />
      </>
    ),
    cloud: (
      <path d="M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 17.5 18z" />
    ),
    gear: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
      </>
    ),
    logout: (
      <>
        <path d="M15 17l5-5-5-5M20 12H9" />
        <path d="M15 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9" />
      </>
    ),
    spinner: (
      <>
        <circle
          cx="12"
          cy="12"
          r="9"
          strokeDasharray="42"
          strokeDashoffset="20"
        />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {paths[name] ?? null}
    </svg>
  );
}

// ============================================
// شاشة القفل الافتراضية
// ============================================
function Placeholder({ title }: { title: string }) {
  return (
    <div className="empty">
      <div className="empty-icon">🚧</div>
      <h3>قريباً</h3>
      <p>صفحة «{title}» قيد الإنشاء وستُضاف قريباً.</p>
    </div>
  );
}

function FullscreenLoader({ label = "جارٍ التحميل…" }: { label?: string }) {
  return (
    <div
      style={{
        display: "grid",
        placeItems: "center",
        minHeight: "100vh",
        minHeight: "100dvh",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <div
          className="spinner"
          style={{ margin: "0 auto 16px", width: 34, height: 34, borderWidth: 3 }}
        />
        <div className="text-muted">{label}</div>
      </div>
    </div>
  );
}

// ============================================
// شريط التزامن
// ============================================
function SyncBadge() {
  const online = useStore((s) => s.online);
  const syncing = useStore((s) => s.syncing);
  const pending = useStore((s) => s.pendingSyncCount);

  if (!online) {
    return (
      <span className="sync-badge" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}>
        <span className="status-dot warn" /> وضع محلي
      </span>
    );
  }
  if (syncing) {
    return (
      <span className="sync-badge syncing">
        <div className="spinner" /> جارٍ المزامنة…
      </span>
    );
  }
  if (pending > 0) {
    return (
      <span className="sync-badge syncing">
        {pending} معلّق
      </span>
    );
  }
  return (
    <span className="sync-badge synced">
      <span className="status-dot ok" /> متزامن
    </span>
  );
}

// ============================================
// الشريط الجانبي + العلوي
// ============================================
const NAV_ITEMS = [
  { to: "/", label: "الرئيسية", icon: "home", end: true },
  { to: "/projects", label: "المشاريع", icon: "grid" },
  { to: "/storage", label: "التخزين", icon: "cloud" },
  { to: "/settings", label: "الإعدادات", icon: "gear" },
];

function Sidebar() {
  const user = useStore((s) => s.user);
  const logout = useStore((s) => s.logout);

  const initials = (user?.name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("")
    .toUpperCase();

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="sidebar-logo">A</div>
        <div className="sidebar-brand-text">
          <strong>العيسائي كلاود</strong>
          <small>AL-AISAI CLOUD</small>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="التنقل الرئيسي">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `nav-item${isActive ? " active" : ""}`
            }
          >
            <span className="nav-icon">
              <Icon name={item.icon} />
            </span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="user-mini">
          <div className="user-mini-avatar">{initials || "؟"}</div>
          <div className="user-mini-info">
            <strong>{user?.name || "مستخدم"}</strong>
            <small>{user?.email || ""}</small>
          </div>
        </div>
        <button
          className="btn btn-ghost btn-block btn-sm"
          onClick={() => void logout()}
          style={{ color: "rgba(255,255,255,0.7)" }}
        >
          <span className="nav-icon" style={{ width: 18, height: 18 }}>
            <Icon name="logout" />
          </span>
          تسجيل الخروج
        </button>
      </div>
    </aside>
  );
}

function Topbar() {
  const location = useLocation();
  const label =
    NAV_ITEMS.find(
      (n) =>
        n.to === location.pathname ||
        (n.to !== "/" && location.pathname.startsWith(n.to))
    )?.label ?? "العيسائي كلاود";

  return (
    <header className="topbar">
      <h2 className="topbar-title">{label}</h2>
      <div className="topbar-actions">
        <SyncBadge />
      </div>
    </header>
  );
}

function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="التنقل السفلي">
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            `nav-item${isActive ? " active" : ""}`
          }
        >
          <span className="nav-icon">
            <Icon name={item.icon} />
          </span>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

// ============================================
// حاوية التطبيق
// ============================================
function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-layout">
      <Sidebar />
      <div className="main-content">
        <Topbar />
        <div className="page-container">{children}</div>
        <BottomNav />
      </div>
    </div>
  );
}

// ============================================
// التنبيهات العائمة
// ============================================
function ToastHost() {
  const toasts = useStore((s) => s.toasts);
  if (toasts.length === 0) return null;
  return (
    <div className="toast-host">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast${t.type === "ok" ? " toast-ok" : t.type === "bad" ? " toast-bad" : ""}`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ============================================
// حارس المسارات
// ============================================
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuth = useStore((s) => s.isAuthenticated);
  const location = useLocation();
  if (!isAuth) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const isAuth = useStore((s) => s.isAuthenticated);
  if (isAuth) return <Navigate to="/" replace />;
  return <>{children}</>;
}

// ============================================
// التطبيق الرئيسي
// ============================================
export default function App() {
  const authReady = useStore((s) => s.authReady);
  const initAuth = useStore((s) => s.initAuth);
  const logout = useStore((s) => s.logout);
  const online = useStore((s) => s.online);
  const setOnline = useStore((s) => s.setOnline);

  // تهيئة الجلسة والمزامنة
  useEffect(() => {
    void initAuth();
    startSync();
  }, [initAuth]);

  // التقاط انتهاء الصلاحية
  useEffect(() => {
    const handler = () => {
      void logout();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handler);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handler);
  }, [logout]);

  // مراقبة الشبكة كطبقة إضافية (sync.ts يتولى الأمر، هذا احتياطي)
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [setOnline]);

  if (!authReady) {
    return <FullscreenLoader label="جارٍ التحقق من الجلسة…" />;
  }

  return (
    <>
      {!online && (
        <div className="offline-bar">
          أنت غير متصل — يعمل التطبيق بالبيانات المحلية
        </div>
      )}

      <Suspense fallback={<FullscreenLoader />}>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />

          <Route
            path="/*"
            element={
              <ProtectedRoute>
                <AppLayout>
                  <Suspense fallback={<FullscreenLoader />}>
                    <Routes>
                      <Route path="/" element={<DashboardPage />} />
                      <Route path="/projects" element={<ProjectsPage />} />
                      <Route path="/storage" element={<StoragePage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route
                        path="*"
                        element={<Placeholder title="صفحة غير موجودة" />}
                      />
                    </Routes>
                  </Suspense>
                </AppLayout>
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>

      <ToastHost />
    </>
  );
}