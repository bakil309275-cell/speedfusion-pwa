import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

// ============================================
// اتصال قاعدة البيانات (PostgreSQL)
// ============================================
const connectionString =
  process.env.DATABASE_URL ||
  "postgres://alaisai:change_me_now@localhost:5432/alaisai_cloud";

const client = postgres(connectionString, {
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10,
  prepare: false,
});

// نسخة Drizzle مهيّأة بالمخطط الكامل
export const db = drizzle(client, { schema });

// تصدير عميل SQL الخام للاستعلامات المباشرة
export { client as sqlClient };

// إعادة تصدير كل شيء من المخطط لسهولة الاستيراد
export * from "./schema.js";