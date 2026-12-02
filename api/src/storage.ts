// ============================================
// AL-AISAI CLOUD – Storage Provider Routes
// ============================================
// GET    /api/storage                – قائمة مزودي التخزين (مقنّعة)
// POST   /api/storage                – إضافة مزود جديد
// GET    /api/storage/union/status   – حالة Union remote في rclone
// GET    /api/storage/:id            – تفاصيل مزود (مقنّع)
// PATCH  /api/storage/:id            – تعديل مزود
// DELETE /api/storage/:id            – حذف مزود
// POST   /api/storage/:id/test       – اختبار قابلية الوصول
//
// ملاحظة: بيانات الاعتماد تُشفَّر قبل الحفظ (AES-256-GCM).
// الاختبار الحالي يتحقق من صحة الشكل + قابلية الوصول للشبكة.
// اختبار المصادقة العميق (Sig V4) سيُضاف في تحديث لاحق.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { stat } from "node:fs/promises";
import { db, storageProviders } from "../db/index.js";
import { encryptJson, decryptJson } from "../lib/crypto.js";
import { rclone } from "../lib/rclone.js";

// ============================================
// الأنواع والمخططات
// ============================================
const STORAGE_TYPES = ["s3", "b2", "r2", "webdav", "local"] as const;
type StorageType = (typeof STORAGE_TYPES)[number];

const s3Schema = z.object({
  endpoint: z.string().url("endpoint يجب أن يكون رابطاً"),
  region: z.string().trim().min(1).default("us-east-1"),
  accessKeyId: z.string().trim().min(1),
  secretAccessKey: z.string().trim().min(1),
  bucket: z.string().trim().min(1),
  pathStyle: z.boolean().default(true),
});

const b2Schema = z.object({
  keyId: z.string().trim().min(1),
  applicationKey: z.string().trim().min(1),
  bucket: z.string().trim().min(1),
  region: z.string().trim().min(1).default("us-west-002"),
});

const r2Schema = z.object({
  accountId: z.string().trim().min(1),
  accessKeyId: z.string().trim().min(1),
  secretAccessKey: z.string().trim().min(1),
  bucket: z.string().trim().min(1),
});

const webdavSchema = z.object({
  url: z.string().url("url يجب أن يكون رابطاً"),
  username: z.string().trim().optional(),
  password: z.string().optional(),
});

const localSchema = z.object({
  path: z.string().trim().min(1),
});

function schemaForType(t: StorageType): z.ZodTypeAny {
  switch (t) {
    case "s3":
      return s3Schema;
    case "b2":
      return b2Schema;
    case "r2":
      return r2Schema;
    case "webdav":
      return webdavSchema;
    case "local":
      return localSchema;
  }
}

const createSchema = z.discriminatedUnion("type", [
  z.object({
    name: z.string().trim().min(1).max(100),
    type: z.literal("s3"),
    config: s3Schema,
  }),
  z.object({
    name: z.string().trim().min(1).max(100),
    type: z.literal("b2"),
    config: b2Schema,
  }),
  z.object({
    name: z.string().trim().min(1).max(100),
    type: z.literal("r2"),
    config: r2Schema,
  }),
  z.object({
    name: z.string().trim().min(1).max(100),
    type: z.literal("webdav"),
    config: webdavSchema,
  }),
  z.object({
    name: z.string().trim().min(1).max(100),
    type: z.literal("local"),
    config: localSchema,
  }),
]);

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    isActive: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "لا تغييرات لتطبيقها",
  });

const idParam = z.object({ id: z.string().uuid("معرّف غير صالح") });

// ============================================
// دوال مساعدة
// ============================================
const SECRET_KEYS = [
  "secretAccessKey",
  "applicationKey",
  "password",
] as const;
const PARTIAL_MASK_KEYS = ["accessKeyId", "keyId"] as const;

function maskConfig(
  config: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...config };
  for (const k of SECRET_KEYS) {
    if (k in out) out[k] = "***";
  }
  for (const k of PARTIAL_MASK_KEYS) {
    const v = out[k];
    if (typeof v === "string" && v.length > 8) {
      out[k] = `${v.slice(0, 4)}***${v.slice(-4)}`;
    }
  }
  return out;
}

function decryptStoredConfig(
  stored: Record<string, unknown>
): Record<string, unknown> {
  const enc = stored.encrypted;
  if (typeof enc !== "string") {
    throw new Error("config المخزّن غير صالح");
  }
  return decryptJson<Record<string, unknown>>(enc);
}

async function fetchOwnedProvider(
  id: string,
  ownerId: string
): Promise<typeof storageProviders.$inferSelect | null> {
  const [row] = await db
    .select()
    .from(storageProviders)
    .where(
      and(eq(storageProviders.id, id), eq(storageProviders.ownerId, ownerId))
    )
    .limit(1);
  return row ?? null;
}

// ============================================
// اختبار الاتصال
// ============================================
interface TestResult {
  ok: boolean;
  message: string;
  details?: Record<string, unknown>;
}

async function probeHttp(url: string): Promise<TestResult> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      signal: AbortSignal.timeout(8_000),
      redirect: "manual",
    });
    return {
      ok: true,
      message: `النقطة متاحة (HTTP ${res.status})`,
      details: { status: res.status, statusText: res.statusText },
    };
  } catch (err) {
    return {
      ok: false,
      message: `تعذّر الوصول إلى النقطة: ${(err as Error).message}`,
    };
  }
}

async function probeWebdav(url: string): Promise<TestResult> {
  try {
    const res = await fetch(url, {
      method: "PROPFIND",
      headers: { Depth: "0" },
      signal: AbortSignal.timeout(8_000),
    });
    const ok = res.ok || res.status === 207;
    return {
      ok,
      message: ok
        ? `WebDAV يستجيب (HTTP ${res.status})`
        : `WebDAV ردّ بشكل غير متوقع (HTTP ${res.status})`,
      details: { status: res.status },
    };
  } catch (err) {
    return {
      ok: false,
      message: `تعذّر الوصول إلى WebDAV: ${(err as Error).message}`,
    };
  }
}

async function probeLocal(path: string): Promise<TestResult> {
  try {
    const s = await stat(path);
    return s.isDirectory()
      ? { ok: true, message: "المسار موجود وهو مجلد", details: { path } }
      : { ok: false, message: "المسار موجود لكنه ليس مجلداً" };
  } catch (err) {
    return {
      ok: false,
      message: `تعذّر الوصول إلى المسار: ${(err as Error).message}`,
    };
  }
}

async function testProvider(
  type: StorageType,
  config: Record<string, unknown>
): Promise<TestResult> {
  switch (type) {
    case "s3":
      return probeHttp(String(config.endpoint));
    case "b2":
      return probeHttp(
        `https://s3.${String(config.region)}.backblazeb2.com`
      );
    case "r2":
      return probeHttp(
        `https://${String(config.accountId)}.r2.cloudflarestorage.com`
      );
    case "webdav":
      return probeWebdav(String(config.url));
    case "local":
      return probeLocal(String(config.path));
  }
}

// ============================================
// المسارات
// ============================================
export async function storageRoutes(app: FastifyInstance): Promise<void> {
  // ---------- حالة Union في rclone ----------
  app.get(
    "/storage/union/status",
    { preHandler: [app.authenticate] },
    async (_req, reply) => {
      const [remotes, about] = await Promise.all([
        rclone.listRemotes().catch(() => []),
        rclone.about("union-remote").catch(() => null),
      ]);
      return reply.send({
        union: {
          name: "union-remote",
          about,
          remotes,
        },
      });
    }
  );

  // ---------- قائمة مزودي ----------
  app.get(
    "/storage",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const rows = await db
        .select()
        .from(storageProviders)
        .where(eq(storageProviders.ownerId, req.user.sub))
        .orderBy(desc(storageProviders.createdAt));

      const providers = rows.map((r) => {
        let config: Record<string, unknown> = {};
        try {
          config = maskConfig(decryptStoredConfig(r.config));
        } catch {
          config = { error: "تعذّر فك التشفير" };
        }
        return {
          id: r.id,
          name: r.name,
          type: r.type,
          isActive: r.isActive,
          createdAt: r.createdAt,
          config,
        };
      });

      return reply.send({ providers, total: providers.length });
    }
  );

  // ---------- إضافة مزود ----------
  app.post(
    "/storage",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const parsed = createSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message || "بيانات غير صالحة",
          issues: parsed.error.issues,
        });
      }
      const data = parsed.data;

      const [created] = await db
        .insert(storageProviders)
        .values({
          ownerId: req.user.sub,
          name: data.name,
          type: data.type,
          config: { encrypted: encryptJson(data.config) },
          isActive: true,
        })
        .returning();

      return reply.code(201).send({
        provider: {
          id: created.id,
          name: created.name,
          type: created.type,
          isActive: created.isActive,
          createdAt: created.createdAt,
          config: maskConfig(data.config),
        },
      });
    }
  );

  // ---------- تفاصيل مزود ----------
  app.get(
    "/storage/:id",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }
      const row = await fetchOwnedProvider(params.data.id, req.user.sub);
      if (!row) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المزود غير موجود" });
      }

      let config: Record<string, unknown> = {};
      try {
        config = maskConfig(decryptStoredConfig(row.config));
      } catch {
        config = { error: "تعذّر فك التشفير" };
      }

      return reply.send({
        provider: {
          id: row.id,
          name: row.name,
          type: row.type,
          isActive: row.isActive,
          createdAt: row.createdAt,
          config,
        },
      });
    }
  );

  // ---------- تعديل مزود ----------
  app.patch(
    "/storage/:id",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }
      const parsed = updateSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message || "بيانات غير صالحة",
        });
      }

      const existing = await fetchOwnedProvider(
        params.data.id,
        req.user.sub
      );
      if (!existing) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المزود غير موجود" });
      }

      const data = parsed.data;
      const patch: Record<string, unknown> = {};

      if (data.name !== undefined) patch.name = data.name;
      if (data.isActive !== undefined) patch.isActive = data.isActive;

      if (data.config !== undefined) {
        const type = existing.type as StorageType;
        if (!STORAGE_TYPES.includes(type)) {
          return reply.code(400).send({
            error: "ValidationError",
            message: "نوع المزود المخزّن غير معروف",
          });
        }
        const schema = schemaForType(type);
        const cfgParsed = schema.safeParse(data.config);
        if (!cfgParsed.success) {
          return reply.code(400).send({
            error: "ValidationError",
            message:
              cfgParsed.error.issues[0]?.message || "config غير صالح",
            issues: cfgParsed.error.issues,
          });
        }
        patch.config = { encrypted: encryptJson(cfgParsed.data) };
      }

      const [updated] = await db
        .update(storageProviders)
        .set(patch)
        .where(eq(storageProviders.id, existing.id))
        .returning();

      let config: Record<string, unknown> = {};
      try {
        config = maskConfig(decryptStoredConfig(updated.config));
      } catch {
        config = { error: "تعذّر فك التشفير" };
      }

      return reply.send({
        provider: {
          id: updated.id,
          name: updated.name,
          type: updated.type,
          isActive: updated.isActive,
          createdAt: updated.createdAt,
          config,
        },
      });
    }
  );

  // ---------- حذف مزود ----------
  app.delete(
    "/storage/:id",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }
      const existing = await fetchOwnedProvider(
        params.data.id,
        req.user.sub
      );
      if (!existing) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المزود غير موجود" });
      }
      await db
        .delete(storageProviders)
        .where(eq(storageProviders.id, existing.id));
      return reply.code(204).send();
    }
  );

  // ---------- اختبار الاتصال ----------
  app.post(
    "/storage/:id/test",
    {
      preHandler: [app.authenticate],
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }
      const existing = await fetchOwnedProvider(
        params.data.id,
        req.user.sub
      );
      if (!existing) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المزود غير موجود" });
      }

      let config: Record<string, unknown>;
      try {
        config = decryptStoredConfig(existing.config);
      } catch (err) {
        return reply.code(500).send({
          error: "DecryptionError",
          message: `تعذّر فك تشفير بيانات المزود: ${(err as Error).message}`,
        });
      }

      const type = existing.type as StorageType;
      if (!STORAGE_TYPES.includes(type)) {
        return reply.code(400).send({
          error: "ValidationError",
          message: "نوع المزود غير معروف",
        });
      }

      const result = await testProvider(type, config);
      return reply.code(result.ok ? 200 : 502).send({
        providerId: existing.id,
        name: existing.name,
        type: existing.type,
        result,
      });
    }
  );
}