import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseOkxBody } from "../src/collectors/okx.js";
import { parseBcRows } from "../src/collectors/bestchange.js";
import { parseSeasonBody } from "../src/collectors/season.js";
import { decodeBody } from "../src/collectors/http.js";
import { computeEffective } from "../src/analytics/effective.js";

const fx = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe("parseOkxBody (live fixture)", () => {
  const rows = parseOkxBody(JSON.parse(readFileSync(fx("okx.json"), "utf8")));
  it("parses 3 candles, ascending", () => {
    expect(rows).toHaveLength(3);
    expect(rows[0]!.ts).toBeLessThan(rows[1]!.ts);
    expect(rows[0]!.close).toBeGreaterThan(0);
  });
  it("rejects junk", () => {
    expect(parseOkxBody(null)).toEqual([]);
    expect(parseOkxBody({ code: "1" })).toEqual([]);
    expect(parseOkxBody({ code: "0", data: [[], ["a", "b"]] })).toEqual([]);
  });
});

describe("parseBcRows (Nov-2026 live snapshot: grouped limits, click-through)", () => {
  const html = decodeBody(new Uint8Array(readFileSync(fx("bc-zec-live.html"))));
  const rows = parseBcRows(html);
  it("parses all rows", () => {
    expect(rows.length).toBeGreaterThanOrEqual(50);
  });
  it("keeps thousands-grouped limits whole", () => {
    const rim = rows.find((r) => r.slug === "rim-exchange");
    expect(rim!.fromMax).toBe(1373); // page shows «до 1 373»
    const alt = rows.find((r) => r.slug === "alt-coin");
    expect(alt!.fromMax).toBe(100000);
  });
  it("extracts click-through url to the exchanger", () => {
    expect(rows[0]!.slug).toBe("goldenwhale");
    expect(rows[0]!.url).toMatch(/^\/click\.php\?id=\d+/);
  });
});

describe("parseBcRows (live windows-1251 fixture)", () => {
  const html = decodeBody(new Uint8Array(readFileSync(fx("bc-zec-card.html"))));
  const rows = parseBcRows(html);
  it("parses real exchangers with rates", () => {
    expect(rows.length).toBeGreaterThanOrEqual(3);
    const cerber = rows.find((r) => r.slug === "cerber");
    expect(cerber).toBeDefined();
    expect(cerber!.rate).toBeGreaterThan(50_000); // RUB per ZEC
    expect(cerber!.hasClaim).toBe(true); // fixture row shows an open claim badge
    expect(cerber!.reserve).toBeGreaterThan(0);
    expect(cerber!.fromMin).toBeGreaterThan(0);
    expect(cerber!.fromMax).toBeGreaterThan(cerber!.fromMin!);
  });
  it("sorted output keeps page order (rate desc)", () => {
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.rate).toBeGreaterThanOrEqual(rows[i]!.rate);
  });
});

describe("parseSeasonBody (live fixture)", () => {
  const entries = parseSeasonBody(JSON.parse(readFileSync(fx("season.json"), "utf8")));
  it("parses the 30-day window, sorted by day", () => {
    expect(entries.length).toBeGreaterThanOrEqual(4);
    expect(entries[0]!.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(entries.at(-1)!.score).toBeGreaterThanOrEqual(0);
    expect(entries.at(-1)!.score).toBeLessThanOrEqual(100);
  });
  it("rejects junk", () => {
    expect(parseSeasonBody({})).toEqual([]);
  });
});

describe("computeEffective", () => {
  it("prefers direct route when it wins", () => {
    const s = computeEffective(1, 100, { direct: 70_000, usdtCard: 90 * 780, usdtSbp: null });
    expect(s.best?.id).toBe("usdt-card"); // 70200 > 70000
  });
  it("handles missing legs", () => {
    const s = computeEffective(1, null, { direct: null, usdtCard: 780, usdtSbp: null });
    expect(s.routes.every((r) => r.rate === null)).toBe(true);
    expect(s.best).toBeNull();
  });
});
