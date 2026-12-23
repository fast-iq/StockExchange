import type { FastifyInstance } from "fastify";

/**
 * Заголовки безопасности на все ответы (ZAP baseline, ТЗ §8).
 * Панель — same-origin SPA без inline-скриптов; мобильная оболочка
 * Capacitor грузит документ локально, её CSP на сервере не касается.
 */
export function registerSecurityHeaders(app: FastifyInstance): void {
  app.addHook("onRequest", async (_req, reply) => {
    reply.header(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; " +
        "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
    );
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "SAMEORIGIN");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    reply.header(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    );
    reply.header("Cross-Origin-Opener-Policy", "same-origin");
    reply.header("Cross-Origin-Embedder-Policy", "same-origin");
  });
}
