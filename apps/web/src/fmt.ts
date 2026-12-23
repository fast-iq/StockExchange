const rub = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const rub2 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });

export const fmtRub = (v: number | null | undefined) => (v == null ? "—" : rub.format(v) + " ₽");
export const fmtUsd = (v: number | null | undefined) => (v == null ? "—" : "$" + rub2.format(v));
export const fmtPct = (v: number | null | undefined) => (v == null ? "—" : pct.format(v) + " %");
export const fmtInt = (v: number | null | undefined) => (v == null ? "—" : rub.format(v));
export const fmtTime = (ts: number | null | undefined) =>
  ts == null ? "—" : new Date(ts).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
