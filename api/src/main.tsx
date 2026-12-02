import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";

// ============================================
// AL-AISAI CLOUD – React Entry Point
// ============================================

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("#root element not found in index.html");
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

// طلب تفعيل الوضع الداكن للنظام إن وُجد (لمسة إضافية)
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    // vite-plugin-pwa يتولى التسجيل تلقائياً، هذا فقط للتأكد
  });
}