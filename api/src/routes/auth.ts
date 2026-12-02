import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, users } from "../db/index.js";
import { hashPassword, verifyPassword } from "../lib/password.js";

const registerSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(8).max(72), name: z.string().trim().min(2).max(100) });
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });
const updateMeSchema = z.object({ name: z.string().trim().min(2).max(100).optional(), currentPassword: z.string().min(1).optional(), newPassword: z.string().min(8).max(72).optional() }).refine((v) => !v.newPassword || !!v.currentPassword, { message: "يجب إدخال كلمة المرور الحالية لتغيير كلمة المرور" });

function publicUser(u: any) { return { id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt }; }

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/auth/register", async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "ValidationError", message: parsed.error.issues[0]?.message });
    const { email, password, name } = parsed.data;
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) return reply.code(409).send({ error: "Conflict", message: "هذا البريد مسجل مسبقاً" });
    const passwordHash = await hashPassword(password);
    const [created] = await db.insert(users).values({ email, passwordHash, name }).returning();
    const token = app.jwt.sign({ sub: created.id, email: created.email, role: created.role });
    return reply.code(201).send({ user: publicUser(created), token });
  });
  app.post("/auth/login", async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "ValidationError" });
    const { email, password } = parsed.data;
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !(await verifyPassword(password, user.passwordHash))) return reply.code(401).send({ error: "Unauthorized", message: "البريد أو كلمة المرور غير صحيحة" });
    const token = app.jwt.sign({ sub: user.id, email: user.email, role: user.role });
    return reply.send({ user: publicUser(user), token });
  });
  app.get("/auth/me", { preHandler: [app.authenticate] }, async (req, reply) => {
    const [user] = await db.select().from(users).where(eq(users.id, req.user.sub)).limit(1);
    if (!user) return reply.code(404).send({ error: "NotFound" });
    return reply.send({ user: publicUser(user) });
  });
  app.patch("/auth/me", { preHandler: [app.authenticate] }, async (req, reply) => {
    const parsed = updateMeSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "ValidationError", message: parsed.error.issues[0]?.message });
    const [existing] = await db.select().from(users).where(eq(users.id, req.user.sub)).limit(1);
    if (!existing) return reply.code(404).send({ error: "NotFound" });
    const patch: any = { updatedAt: new Date() };
    if (parsed.data.name) patch.name = parsed.data.name;
    if (parsed.data.newPassword) {
      const ok = await verifyPassword(parsed.data.currentPassword!, existing.passwordHash);
      if (!ok) return reply.code(401).send({ error: "Unauthorized", message: "كلمة المرور الحالية غير صحيحة" });
      patch.passwordHash = await hashPassword(parsed.data.newPassword);
    }
    const [updated] = await db.update(users).set(patch).where(eq(users.id, req.user.sub)).returning();
    return reply.send({ user: publicUser(updated) });
  });
}
