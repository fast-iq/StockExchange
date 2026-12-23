import { describe, expect, it } from "vitest";
import {
  buildWatchdogText,
  evaluateWatchdog,
  watchdogThresholds,
  type StatusRow,
  type WatchdogState,
} from "../src/analytics/watchdog.js";

const poll = { okx1mMs: 60_000, okx1h1dMs: 600_000, bestchangeMs: 600_000, seasonMs: 21_600_000 };
const ths = watchdogThresholds(poll);
const MIN = 60_000;

const rows = (name: string, lastOk: number | null): StatusRow[] => [{ name, last_ok_ts: lastOk, last_error: null }];

describe("watchdog state machine", () => {
  const t0 = 1_800_000_000_000;

  it("thresholds scale with poll config", () => {
    const map = Object.fromEntries(ths.map((t) => [t.name, t.maxSilenceMs]));
    expect(map["okx-1m"]).toBe(15 * MIN);
    expect(map["okx-1h1d"]).toBe(2 * 600_000 + 15 * MIN);
    expect(map["bestchange"]).toBe(3 * 600_000 + 20 * MIN);
  });

  it("fresh db (no rows, first run) stays silent", () => {
    const { events, state } = evaluateWatchdog([], ths, {}, t0, true, t0);
    expect(events).toHaveLength(0);
    expect(Object.keys(state)).toHaveLength(0);
  });

  it("emits stale once, then recovered, no repeats before reminder", () => {
    let state: WatchdogState = {};
    // healthy
    let r = evaluateWatchdog(rows("okx-1m", t0), ths, state, t0 + MIN, true, t0);
    expect(r.events).toHaveLength(0);
    state = r.state;
    // silent 20 min -> stale
    r = evaluateWatchdog(rows("okx-1m", t0), ths, state, t0 + 20 * MIN, false, t0);
    expect(r.events).toEqual([{ kind: "stale", name: "okx-1m", label: "OKX 1m", silenceMin: 20 }]);
    state = r.state;
    // still stale, no repeat within cooldown
    r = evaluateWatchdog(rows("okx-1m", t0), ths, state, t0 + 40 * MIN, false, t0);
    expect(r.events).toHaveLength(0);
    state = r.state;
    // recovered
    r = evaluateWatchdog(rows("okx-1m", t0 + 45 * MIN), ths, state, t0 + 46 * MIN, false, t0);
    expect(r.events).toEqual([{ kind: "recovered", name: "okx-1m", label: "OKX 1m", silenceMin: null }]);
  });

  it("reminds after 6h of continued silence", () => {
    // healthy at t0, silent afterwards
    let { state } = evaluateWatchdog(rows("okx-1m", t0), ths, {}, t0 + MIN, true, t0);
    let r = evaluateWatchdog(rows("okx-1m", t0), ths, state, t0 + 20 * MIN, false, t0);
    expect(r.events).toHaveLength(1); // initial stale alert
    r = evaluateWatchdog(rows("okx-1m", t0), ths, r.state, t0 + 20 * MIN + 6 * 60 * MIN, false, t0);
    const for1m = r.events.filter((e) => e.name === "okx-1m");
    expect(for1m).toHaveLength(1);
    expect(for1m[0]!.kind).toBe("stale");
  });

  it("error-only collector (never ok) needs doubled grace", () => {
    const errRow: StatusRow[] = [{ name: "bestchange", last_ok_ts: null, last_error: "429" }];
    let r = evaluateWatchdog(errRow, ths, {}, t0 + 30 * MIN, true, t0);
    expect(r.events).toHaveLength(0); // boot+30min < doubled grace 2*50min
    r = evaluateWatchdog(errRow, ths, {}, t0 + 2 * (3 * 600_000 + 20 * MIN) + MIN, true, t0);
    expect(r.events.some((e) => e.name === "bestchange" && e.kind === "stale")).toBe(true);
  });

  it("text rendering", () => {
    const text = buildWatchdogText([
      { kind: "stale", name: "okx-1m", label: "OKX 1m", silenceMin: 42 },
      { kind: "recovered", name: "bestchange", label: "BestChange", silenceMin: null },
    ]);
    expect(text).toContain("⚠ OKX 1m: нет данных 42 мин");
    expect(text).toContain("✅ BestChange: снова в норме");
  });
});
