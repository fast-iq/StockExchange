import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerSecurityHeaders } from "../src/security-headers.js";

describe("security headers", () => {
  it("sets CSP and friends on every response", async () => {
    const app = Fastify();
    registerSecurityHeaders(app);
    app.get("/", async () => "ok");
    app.get("/api/health", async () => ({ ok: true }));

    for (const url of ["/", "/api/health"]) {
      const res = await app.inject({ method: "GET", url });
      const csp = res.headers["content-security-policy"] as string;
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("frame-ancestors 'self'");
      expect(csp).not.toContain("unsafe-eval");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
      expect(res.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(res.headers["permissions-policy"]).toContain("camera=()");
      expect(res.headers["cross-origin-opener-policy"]).toBe("same-origin");
      expect(res.headers["cross-origin-embedder-policy"]).toBe("same-origin");
    }
    await app.close();
  });
});
