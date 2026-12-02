// ============================================
// AL-AISAI CLOUD – Project Routes
// ============================================
// GET    /api/projects                       – قائمة مشاريعي
// POST   /api/projects                       – إنشاء مشروع
// GET    /api/projects/:id                   – تفاصيل مشروع
// PATCH  /api/projects/:id                   – تعديل مشروع
// DELETE /api/projects/:id                   – حذف مشروع
// POST   /api/projects/:id/deploy            – بدء عملية نشر
// GET    /api/projects/:id/deployments       – سجل النشرات
//
// كل المسارات محمية. المستخدم يرى مشاريعه فقط.
// ============================================

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, projects, deployments } from "../db/index.js";
import { generateUniqueSlug, isValidSlug } from "../lib/slug.js";

// ============================================
// Schemas
// ============================================
const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine(isValidSlug, {
    message:
      "الرابط يجب أن يبدأ وينتهي بحرف أو رقم، ويحتوي فقط على حروف لاتينية صغيرة وأرقام وشرطات",
  });

const createSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "الاسم قصير جداً")
    .max(255, "الاسم طويل جداً"),
  slug: slugSchema.optional(),
  description: z.string().trim().max(2000).optional(),
  deployType: z.enum(["static", "node", "compose"]).optional(),
  repoUrl: z.string().trim().url("رابط المستودع غير صالح").optional(),
  buildCommand: z.string().trim().max(500).optional(),
  outputDir: z.string().trim().max(255).optional(),
  customDomain: z.string().trim().max(255).optional(),
  envVars: z.record(z.string(), z.string()).optional(),
});

const updateSchema = createSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  { message: "لا تغييرات لتطبيقها" }
);

const idParam = z.object({ id: z.string().uuid("معرّف غير صالح") });

// ============================================
// دوال مساعدة
// ============================================
async function slugExists(slug: string): Promise<boolean> {
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.slug, slug))
    .limit(1);
  return rows.length > 0;
}

async function fetchOwnedProject(
  projectId: string,
  ownerId: string
): Promise<typeof projects.$inferSelect | null> {
  const [row] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.ownerId, ownerId)))
    .limit(1);
  return row ?? null;
}

// ============================================
// المسارات
// ============================================
export async function projectsRoutes(app: FastifyInstance): Promise<void> {
  // ---------- قائمة مشاريعي ----------
  app.get(
    "/projects",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const query = z
        .object({
          status: z.enum(["draft", "building", "live", "failed"]).optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .safeParse(req.query);
      if (!query.success) {
        return reply.code(400).send({
          error: "ValidationError",
          message: "معاملات استعلام غير صالحة",
        });
      }

      const conds = [eq(projects.ownerId, req.user.sub)];
      if (query.data.status) conds.push(eq(projects.status, query.data.status));

      const rows = await db
        .select()
        .from(projects)
        .where(and(...conds))
        .orderBy(desc(projects.createdAt))
        .limit(query.data.limit);

      return reply.send({ projects: rows, total: rows.length });
    }
  );

  // ---------- إنشاء مشروع ----------
  app.post(
    "/projects",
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

      // تحديد slug: يدوي (مع فحص) أو تلقائي
      let slug: string;
      if (data.slug) {
        if (await slugExists(data.slug)) {
          return reply.code(409).send({
            error: "Conflict",
            message: "الرابط مستخدم بالفعل، اختر رابطاً آخر",
          });
        }
        slug = data.slug;
      } else {
        slug = await generateUniqueSlug(data.name, slugExists);
      }

      const [created] = await db
        .insert(projects)
        .values({
          ownerId: req.user.sub,
          name: data.name,
          slug,
          description: data.description ?? null,
          deployType: data.deployType ?? "static",
          repoUrl: data.repoUrl ?? null,
          buildCommand: data.buildCommand ?? null,
          outputDir: data.outputDir ?? "dist",
          customDomain: data.customDomain ?? null,
          envVars: data.envVars ?? {},
          status: "draft",
        })
        .returning();

      return reply.code(201).send({ project: created });
    }
  );

  // ---------- تفاصيل مشروع ----------
  app.get(
    "/projects/:id",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }
      const project = await fetchOwnedProject(params.data.id, req.user.sub);
      if (!project) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المشروع غير موجود" });
      }
      return reply.send({ project });
    }
  );

  // ---------- تعديل مشروع ----------
  app.patch(
    "/projects/:id",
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
          issues: parsed.error.issues,
        });
      }

      const existing = await fetchOwnedProject(params.data.id, req.user.sub);
      if (!existing) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المشروع غير موجود" });
      }

      const data = parsed.data;

      // إذا غيّر الـ slug، تحقق من التفرّد
      if (data.slug && data.slug !== existing.slug) {
        if (await slugExists(data.slug)) {
          return reply.code(409).send({
            error: "Conflict",
            message: "الرابط مستخدم بالفعل، اختر رابطاً آخر",
          });
        }
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (data.name !== undefined) patch.name = data.name;
      if (data.slug !== undefined) patch.slug = data.slug;
      if (data.description !== undefined) patch.description = data.description || null;
      if (data.deployType !== undefined) patch.deployType = data.deployType;
      if (data.repoUrl !== undefined) patch.repoUrl = data.repoUrl || null;
      if (data.buildCommand !== undefined) patch.buildCommand = data.buildCommand || null;
      if (data.outputDir !== undefined) patch.outputDir = data.outputDir || "dist";
      if (data.customDomain !== undefined) patch.customDomain = data.customDomain || null;
      if (data.envVars !== undefined) patch.envVars = data.envVars;

      const [updated] = await db
        .update(projects)
        .set(patch)
        .where(eq(projects.id, existing.id))
        .returning();

      return reply.send({ project: updated });
    }
  );

  // ---------- حذف مشروع ----------
  app.delete(
    "/projects/:id",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }

      const existing = await fetchOwnedProject(params.data.id, req.user.sub);
      if (!existing) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المشروع غير موجود" });
      }

      // حماية: منع الحذف أثناء وجود نشر جارٍ
      const pending = await db
        .select({ id: deployments.id })
        .from(deployments)
        .where(
          and(
            eq(deployments.projectId, existing.id),
            sql`${deployments.status} IN ('queued', 'building')`
          )
        )
        .limit(1);

      if (pending.length > 0) {
        return reply.code(409).send({
          error: "Conflict",
          message: "لا يمكن الحذف أثناء وجود نشر قيد التنفيذ",
        });
      }

      await db.delete(projects).where(eq(projects.id, existing.id));
      return reply.code(204).send();
    }
  );

  // ---------- بدء عملية نشر ----------
  app.post(
    "/projects/:id/deploy",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }

      const project = await fetchOwnedProject(params.data.id, req.user.sub);
      if (!project) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المشروع غير موجود" });
      }

      // منع تراكم عمليات النشر
      const pending = await db
        .select({ id: deployments.id })
        .from(deployments)
        .where(
          and(
            eq(deployments.projectId, project.id),
            sql`${deployments.status} IN ('queued', 'building')`
          )
        )
        .limit(1);

      if (pending.length > 0) {
        return reply.code(409).send({
          error: "Conflict",
          message: "يوجد نشر قيد التنفيذ لهذا المشروع",
        });
      }

      // إنشاء سجل نشر بحالة queued (سيعالجه عامل لاحقاً)
      const [dep] = await db
        .insert(deployments)
        .values({
          projectId: project.id,
          status: "queued",
        })
        .returning();

      // تحديث حالة المشروع
      await db
        .update(projects)
        .set({ status: "building", updatedAt: new Date() })
        .where(eq(projects.id, project.id));

      return reply.code(202).send({
        message: "تم إدراج النشر في قائمة الانتظار",
        deployment: dep,
      });
    }
  );

  // ---------- سجل نشرات المشروع ----------
  app.get(
    "/projects/:id/deployments",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const params = idParam.safeParse(req.params);
      if (!params.success) {
        return reply
          .code(400)
          .send({ error: "ValidationError", message: "معرّف غير صالح" });
      }

      const project = await fetchOwnedProject(params.data.id, req.user.sub);
      if (!project) {
        return reply
          .code(404)
          .send({ error: "NotFound", message: "المشروع غير موجود" });
      }

      const query = z
        .object({
          limit: z.coerce.number().int().min(1).max(50).default(20),
        })
        .safeParse(req.query);
      const limit = query.success ? query.data.limit : 20;

      const rows = await db
        .select()
        .from(deployments)
        .where(eq(deployments.projectId, project.id))
        .orderBy(desc(deployments.startedAt))
        .limit(limit);

      return reply.send({ deployments: rows, total: rows.length });
    }
  );
}