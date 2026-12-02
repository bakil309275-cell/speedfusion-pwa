import fastifyJwt from "@fastify/jwt";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

// ============================================
// نوع حمولة JWT
// ============================================
export interface JwtPayload {
  sub: string; // معرّف المستخدم
  email: string;
  role: string; // "user" | "admin"
}

// ============================================
// إعداد المصادقة (JWT + decorator authenticate)
// ============================================
export async function setupAuth(app: FastifyInstance): Promise<void> {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET غير معرّف أو قصير جداً (16 حرفاً على الأقل). عدّل ملف .env"
    );
  }

  await app.register(fastifyJwt, {
    secret,
    sign: { expiresIn: "7d" },
    verify: { maxAge: "7d" },
  });

  // decorator للتحقق من الحماية على المسارات
  app.decorate(
    "authenticate",
    async function (req: FastifyRequest, reply: FastifyReply) {
      try {
        await req.jwtVerify();
      } catch {
        return reply.code(401).send({ error: "Unauthorized" });
      }
    }
  );
}

// ============================================
// توسيع أنواع Fastify
// ============================================
declare module "fastify" {
  interface FastifyInstance {
    authenticate: (
      req: FastifyRequest,
      reply: FastifyReply
    ) => Promise<void>;
  }
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}