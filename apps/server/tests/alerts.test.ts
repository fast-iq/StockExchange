import { describe, expect, it } from "vitest";
import { shouldAlert, buildAlertText } from "../src/alerts.js";
import type { Recommendation } from "../src/analytics/recommendation.js";

const NOW = 1_800_000_000_000;

describe("shouldAlert", () => {
  it("alerts on first-ever state", () => {
    expect(shouldAlert(null, "hold", NOW)).toBe(true);
  });
  it("stays silent while verdict is unchanged", () => {
    expect(shouldAlert({ verdict: "hold", ts: NOW - 3_600_000 }, "hold", NOW)).toBe(false);
  });
  it("alerts on verdict change after cooldown", () => {
    expect(shouldAlert({ verdict: "hold", ts: NOW - 3_600_000 }, "sell_now", NOW)).toBe(true);
  });
  it("respects cooldown between changes", () => {
    expect(shouldAlert({ verdict: "hold", ts: NOW - 60_000 }, "sell_now", NOW)).toBe(false);
  });
});

describe("buildAlertText", () => {
  const rec = {
    decision: {
      verdict: "sell_now" as const,
      headline: "Продавать сейчас",
      percentile30: 91,
      best30: 70000,
      best30Ts: NOW,
      vsBest30: -2,
      score: 4,
      reasons: ["Курс у вершины месяца: выше 91% значений за 30 дней.", "Падение за сутки (-5.2%)"],
    },
    effective: {
      ts: NOW,
      zecUsdt: 720,
      routes: [],
      best: { id: "usdt-card", label: "ZEC → USDT (биржа) → карта", rate: 68640 },
    },
    spark: [],
  } as unknown as Recommendation;

  it("contains verdict, rate and route", () => {
    const text = buildAlertText(rec);
    expect(text).toContain("Продавать сейчас");
    expect(text).toContain("68");
    expect(text).toContain("карта");
    expect(text).toContain("Перцентиль 30 дней: 91%");
    expect(text.split("\n").length).toBeGreaterThanOrEqual(4);
  });
});
