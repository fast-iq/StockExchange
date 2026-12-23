import { useEffect, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineStyle,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "../api.js";

const BASE = {
  layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#a1a1aa", fontSize: 12 },
  grid: { vertLines: { color: "rgba(63,63,70,.4)" }, horzLines: { color: "rgba(63,63,70,.4)" } },
  rightPriceScale: { borderColor: "rgba(63,63,70,.6)" },
  timeScale: { borderColor: "rgba(63,63,70,.6)", timeVisible: true, secondsVisible: false },
  crosshair: { mode: 0 as never },
};

function useChart(el: React.RefObject<HTMLDivElement | null>, intraday: boolean) {
  const chartRef = useRef<IChartApi | null>(null);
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
    };
  }, [el, intraday]);
  return chartRef;
}

export function CandleChart({ rows }: { rows: Candle[] }) {
  const el = useRef<HTMLDivElement | null>(null);
  const chartRef = useChart(el, rows.length > 0 && rows[0]!.ts > Date.now() - 3 * 86_400_000);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || rows.length === 0) return;
    const cs = chart.addSeries(CandlestickSeries, {
      upColor: "#34d399", downColor: "#f87171", borderUpColor: "#34d399", borderDownColor: "#f87171", wickUpColor: "#34d399", wickDownColor: "#f87171",
    });
    cs.setData(rows.map((r) => ({ time: Math.floor(r.ts / 1000) as UTCTimestamp, open: r.open, high: r.high, low: r.low, close: r.close })));
    const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol" });
    vol.setData(
      rows.map((r) => ({
        time: Math.floor(r.ts / 1000) as UTCTimestamp,
        value: r.volume,
        color: r.close >= r.open ? "rgba(52,211,153,.25)" : "rgba(248,113,113,.25)",
      })),
    );
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    chart.timeScale().fitContent();
  }, [rows, chartRef]);
  return <div ref={el} className="h-[60vh] min-h-[380px] w-full" />;
}

export function SeasonChart({ series }: { series: Array<{ day: string; score: number }> }) {
  const el = useRef<HTMLDivElement | null>(null);
  const chartRef = useChart(el, false);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || series.length === 0) return;
    const s = chart.addSeries(AreaSeries, {
      lineColor: "#818cf8", topColor: "rgba(129,140,248,.45)", bottomColor: "rgba(129,140,248,.05)", lineWidth: 2,
      priceLineVisible: false,
    });
    s.setData(series.map((p) => ({ time: Math.floor(Date.parse(p.day + "T00:00:00Z") / 1000) as UTCTimestamp, value: p.score })));
    for (const [price, color] of [[25, "#f87171"], [75, "#34d399"]] as const) {
      s.createPriceLine({ price: price, color, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: price === 25 ? "BTC-сезон" : "Альтсезон" });
    }
    chart.priceScale("right").applyOptions({ autoScale: false });
    s.priceScale().applyOptions({ autoScale: false });
    chart.timeScale().fitContent();
  }, [series, chartRef]);
  return <div ref={el} className="h-[50vh] min-h-[320px] w-full" />;
}
