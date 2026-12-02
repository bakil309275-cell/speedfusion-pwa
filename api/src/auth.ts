// ============================================
// AL-AISAI CLOUD – Auth Routes
// ============================================
// POST   /api/auth/register   – إنشاء حساب جديد
// POST   /api/auth/login      – تسجيل الدخول
// GET    /api/auth/me         – بياناتي (محمي)
// PATCH  /api/auth/me         – تحديث ملفي (محمي)
//
// يُسجَّل تلقائياً عبر التحميل التلقائي في index.ts
// لأن التصدير اسمه authRoutes.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, users } from "../db/index.js";
import { hashPassword, verifyPassword } from "../lib/password.js";

// ============================================
// Schemas (zod)
// ============================================
const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("بريد إلكتروني غير صالح"),
  password: z
    .string()
    .min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل")
    .max(72, "كلمة المرور طويلة جداً"),
  name: z
    .string()
    .trim()
    .min(2, "الاسم قصير جداً")
    .max(100, "الاسم طويل جداً"),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("بريد إلكتروني غير صالح"),
  password: z.string().min(1, "كلمة المرور مطلوبة"),
});

const updateMeSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    password: z.string().min(8).max(72).optional(),
  })
  .strict();

// ============================================
// الأنواع
// ============================================
interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: Date;
}

function publicUser(u: {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: Date;
}): PublicUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    createdAt: u.createdAt,
  };
}

// ============================================
// المسارات
// ============================================
export async function authRoutes(app: FastifyInstance): Promise<void> {
  // ---------- تسجيل حساب جديد ----------
  app.post(
    "/auth/register",
    {
      config: {
        rateLimit: { max: 5, timeWindow: "1 hour" },
      },
    },
    async (req, reply) => {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message || "بيانات غير صالحة",
          issues: parsed.error.issues,
        });
      }
      const { email, password, name } = parsed.data;

      // هل البريد مسجل؟
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (existing.length > 0) {
        return reply.code(409).send({
          error: "Conflict",
          message: "هذا البريد الإلكتروني مسجل مسبقاً",
        });
      }

      const passwordHash = await hashPassword(password);
      const [created] = await db
        .insert(users)
        .values({ email, passwordHash, name })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          createdAt: users.createdAt,
        });

      const token = app.jwt.sign({
        sub: created.id,
        email: created.email,
        role: created.role,
      });

      return reply.code(201).send({
        user: publicUser(created),
        token,
      });
    }
  );

  // ---------- تسجيل الدخول ----------
  app.post(
    "/auth/login",
    {
      config: {
        rateLimit: { max: 10, timeWindow: "1 minute" },
      },
    },
    async (req, reply) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "ValidationError",
          message: "بيانات غير صالحة",
        });
      }
      const { email, password } = parsed.data;

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      // رسالة موحّدة لتفادي كشف وجود البريد
      if (!user) {
        return reply.code(401).send({
          error: "Unauthorized",
          message: "البريد الإلكتروني أو كلمة المرور غير صحيحة",
        });
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        return reply.code(401).send({
          error: "Unauthorized",
          message: "البريد الإلكتروني أو كلمة المرور غير صحيحة",
        });
      }

      const token = app.jwt.sign({
        sub: user.id,
        email: user.email,
        role: user.role,
      });

      return reply.send({
        user: publicUser(user),
        token,
      });
    }
  );

  // ---------- بياناتي ----------
  app.get(
    "/auth/me",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const [user] = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, req.user.sub))
        .limit(1);

      if (!user) {
        return reply.code(404).send({
          error: "NotFound",
          message: "المستخدم غير موجود",
        });
      }

      return reply.send({ user: publicUser(user) });
    }
  );

  // ---------- تحديث ملفي ----------
  app.patch(
    "/auth/me",
    { preHandler: [app.authenticate] },
    async (req, reply) => {
      const parsed = updateMeSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "ValidationError",
          message: parsed.error.issues[0]?.message || "بيانات غير صالحة",
        });
      }

      const patch: Record<string, unknown> = {};
      if (parsed.data.name) patch.name = parsed.data.name;
      if (parsed.data.password) {
        patch.passwordHash = await hashPassword(parsed.data.password);
      }

      if (Object.keys(patch).length === 0) {
        return reply.code(400).send({
          error: "ValidationError",
          message: "لا تغييرات لتطبيقها",
        });
      }
      patch.updatedAt = new Date();

      const [updated] = await db
        .update(users)
        .set(patch)
        .where(eq(users.id, req.user.sub))
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          createdAt: users.createdAt,
        });

      if (!updated) {
        return reply.code(404).send({
          error: "NotFound",
          message: "المستخدم غير موجود",
        });
      }

      return reply.send({ user: publicUser(updated) });
    }
  );
}