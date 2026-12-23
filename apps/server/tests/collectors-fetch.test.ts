import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeBody } from "../src/collectors/http.js";
import { backfillOkxCandles, fetchOkxCandles, parseOkxBody } from "../src/collectors/okx.js";
import { fetchBcPage, parseBcRows } from "../src/collectors/bestchange.js";
import { fetchSeason, parseSeasonBody } from "../src/collectors/season.js";

type FakeFetch = (url: string, init?: unknown) => Promise<{ status: number; arrayBuffer: () => Promise<ArrayBufferLike> }>;

function stubFetch(fn: FakeFetch): { urls: string[] } {
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    urls.push(String(url));
    void init;
    return fn(String(url), init);
  });
  return { urls };
}

const json = (status: number, body: unknown) => async () => ({ status, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer });
const html = (status: number, body: Uint8Array) => async () => ({ status, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) });

afterEach(() => vi.unstubAllGlobals());

describe("okx collector (fetch mocked)", () => {
  it("builds the right URL and parses ascending candles, tolerating junk rows", async () => {
    const { urls } = stubFetch(
      json(200, {
        code: "0",
        data: [
          ["1700000060000", "70", "71", "69", "70.5", "10"], // newest first from OKX
          ["1700000000000", "69", "70", "68", "70", "12"],
          ["1700000120000", "bad", "71", "69", "70.5", "10"], // dropped
          "junk",
        ],
      }),
    );
    const rows = await fetchOkxCandles("1H", 2, 1700000000000);
    expect(urls[0]).toContain("instId=ZEC-USDT");
    expect(urls[0]).toContain("bar=1H");
    expect(urls[0]).toContain("limit=2");
    expect(urls[0]).toContain("after=1700000000000");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.ts).toBe(1700000000000); // ascending
    expect(rows[1]!.close).toBe(70.5);
  });

  it("throws on non-200", async () => {
    stubFetch(json(500, {}));
    await expect(fetchOkxCandles("1m")).rejects.toThrow("okx http 500");
  });

  it("backfill pages with `after` and stops on short page", async () => {
    let calls = 0;
    stubFetch(async () => {
      calls++;
      if (calls === 1) {
        const data = Array.from({ length: 300 }, (_, i) => [String(2_000_000_000_000 - i * 60_000), "1", "1", "1", "1", "1"]);
        return { status: 200, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify({ code: "0", data })).buffer };
      }
      const data = Array.from({ length: 250 }, (_, i) => [String(1_900_000_000_000 - i * 60_000), "1", "1", "1", "1", "1"]);
      return { status: 200, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify({ code: "0", data })).buffer };
    });
    const batches: number[] = [];
    const total = await backfillOkxCandles("1m", 400, (rows) => batches.push(rows.length));
    expect(calls).toBe(2);
    expect(batches).toEqual([300, 250]);
    expect(total).toBe(550);
  });

  it("parseOkxBody rejects bad payloads", () => {
    expect(parseOkxBody(null)).toEqual([]);
    expect(parseOkxBody({ code: "1", data: [] })).toEqual([]);
  });
});

describe("season collector (fetch mocked)", () => {
  it("fetches and parses the live fixture shape", async () => {
    const fixture = readFileSync(new URL("./fixtures/season.json", import.meta.url));
    stubFetch(html(200, new Uint8Array(fixture)));
    const rows = await fetchSeason();
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0]!.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("throws on http error; ignores malformed payload", async () => {
    stubFetch(html(404, new TextEncoder().encode("nope")));
    await expect(fetchSeason()).rejects.toThrow("season http 404");
    expect(parseSeasonBody({})).toEqual([]);
  });
});

describe("bestchange collector (fetch mocked)", () => {
  const bytes = new Uint8Array(readFileSync(new URL("./fixtures/bc-zec-live.html", import.meta.url)));

  it("parses the cp1251 page end to end", async () => {
    stubFetch(html(200, bytes));
    const rows = await fetchBcPage("zec-card");
    expect(rows.length).toBeGreaterThanOrEqual(50);
    expect(rows.some((r) => r.changer === "ВсемОбмен")).toBe(true); // decoded cyrillic
    expect(rows[0]!.url).toMatch(/^\/click\.php/);
  });

  it("429 raises a rate-limit error", async () => {
    stubFetch(html(429, new TextEncoder().encode("too many")));
    await expect(fetchBcPage("zec-card")).rejects.toThrow("rate-limited (429)");
  });

  it("decodeBody: utf-8 default, cp1251 declared", () => {
    const utf = new TextEncoder().encode('<meta charset="utf-8"><p>молния</p>');
    expect(decodeBody(utf)).toContain("молния");
    // the cp1251 page contains Cyrillic changer names decodable only via windows-1251
    expect(decodeBody(bytes)).toContain("ВсемОбмен");
  });

  it("parseBcRows ignores pages without rows", () => {
    expect(parseBcRows("<html><body>captcha</body></html>")).toEqual([]);
  });
});
