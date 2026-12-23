import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { startJobs, stopJobs } from "../src/scheduler.js";
import { openDb } from "../src/store/db.js";
import { getStatuses } from "../src/store/repo.js";

const dir = mkdtempSync(join(tmpdir(), "sx-cfg-"));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("loadConfig", () => {
  it("applies defaults", () => {
    const c = loadConfig({});
    expect(c.port).toBe(8080);
    expect(c.dbPath).toBe("./data/stockexchange.sqlite");
    expect(c.backup).toEqual({ dir: "./data/backups", keepDays: 14, enabled: true });
    expect(c.poll.okx1mMs).toBe(60_000);
  });

  it("reads overrides and ADMIN_TOKEN_FILE first line", () => {
    const f = join(dir, "token");
    writeFileSync(f, "secret-abc\n# comment line\n");
    const c = loadConfig({
      PORT: "9000",
      DB_PATH: "/var/x.db",
      ADMIN_TOKEN_FILE: f,
      BACKUP_DIR: "/bk",
      BACKUP_KEEP_DAYS: "5",
      BACKUP_ENABLED: "0",
    });
    expect(c).toMatchObject({
      port: 9000,
      dbPath: "/var/x.db",
      adminToken: "secret-abc",
      backup: { dir: "/bk", keepDays: 5, enabled: false },
    });
  });
});

describe("scheduler (fake timers + mocked fetch)", () => {
  it("bootstrap marks collectors ok/failed; stopJobs stops polling", async () => {
    vi.useFakeTimers();
    let fetches = 0;
    vi.stubGlobal("fetch", async (url: string | URL) => {
      fetches++;
      const u = String(url);
      if (u.includes("bestchange")) return { status: 429, arrayBuffer: async () => new TextEncoder().encode("wait").buffer } as Response;
      if (u.includes("okx")) {
        const data = [["1700000000000", "700", "710", "690", "705", "5"]];
        return { status: 200, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify({ code: "0", data })).buffer } as Response;
      }
      // season endpoint
      return { status: 200, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify({ data: [{ day: "2026-12-22", score: 80 }] })).buffer } as Response;
    });

    const db = openDb(":memory:");
    const cfg = loadConfig({ BACKUP_ENABLED: "0" });
    const jobs = startJobs(db, cfg, () => {});
    await vi.advanceTimersByTimeAsync(15 * 60_000); // bootstrap + first intervals

    const statuses = Object.fromEntries(getStatuses(db).map((s) => [s.name, s]));
    expect(statuses["okx-1m"]?.last_ok_ts).toBeTypeOf("number");
    expect(statuses["okx-1m"]?.last_error).toBeNull();
    expect(statuses["bestchange"]?.last_ok_ts).toBeNull();
    expect(statuses["bestchange"]?.last_error).toMatch(/429/);

    stopJobs(jobs);
    await vi.advanceTimersByTimeAsync(5_000); // let an in-flight jitter timeout land
    const quiesced = fetches;
    await vi.advanceTimersByTimeAsync(10 * 60 * 60_000);
    expect(fetches).toBe(quiesced); // nothing scheduled anymore

    db.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
