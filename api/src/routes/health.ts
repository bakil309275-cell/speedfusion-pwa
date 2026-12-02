import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { rclone } from "../lib/rclone.js";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async (_req, reply) => {
    const start = Date.now();

    // فحص قاعدة البيانات
    let dbOk = false;
    try {
      await db.execute(sql`SELECT 1`);
      dbOk = true;
    } catch {
      /* تجاهل */
    }

    // فحص Rclone (لا يفشل الصحة العامة إذا فشل)
    const rcloneOk = await rclone.ping();

    const status = dbOk ? (rcloneOk ? "ok" : "degraded") : "down";
    const code = dbOk ? 200 : 503;

    return reply.code(code).send({
      status,
      service: "alaisai-cloud-api",
      version: "1.0.0",
      checks: {
        database: dbOk,
        rclone: rcloneOk,
      },
      uptime: Math.round(process.uptime()),
      latencyMs: Date.now() - start,
      timestamp: new Date().toISOString(),
    });
  });

  // فحص بسيط جداً للحاويات (بدون DB) للمراقبة الخارجية
  app.get("/ping", async (_req, reply) => {
    return reply.code(200).send({ pong: true, t: Date.now() });
  });
}