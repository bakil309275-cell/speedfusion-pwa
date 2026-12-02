import React, { useState, useEffect, createContext, useContext } from "react";
import ReactDOM from "react-dom/client";

// ================= نظام التنبيهات =================
const ToastContext = createContext<(msg: string, type?: "success" | "error") => void>(() => {});
function ToastProvider({ children }: any) {
  const [toasts, setToasts] = useState<any[]>([]);
  const add = (msg: string, type = "success") => {
    const id = Date.now();
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3000);
  };
  return (
    <ToastContext.Provider value={add}>
      {children}
      <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", zIndex: 9999, display: "flex", flexDirection: "column", gap: 10 }}>
        {toasts.map(t => (
          <div key={t.id} style={{ padding: "10px 20px", borderRadius: 30, background: t.type === "error" ? "#e74c3c" : "#27ae60", color: "#fff", boxShadow: "0 4px 12px rgba(0,0,0,0.2)", fontWeight: "bold", animation: "slideUp 0.3s ease-out" }}>{t.msg}</div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ================= صفحة تفاصيل المشروع (مدير الملفات) =================
function ProjectDetail({ project, token, onBack }: any) {
  const [files, setFiles] = useState<any[]>([]);
  const [currentPath, setCurrentPath] = useState<string>(""); 
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const toast = useContext(ToastContext);

  // دعم زر الرجوع في الهاتف (Hardware Back)
  useEffect(() => {
    window.history.pushState({ type: 'project' }, '');
    const handlePopState = (e: PopStateEvent) => {
      if (currentPath) {
        const parts = currentPath.split('/').filter(Boolean);
        parts.pop();
        setCurrentPath(parts.join('/'));
        window.history.pushState({ type: 'project' }, '');
      } else {
        onBack();
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentPath, onBack]);

  const fetchFiles = async () => {
    try {
      const res = await fetch(`/api/projects/${project.id}/files`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { const d = await res.json(); setFiles(d.files); }
    } finally { setLoading(false); }
  };
  useEffect(() => { fetchFiles(); }, [project.id]);

  const currentItems = files.filter(f => {
    if (currentPath === "") return !f.path.includes("/");
    const prefix = currentPath.endsWith("/") ? currentPath : currentPath + "/";
    if (!f.path.startsWith(prefix)) return false;
    const rest = f.path.slice(prefix.length);
    return !rest.includes("/");
  }).sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));

  const openFolder = (path: string) => {
    window.history.pushState({ type: 'folder', path }, '');
    setCurrentPath(path);
  };

  const uploadFiles = async (fileList: FileList, isFolder: boolean) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    toast("جارٍ تجهيز الملفات...", "success");
    
    const filesData: any[] = [];
    let totalSize = 0;
    
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      totalSize += file.size;
      if (totalSize > 50 * 1024 * 1024) {
        toast("❌ حجم الملفات يتجاوز 50 ميجابايت", "error");
        setUploading(false);
        return;
      }
      const content = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
        reader.readAsDataURL(file);
      });
      let targetPath = isFolder ? ((file as any).webkitRelativePath || file.name) : file.name;
      if (currentPath) targetPath = `${currentPath}/${targetPath}`;
      filesData.push({ path: targetPath, content });
    }

    try {
      const res = await fetch(`/api/projects/${project.id}/upload-folder`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ files: filesData })
      });
      if (res.ok) { toast("✅ تم الرفع بنجاح"); fetchFiles(); }
      else toast("❌ فشل الرفع", "error");
    } catch { toast("❌ تعذر الاتصال", "error"); }
    setUploading(false);
  };

  const createFolder = async () => {
    const name = prompt("أدخل اسم المجلد الجديد:");
    if (!name) return;
    const fullPath = currentPath ? `${currentPath}/${name}` : name;
    const res = await fetch(`/api/projects/${project.id}/folder`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ path: fullPath })
    });
    if (res.ok) { toast("✅ تم إنشاء المجلد"); fetchFiles(); }
    else toast("❌ فشل الإنشاء", "error");
  };

  const deleteItem = async (path: string) => {
    if (!confirm(`هل أنت متأكد من حذف "${path}"؟`)) return;
    const res = await fetch(`/api/projects/${project.id}/files/${encodeURIComponent(path)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { toast("🗑️ تم الحذف"); fetchFiles(); }
    else toast("❌ فشل الحذف", "error");
  };

  const renameItem = async (oldPath: string) => {
    const newName = prompt("أدخل الاسم الجديد:", oldPath.split('/').pop());
    if (!newName) return;
    const parentPath = oldPath.includes('/') ? oldPath.substring(0, oldPath.lastIndexOf('/')) : "";
    const newPath = parentPath ? `${parentPath}/${newName}` : newName;
    const res = await fetch(`/api/projects/${project.id}/rename`, {
      method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ oldPath, newPath })
    });
    if (res.ok) { toast("✏️ تم التعديل"); fetchFiles(); }
    else toast("❌ فشل التعديل", "error");
  };

  const publish = async () => {
    const res = await fetch(`/api/projects/${project.id}/publish`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const d = await res.json();
    if (res.ok) { toast("🚀 الموقع مباشر الآن!"); project.status = "live"; } else toast("❌ " + d.message, "error");
  };

  const siteUrl = `${window.location.origin}/sites/${project.slug}/`;
  const pathParts = currentPath.split('/').filter(Boolean);

  return (
    <div style={{ maxWidth: 900 }}>
      <button onClick={() => window.history.back()} style={{ padding: "8px 16px", background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 8, cursor: "pointer", marginBottom: 20, color: "var(--ink)", fontWeight: "bold" }}>⬅️ رجوع للمشاريع</button>
      
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 15, marginBottom: 20 }}>
        <div>
          <h1 style={{ color: "var(--ink)", margin: "0 0 5px" }}>{project.name}</h1>
          <a href={siteUrl} target="_blank" rel="noopener" style={{ color: "var(--primary-soft)", fontSize: 14 }}>{siteUrl} ↗</a>
        </div>
        <button onClick={publish} style={{ padding: "8px 16px", background: "#27ae60", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: "bold" }}>🚀 نشر الموقع</button>
      </div>

      {/* شريط المسار */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 15, background: "var(--card)", padding: "10px 15px", borderRadius: 8, border: "1px solid var(--line)", flexWrap: "wrap", direction: "ltr" }}>
        {currentPath && (
          <button onClick={() => window.history.back()} style={{ background: "var(--primary)", color: "#fff", border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer", fontSize: 14, marginRight: 10 }}>⬅️ رجوع</button>
        )}
        <span onClick={() => { window.history.pushState({ type: 'root' }, ''); setCurrentPath(""); }} style={{ cursor: "pointer", color: "var(--primary-soft)", fontWeight: "bold" }}>Root</span>
        {pathParts.map((part, i) => {
          const p = pathParts.slice(0, i + 1).join('/');
          return (
            <React.Fragment key={p}>
              <span style={{ color: "var(--ink-3)" }}>/</span>
              <span onClick={() => { window.history.pushState({ type: 'folder' }, ''); setCurrentPath(p); }} style={{ cursor: "pointer", color: "var(--primary-soft)" }}>{part}</span>
            </React.Fragment>
          );
        })}
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap" }}>
        <label style={{ padding: "10px 20px", background: "var(--primary)", color: "#fff", borderRadius: 8, cursor: "pointer", fontWeight: "bold", opacity: uploading ? 0.5 : 1 }}>
          📁 رفع مجلد هنا
          <input type="file" webkitdirectory="true" directory="true" multiple onChange={(e) => e.target.files && uploadFiles(e.target.files, true)} disabled={uploading} style={{ display: "none" }} />
        </label>
        <label style={{ padding: "10px 20px", background: "var(--primary)", color: "#fff", borderRadius: 8, cursor: "pointer", fontWeight: "bold", opacity: uploading ? 0.5 : 1 }}>
          📄 رفع ملفات هنا
          <input type="file" multiple onChange={(e) => e.target.files && uploadFiles(e.target.files, false)} disabled={uploading} style={{ display: "none" }} />
        </label>
        <button onClick={createFolder} style={{ padding: "10px 20px", background: "#f39c12", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: "bold" }}>📂 مجلد جديد هنا</button>
      </div>

      <div style={{ background: "var(--card)", borderRadius: 12, padding: 20, boxShadow: "0 4px 15px rgba(0,0,0,0.05)" }}>
        <h3 style={{ marginTop: 0, color: "var(--ink)", borderBottom: "1px solid var(--line)", paddingBottom: 10, display: "flex", alignItems: "center" }}>
          {currentPath && <button onClick={() => window.history.back()} style={{ background: "transparent", border: "none", cursor: "pointer", fontSize: 18, marginLeft: 10 }} title="رجوع">⬅️</button>}
          محتويات: {currentPath || "المجلد الرئيسي"} ({currentItems.length})
        </h3>
        
        {loading ? <p>جارٍ التحميل...</p> : currentItems.length === 0 ? <p style={{ color: "var(--ink-3)" }}>المجلد فارغ.</p> : (
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {currentItems.map(f => (
              <div key={f.path} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "var(--bg)", borderRadius: 6, border: "1px solid var(--line)" }}>
                <div onClick={() => f.isDir && openFolder(f.path)} style={{ display: "flex", alignItems: "center", gap: 10, cursor: f.isDir ? "pointer" : "default", flex: 1 }}>
                  <span style={{ fontSize: 20 }}>{f.isDir ? "📁" : "📄"}</span>
                  <strong style={{ color: f.isDir ? "var(--primary-soft)" : "var(--ink)", fontSize: 14 }}>{f.name}</strong>
                </div>
                <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
                  {!f.isDir && <span style={{ fontSize: 12, color: "var(--ink-3)", marginRight: 10 }}>{(f.size / 1024).toFixed(1)} KB</span>}
                  <button onClick={() => renameItem(f.path)} style={{ background: "transparent", border: "none", cursor: "pointer", fontSize: 16 }} title="تعديل الاسم">✏️</button>
                  <button onClick={() => deleteItem(f.path)} style={{ background: "transparent", border: "none", cursor: "pointer", fontSize: 16 }} title="حذف">🗑️</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ... (SettingsView and Dashboard as before with modal) ...

function SettingsView({ user, token, onUpdate }: any) {
  const [name, setName] = useState(user.name);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const toast = useContext(ToastContext);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword && !currentPassword) return toast("❌ يجب إدخال كلمة المرور الحالية", "error");
    setLoading(true);
    const payload: any = {};
    if (name !== user.name) payload.name = name;
    if (newPassword) { payload.currentPassword = currentPassword; payload.newPassword = newPassword; }
    if (Object.keys(payload).length === 0) { setLoading(false); return toast("لا يوجد تغييرات"); }
    const res = await fetch("/api/auth/me", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
    const d = await res.json();
    if (res.ok) { toast("✅ تم الحفظ"); setCurrentPassword(""); setNewPassword(""); onUpdate(d.user); }
    else toast("❌ " + d.message, "error");
    setLoading(false);
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <h1 style={{ color: "var(--ink)" }}>⚙️ إعدادات الحساب</h1>
      <div style={{ background: "var(--card)", padding: 25, borderRadius: 16 }}>
        <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div><label style={{ fontWeight: "bold", color: "var(--ink)" }}>الاسم</label>
            <input type="text" value={name} onChange={e => setName(e.target.value)} style={{ width: "100%", padding: 12, borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", marginTop: 8 }} />
          </div>
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 20 }}>
            <label style={{ fontWeight: "bold", color: "var(--ink)" }}>كلمة المرور الحالية</label>
            <input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} style={{ width: "100%", padding: 12, borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", marginTop: 8, marginBottom: 15, direction: "ltr" }} />
            <label style={{ fontWeight: "bold", color: "var(--ink)" }}>كلمة المرور الجديدة</label>
            <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} style={{ width: "100%", padding: 12, borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", marginTop: 8, direction: "ltr" }} />
          </div>
          <button type="submit" disabled={loading} style={{ padding: 14, background: "var(--primary)", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold" }}>{loading ? "..." : "حفظ التغييرات"}</button>
        </form>
      </div>
    </div>
  );
}

function Dashboard({ user, token, onLogout, onUpdateUser }: any) {
  const [page, setPage] = useState("projects");
  const [projects, setProjects] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const toast = useContext(ToastContext);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const fetchP = async () => {
    const res = await fetch("/api/projects", { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { const d = await res.json(); setProjects(d.projects || []); }
  };
  useEffect(() => { fetchP(); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: newName, deployType: "static" }) });
    if (res.ok) { setNewName(""); setCreating(false); fetchP(); toast("✅ تم الإنشاء"); }
    else toast("❌ فشل", "error");
  };

  const NavBtn = ({ k, icon, label }: any) => (
    <div onClick={() => { setPage(k); setSelected(null); }} style={{ display: "flex", alignItems: "center", gap: 10, padding: isMobile ? "10px 0" : "12px 15px", background: page === k ? "rgba(255,255,255,0.15)" : "transparent", borderRadius: 10, cursor: "pointer", color: page === k ? "#fff" : "#aaa", flex: isMobile ? 1 : "none", flexDirection: isMobile ? "column" : "row", justifyContent: "center" }}>
      <span style={{ fontSize: 20 }}>{icon}</span>
      <span style={{ fontSize: isMobile ? 11 : 15, fontWeight: page === k ? "bold" : "normal" }}>{label}</span>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", minHeight: "100vh", background: "var(--bg)", fontFamily: "system-ui, sans-serif", direction: "rtl" }}>
      
      {/* نافذة تأكيد الخروج */}
      {showLogoutModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "var(--card)", padding: 30, borderRadius: 16, textAlign: "center", maxWidth: 350, width: "90%", boxShadow: "0 10px 30px rgba(0,0,0,0.3)" }}>
            <div style={{ fontSize: 40, marginBottom: 10 }}>🚪</div>
            <h3 style={{ margin: "0 0 10px", color: "var(--ink)" }}>هل تريد الخروج من العيسائي كلاود؟</h3>
            <p style={{ color: "var(--ink-3)", fontSize: 14, marginBottom: 20 }}>سيتم مسح الجلسة الحالية وستحتاج لتسجيل الدخول مرة أخرى.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={() => setShowLogoutModal(false)} style={{ flex: 1, padding: 12, background: "var(--bg)", border: "1px solid var(--line)", color: "var(--ink)", borderRadius: 8, fontWeight: "bold", cursor: "pointer" }}>لا</button>
              <button onClick={onLogout} style={{ flex: 1, padding: 12, background: "#e74c3c", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold", cursor: "pointer" }}>نعم، خروج</button>
            </div>
          </div>
        </div>
      )}

      {!isMobile && (
        <div style={{ width: 250, background: "#0d2d3d", color: "#fff", padding: 20, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 40 }}>
            <div style={{ width: 40, height: 40, background: "#c9a227", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: "bold", color: "#0d2d3d" }}>A</div>
            <h2 style={{ margin: 0, fontSize: 18 }}>العيسائي كلاود</h2>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <NavBtn k="projects" icon="📁" label="مشاريعي" />
            <NavBtn k="storage" icon="☁️" label="التخزين" />
            <NavBtn k="system" icon="⚙️" label="الإعدادات" />
          </div>
          <div style={{ borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 15 }}>
            <div style={{ fontSize: 13, marginBottom: 10, color: "#ccc" }}>👤 {user.name}</div>
            <button onClick={() => setShowLogoutModal(true)} style={{ width: "100%", padding: 8, background: "#e74c3c", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>خروج</button>
          </div>
        </div>
      )}
      <div style={{ flex: 1, padding: isMobile ? 15 : 30, paddingBottom: isMobile ? 80 : 30, overflow: "auto" }}>
        {isMobile && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, background: "var(--card)", padding: 15, borderRadius: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 32, height: 32, background: "#c9a227", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: "bold", color: "#0d2d3d" }}>A</div>
              <strong style={{ color: "var(--ink)" }}>العيسائي كلاود</strong>
            </div>
            <button onClick={() => setShowLogoutModal(true)} style={{ padding: "6px 12px", background: "#e74c3c", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>خروج</button>
          </div>
        )}
        {page === "system" ? <SettingsView user={user} token={token} onUpdate={onUpdateUser} /> : page === "storage" ? <div>ميزة التخزين قادمة قريباً.</div> : selected ? (
          <ProjectDetail project={selected} token={token} onBack={() => setSelected(null)} />
        ) : (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 25 }}>
              <h1 style={{ margin: 0, color: "var(--ink)" }}>لوحة التحكم</h1>
              <button onClick={() => setCreating(true)} style={{ padding: "10px 20px", background: "var(--primary)", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: "bold" }}>+ مشروع</button>
            </div>
            {creating && (
              <form onSubmit={create} style={{ background: "var(--card)", padding: 15, borderRadius: 12, marginBottom: 20, display: "flex", gap: 10 }}>
                <input value={newName} onChange={e => setNewName(e.target.value)} required placeholder="اسم المشروع" style={{ flex: 1, padding: 12, border: "1px solid var(--line)", borderRadius: 8, background: "var(--bg)", color: "var(--ink)" }} />
                <button type="submit" style={{ padding: "10px 20px", background: "#27ae60", color: "#fff", border: "none", borderRadius: 8 }}>إنشاء</button>
                <button type="button" onClick={() => setCreating(false)} style={{ padding: "10px 20px", background: "#ccc", border: "none", borderRadius: 8 }}>إلغاء</button>
              </form>
            )}
            {projects.length === 0 ? (
              <div style={{ textAlign: "center", padding: 50, background: "var(--card)", borderRadius: 12, color: "var(--ink-3)" }}>لا مشاريع بعد.</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 15 }}>
                {projects.map(p => (
                  <div key={p.id} onClick={() => setSelected(p)} style={{ background: "var(--card)", padding: 18, borderRadius: 12, cursor: "pointer", border: "1px solid var(--line)" }}>
                    <h3 style={{ margin: "0 0 8px", color: "var(--ink)" }}>{p.name}</h3>
                    <code style={{ background: "var(--bg)", padding: "2px 6px", borderRadius: 4, fontSize: 11, color: "var(--ink-2)" }}>{p.slug}</code>
                    <div style={{ marginTop: 12, display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--ink-3)" }}>
                      <span>{p.deployType}</span>
                      <span style={{ color: p.status === 'live' ? '#27ae60' : '#e67e22', fontWeight: "bold" }}>{p.status === 'live' ? 'مباشر' : 'مسودة'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {isMobile && (
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#0d2d3d", display: "flex", padding: "8px 15px", gap: 5, zIndex: 100 }}>
          <NavBtn k="projects" icon="📁" label="مشاريعي" />
          <NavBtn k="storage" icon="☁️" label="التخزين" />
          <NavBtn k="system" icon="⚙️" label="الإعدادات" />
        </div>
      )}
    </div>
  );
}

function App() {
  const [isReg, setIsReg] = useState(false);
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<any>(null); const [token, setToken] = useState<string | null>(null);
  const toast = useContext(ToastContext);

  useEffect(() => {
    const t = localStorage.getItem("token");
    if (t) { setToken(t); fetch("/api/auth/me", { headers: { Authorization: `Bearer ${t}` } }).then(r => r.ok ? r.json() : null).then(d => { if (d) setUser(d.user); else { localStorage.removeItem("token"); setToken(null); } }); }
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true);
    try {
      const url = isReg ? "/api/auth/register" : "/api/auth/login";
      const body = isReg ? { name, email, password } : { email, password };
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (res.ok) { localStorage.setItem("token", d.token); setToken(d.token); setUser(d.user); }
      else toast("❌ " + (d.message || "حدث خطأ"), "error");
    } catch { toast("❌ تعذر الاتصال", "error"); }
    setLoading(false);
  };

  if (user && token) return <Dashboard user={user} token={token} onUpdateUser={(u: any) => setUser(u)} onLogout={() => { localStorage.removeItem("token"); setUser(null); setToken(null); }} />;

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh", background: "linear-gradient(135deg, #0d2d3d, #061018)", fontFamily: "system-ui, sans-serif", direction: "rtl", padding: 20 }}>
      <div style={{ background: "#fff", padding: 35, borderRadius: 16, width: "100%", maxWidth: 400 }}>
        <div style={{ textAlign: "center", marginBottom: 25 }}>
          <div style={{ width: 60, height: 60, background: "#c9a227", color: "#0d2d3d", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, fontWeight: "bold", margin: "0 auto 15px" }}>A</div>
          <h2 style={{ color: "#0d2d3d", margin: 0 }}>العيسائي كلاود</h2>
        </div>
        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 15 }}>
          {isReg && <input type="text" placeholder="الاسم" value={name} onChange={e => setName(e.target.value)} required style={{ padding: 14, borderRadius: 8, border: "1px solid #ddd" }} />}
          <input type="email" placeholder="البريد الإلكتروني" value={email} onChange={e => setEmail(e.target.value)} required style={{ padding: 14, borderRadius: 8, border: "1px solid #ddd", direction: "ltr" }} />
          <input type="password" placeholder="كلمة المرور" value={password} onChange={e => setPassword(e.target.value)} required style={{ padding: 14, borderRadius: 8, border: "1px solid #ddd", direction: "ltr" }} />
          <button type="submit" disabled={loading} style={{ padding: 14, background: "#0d2d3d", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold" }}>{loading ? "..." : (isReg ? "إنشاء حساب" : "دخول")}</button>
        </form>
        <button onClick={() => setIsReg(!isReg)} style={{ marginTop: 15, width: "100%", background: "none", border: "none", color: "#0d2d3d", textDecoration: "underline", cursor: "pointer" }}>{isReg ? "لديك حساب؟" : "ليس لديك حساب؟"}</button>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root")!);
root.render(<React.StrictMode><ToastProvider><App /></ToastProvider></React.StrictMode>);

const style = document.createElement('style');
style.textContent = `
  @keyframes slideUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
  :root { --primary: #0d2d3d; --primary-soft: #0284c7; --bg: #f4f6f8; --card: #ffffff; --ink: #1a202c; --ink-2: #4a5568; --ink-3: #718096; --line: #e2e8f0; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0f172a; --card: #1e293b; --ink: #f1f5f9; --ink-2: #cbd5e1; --ink-3: #94a3b8; --line: #334155; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); transition: background 0.3s; }
  input:focus, textarea:focus { outline: 2px solid var(--primary-soft); }
`;
document.head.appendChild(style);
