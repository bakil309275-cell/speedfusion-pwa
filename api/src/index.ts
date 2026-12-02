import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setupAuth } from "./plugins/auth.js";

// ============================================
// مسار المجلد الحالي (للبحث عن مجلد routes)
// ============================================
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ============================================
// إنشاء الخادم
// ============================================
const app = Fastify({
  logger: {
    level: process.env.NODE_ENV === "production" ? "info" : "debug",
  },
  trustProxy: true,
  bodyLimit: 10 * 1024 * 1024,
});

// ============================================
// الإضافات الأساسية
// ============================================
await app.register(helmet, {
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
});

await app.register(cors, {
  origin: true,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
});

await app.register(rateLimit, {
  max: 200,
  timeWindow: "1 minute",
  errorResponseBuilder: () => ({
    error: "Too many requests",
    message: "الرجاء المحاولة بعد قليل",
  }),
});

// ============================================
// المصادقة
// ============================================
await setupAuth(app);

// ============================================
// التحميل التلقائي لكل المسارات
// أي ملف في src/routes/ يُصدّر دالة اسمها ينتهي بـ Routes
// سيُسجَّل تلقائياً مع prefix "/api"
// ============================================
async function loadRoutes(): Promise<void> {
  const routesDir = join(__dirname, "routes");
  if (!existsSync(routesDir)) {
    app.log.warn(`Routes directory not found: ${routesDir}`);
    return;
  }

  const entries = await readdir(routesDir);
  const files = entries
    .filter(
      (f) =>
        (f.endsWith(".js") || f.endsWith(".ts")) && !f.endsWith(".d.ts")
    )
    .sort();

  for (const file of files) {
    try {
      const mod = await import(pathToFileURL(join(routesDir, file)).href);
      let registered = false;
      for (const [name, val] of Object.entries(mod)) {
        if (name.endsWith("Routes") && typeof val === "function") {
          await app.register(val as never, { prefix: "/api" });
          app.log.info(`✅ Route loaded: ${file} (${name})`);
          registered = true;
          break;
        }
      }
      if (!registered) {
        app.log.warn(`⚠️  No "<name>Routes" export in ${file}`);
      }
    } catch (err) {
      app.log.error({ err, file }, `❌ Failed to load route ${file}`);
    }
  }
}

await loadRoutes();

// ============================================
// 404 افتراضي
// ============================================
app.setNotFoundHandler((req, reply) => {
  reply.code(404).send({
    error: "Not Found",
    path: req.url,
    method: req.method,
  });
});

// ============================================
// معالج أخطاء موحّد
// ============================================
app.setErrorHandler((err, req, reply) => {
  app.log.error(
    { err: err.message, stack: err.stack, url: req.url },
    "Request error"
  );
  const status =
    err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
  reply.code(status).send({
    error: status === 500 ? "Internal Server Error" : err.name || "Error",
    message:
      process.env.NODE_ENV === "production" && status === 500
        ? "حدث خطأ غير متوقع"
        : err.message,
  });
});

// ============================================
// الإقلاع
// ============================================
const PORT = Number(process.env.PORT) || 3000;

try {
  await app.listen({ port: PORT, host: "0.0.0.0" });
  app.log.info(`✅ AL-AISAI CLOUD API يعمل على المنفذ ${PORT}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

// ============================================
// إيقاف آمن
// ============================================
async function shutdown(signal: string): Promise<void> {
  app.log.info(`🛑 ${signal} – إيقاف تدريجي...`);
  try {
    await app.close();
    process.exit(0);
  } catch {
    process.exit(1);
  }
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  app.log.error({ reason }, "unhandledRejection");
});
process.on("uncaughtException", (err) => {
  app.log.error({ err }, "uncaughtException");
  process.exit(1);
});