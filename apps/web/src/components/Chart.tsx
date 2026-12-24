import { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle, RatePoint } from "../api.js";

const BASE = {
  layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#a1a1aa", fontSize: 12 },
  grid: { vertLines: { color: "rgba(63,63,70,.4)" }, horzLines: { color: "rgba(63,63,70,.4)" } },
  rightPriceScale: { borderColor: "rgba(63,63,70,.6)" },
  timeScale: { borderColor: "rgba(63,63,70,.6)", timeVisible: true, secondsVisible: false },
  crosshair: { mode: 0 as never },
};

const nf = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const nfCompact = new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 1 });

function fmtTime(sec: number, intraday: boolean): string {
  const d = new Date(sec * 1000);
  return intraday
    ? d.toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("ru-RU", { day: "2-digit", month: "long", year: "numeric" });
}

/**
 * Attaches a hover tooltip to the chart: `render` receives the hovered time
 * (unix seconds) and returns HTML, or null to hide the box.
 */
function bindTooltip(chart: IChartApi, host: HTMLElement, render: (sec: number) => string | null) {
  const tip = document.createElement("div");
  tip.style.cssText =
    "position:absolute;z-index:10;pointer-events:none;display:none;padding:6px 9px;border-radius:8px;" +
    "background:rgba(9,9,11,.92);border:1px solid rgba(63,63,70,.8);font-size:12px;line-height:1.45;" +
    "white-space:nowrap;color:#e4e4e7;box-shadow:0 4px 16px rgba(0,0,0,.5)";
  host.appendChild(tip);

  const onMove = (param: MouseEventParams) => {
    if (param.time === undefined || !param.point) {
      tip.style.display = "none";
      return;
    }
    const html = render(Number(param.time));
    if (html === null) {
      tip.style.display = "none";
      return;
    }
    tip.innerHTML = html;
    tip.style.display = "block";
    const w = host.clientWidth;
    const h = host.clientHeight;
    const box = tip.getBoundingClientRect();
    let x = param.point.x + 16;
    if (x + box.width > w - 8) x = param.point.x - box.width - 16;
    let y = param.point.y + 16;
    if (y + box.height > h - 8) y = param.point.y - box.height - 16;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  };
  chart.subscribeCrosshairMove(onMove);
  return () => {
    chart.unsubscribeCrosshairMove(onMove);
    tip.remove();
  };
}

export function CandleChart({ rows }: { rows: Candle[] }) {
  const host = useRef<HTMLDivElement | null>(null);
  const el = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  // Series are created once per chart instance; poll updates only setData
  // into them — re-adding series on every refresh stacked price-scale tags.
  const seriesRef = useRef<{ cs: ISeriesApi<"Candlestick">; vol: ISeriesApi<"Histogram"> } | null>(null);
  const intraday = rows.length > 0 && rows[0]!.ts > Date.now() - 3 * 86_400_000;

  useEffect(() => {
    if (!el.current) return;
    const chart = createChart(el.current, {
      ...BASE,
      autoSize: true,
      timeScale: { ...BASE.timeScale, timeVisible: intraday },
    });
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [intraday]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || rows.length === 0) return;
    if (!seriesRef.current) {
      const cs = chart.addSeries(CandlestickSeries, {
        upColor: "#34d399", downColor: "#f87171", borderUpColor: "#34d399", borderDownColor: "#f87171", wickUpColor: "#34d399", wickDownColor: "#f87171",
      });
      const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol" });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      seriesRef.current = { cs, vol };
    }
    const { cs, vol } = seriesRef.current;
    cs.setData(rows.map((r) => ({ time: Math.floor(r.ts / 1000) as UTCTimestamp, open: r.open, high: r.high, low: r.low, close: r.close })));
    vol.setData(
      rows.map((r) => ({
        time: Math.floor(r.ts / 1000) as UTCTimestamp,
        value: r.volume,
        color: r.close >= r.open ? "rgba(52,211,153,.25)" : "rgba(248,113,113,.25)",
      })),
    );
    chart.timeScale().fitContent();

    const byTime = new Map(rows.map((r) => [Math.floor(r.ts / 1000), r]));
    return bindTooltip(chart, host.current!, (sec) => {
      const r = byTime.get(sec);
      if (!r) return null;
      const chg = ((r.close - r.open) / r.open) * 100;
      const chgColor = chg >= 0 ? "#34d399" : "#f87171";
      return (
        `<div style="color:#a1a1aa">${fmtTime(sec, intraday)}</div>` +
        `<div>O <b>${nf.format(r.open)}</b> · H ${nf.format(r.high)} · L ${nf.format(r.low)} · C <b>${nf.format(r.close)}</b></div>` +
        `<div><span style="color:${chgColor}">${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%</span> · объём ${nfCompact.format(r.volume)}</div>`
      );
    });
  }, [rows, intraday]);

  return (
    <div ref={host} className="relative h-[60vh] min-h-[380px] w-full">
      <div ref={el} className="h-full w-full" />
    </div>
  );
}

export function SeasonChart({ series }: { series: Array<{ day: string; score: number }> }) {
  const host = useRef<HTMLDivElement | null>(null);
  const el = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const areaRef = useRef<ISeriesApi<"Area"> | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const chart = createChart(el.current, { ...BASE, autoSize: true, timeScale: { ...BASE.timeScale, timeVisible: false } });
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
      areaRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || series.length === 0) return;
    if (!areaRef.current) {
      const s = chart.addSeries(AreaSeries, {
        lineColor: "#818cf8", topColor: "rgba(129,140,248,.45)", bottomColor: "rgba(129,140,248,.05)", lineWidth: 2,
        priceLineVisible: false,
      });
      for (const [price, color] of [[25, "#f87171"], [75, "#34d399"]] as const) {
        s.createPriceLine({ price: price, color, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: price === 25 ? "BTC-сезон" : "Альтсезон" });
      }
      chart.priceScale("right").applyOptions({ autoScale: false });
      s.priceScale().applyOptions({ autoScale: false });
      areaRef.current = s;
    }
    areaRef.current.setData(series.map((p) => ({ time: Math.floor(Date.parse(p.day + "T00:00:00Z") / 1000) as UTCTimestamp, value: p.score })));
    chart.timeScale().fitContent();

    const byTime = new Map(series.map((p) => [Math.floor(Date.parse(p.day + "T00:00:00Z") / 1000), p.score]));
    return bindTooltip(chart, host.current!, (sec) => {
      const v = byTime.get(sec);
      if (v === undefined) return null;
      const label = v >= 75 ? "альтсезон" : v >= 25 ? "нейтрально" : "BTC-сезон";
      const color = v >= 75 ? "#34d399" : v >= 25 ? "#fbbf24" : "#f87171";
      return `<div style="color:#a1a1aa">${fmtTime(sec, false)}</div><div>Индекс: <b>${v}</b> · <span style="color:${color}">${label}</span></div>`;
    });
  }, [series]);

  return (
    <div ref={host} className="relative h-[50vh] min-h-[320px] w-full">
      <div ref={el} className="h-full w-full" />
    </div>
  );
}

function nearestAt(points: RatePoint[], ts: number): RatePoint | null {
  let lo = 0, hi = points.length - 1;
  if (hi < 0) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid]!.ts <= ts) lo = mid; else hi = mid - 1;
  }
  const a = points[lo]!, b = points[lo + 1] ?? null;
  if (b && Math.abs(b.ts - ts) < ts - a.ts) return b;
  return a;
}

export interface LineSpec {
  name: string;
  color: string;
  data: RatePoint[];
}

/** Multi-line rate chart with hover tooltip (value per series at nearest ts). */
export function LineChart({ series, intraday, heightClass = "h-[46vh] min-h-[300px]" }: { series: LineSpec[]; intraday: boolean; heightClass?: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const el = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const linesRef = useRef<ISeriesApi<"Line">[]>([]);

  useEffect(() => {
    if (!el.current) return;
    const chart = createChart(el.current, {
      ...BASE,
      autoSize: true,
      timeScale: { ...BASE.timeScale, timeVisible: intraday },
    });
    chartRef.current = chart;
    return () => {
      chart.remove();
      chartRef.current = null;
      linesRef.current = [];
    };
  }, [intraday]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || series.length === 0) return;
    if (linesRef.current.length !== series.length) {
      for (const s of linesRef.current) chart.removeSeries(s);
      linesRef.current = series.map((s) =>
        chart.addSeries(LineSeries, { color: s.color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true }),
      );
    }
    series.forEach((s, i) => {
      linesRef.current[i]!.setData(s.data.map((p) => ({ time: Math.floor(p.ts / 1000) as UTCTimestamp, value: p.rate })));
    });
    chart.timeScale().fitContent();
    return bindTooltip(chart, host.current!, (sec) => {
      const tsMs = sec * 1000;
      const rows = series
        .map((s) => {
          const p = nearestAt(s.data, tsMs);
          return p && Math.abs(p.ts - tsMs) < 3 * 86_400_000
            ? `<div><span style="color:${s.color}">\u25CF</span> ${s.name}: <b>${nf.format(p.rate)}</b></div>`
            : null;
        })
        .filter((x): x is string => x !== null);
      if (rows.length === 0) return null;
      return `<div style="color:#a1a1aa">${fmtTime(sec, intraday)}</div>${rows.join("")}`;
    });
  }, [series, intraday]);

  return (
    <div ref={host} className={`relative w-full ${heightClass}`}>
      <div ref={el} className="h-full w-full" />
    </div>
  );
}
