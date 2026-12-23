import { useEffect, useState } from "react";
import { api } from "./api.js";

export function usePoll<T>(path: string, ms = 30_000): { data: T | null; error: string | null; refetch: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const poll = () =>
      api<T>(path)
        .then((d) => {
          if (alive) {
            setData(d);
            setError(null);
          }
        })
        .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    poll();
    const t = setInterval(poll, ms);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [path, ms, tick]);
  return { data, error, refetch: () => setTick((x) => x + 1) };
}
