import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { promises as fs } from "node:fs";
import { join, basename, dirname, normalize } from "node:path";
import { db, projects } from "../db/index.js";

const PROJECTS_DIR = "/data/projects";
const idParam = z.object({ id: z.string().uuid() });

// دالة لتأمين المسارات ومنع الخروج عن المجلد (Path Traversal)
function safePath(base: string, userPath: string): string {
  const p = normalize(userPath).replace(/^(\.\.[\/\\])+/, "");
  return join(base, p);
}

async function getOwned(projectId: string, ownerId: string) {
  const [row] = await db.select().from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.ownerId, ownerId))).limit(1);
  return row ?? null;
}

export async function filesRoutes(app: FastifyInstance): Promise<void> {
  
  // دالة مساعدة لجلب مسار المشروع
  async function getProjDir(req: any, reply: any) {
    const p = idParam.safeParse(req.params);
    if (!p.success) { reply.code(400).send({ error: "invalid id" }); return null; }
    const proj = await getOwned(p.data.id, req.user.sub);
    if (!proj) { reply.code(404).send({ error: "not found" }); return null; }
    const dir = join(PROJECTS_DIR, proj.slug);
    await fs.mkdir(dir, { recursive: true });
    return { proj, dir };
  }

  // 1. جلب قائمة الملفات والمجلدات (بشكل شجري)
  app.get('/projects/:id/files', { preHandler: [app.authenticate] }, async (req, reply) => {
    const data = await getProjDir(req, reply);
    if (!data) return;

    const listDir = async (dir: string, base: string = ""): Promise<any[]> => {
      let results: any[] = [];
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const e of entries) {
          const full = join(dir, e.name);
          const rel = base ? `${base}/${e.name}` : e.name;
          if (e.isDirectory()) {
            results.push({ name: e.name, path: rel, isDir: true });
            results = results.concat(await listDir(full, rel));
          } else {
            const s = await fs.stat(full);
            results.push({ name: e.name, path: rel, isDir: false, size: s.size });
          }
        }
      } catch (e: any) { if (e.code !== 'ENOENT') throw e; }
      return results;
    };

    const files = await listDir(data.dir);
    return reply.send({ files, url: `/sites/${data.proj.slug}/` });
  });

  // 2. رفع مجلد كامل (مصفوفة ملفات بمساراها)
  app.post('/projects/:id/upload-folder', { preHandler: [app.authenticate], bodyLimit: 50 * 1024 * 1024 }, async (req, reply) => {
    const data = await getProjDir(req, reply);
    if (!data) return;
    const body = req.body as any;
    if (!Array.isArray(body?.files)) return reply.code(400).send({ error: "البيانات غير صالحة" });

    let count = 0;
    for (const item of body.files) {
      if (!item.path || !item.content) continue;
      const target = safePath(data.dir, item.path);
      await fs.mkdir(dirname(target), { recursive: true });
      await fs.writeFile(target, Buffer.from(item.content, 'base64'));
      count++;
    }
    return reply.send({ success: true, count });
  });

  // 3. إنشاء مجلد جديد
  app.post('/projects/:id/folder', { preHandler: [app.authenticate] }, async (req, reply) => {
    const data = await getProjDir(req, reply);
    if (!data) return;
    const { path } = req.body as any;
    if (!path) return reply.code(400).send({ error: "المسار مطلوب" });
    await fs.mkdir(safePath(data.dir, path), { recursive: true });
    return reply.send({ success: true });
  });

  // 4. إعادة التسمية (ملف أو مجلد)
  app.patch('/projects/:id/rename', { preHandler: [app.authenticate] }, async (req, reply) => {
    const data = await getProjDir(req, reply);
    if (!data) return;
    const { oldPath, newPath } = req.body as any;
    if (!oldPath || !newPath) return reply.code(400).send({ error: "بيانات ناقصة" });
    const src = safePath(data.dir, oldPath);
    const dst = safePath(data.dir, newPath);
    await fs.rename(src, dst);
    return reply.send({ success: true });
  });

  // 5. حذف (ملف أو مجلد كامل)
  app.delete('/projects/:id/files/:path', { preHandler: [app.authenticate] }, async (req, reply) => {
    const data = await getProjDir(req, reply);
    if (!data) return;
    const p = (req.params as any).path;
    const target = safePath(data.dir, p);
    await fs.rm(target, { recursive: true, force: true });
    return reply.send({ success: true });
  });

  // 6. نشر المشروع (تحديث الحالة)
  app.post('/projects/:id/publish', { preHandler: [app.authenticate] }, async (req, reply) => {
    const data = await getProjDir(req, reply);
    if (!data) return;
    let has = false;
    try { const files = await fs.readdir(data.dir); has = files.length > 0; } catch {}
    if (!has) return reply.code(400).send({ error: "empty", message: "ارفع ملفاً واحداً على الأقل قبل النشر" });
    await db.update(projects).set({ status: 'live', updatedAt: new Date() }).where(eq(projects.id, data.proj.id));
    return reply.send({ success: true, status: 'live', url: `/sites/${data.proj.slug}/` });
  });
}
