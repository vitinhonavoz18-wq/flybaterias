"use client";
import * as React from "react";
import { errorMessage } from "@/lib/utils";

/** Busca dados com estado de carregamento/erro e função de recarregar. */
export function useData<T>(fn: () => Promise<T>, deps: React.DependencyList, opts: { enabled?: boolean; refreshMs?: number } = {}) {
  const [data, setData] = React.useState<T | undefined>(undefined);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const fnRef = React.useRef(fn);
  React.useEffect(() => { fnRef.current = fn; });
  const enabled = opts.enabled ?? true;

  const load = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const r = await fnRef.current();
      setData(r);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!enabled) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    if (!opts.refreshMs) return;
    const t = setInterval(() => load(true), opts.refreshMs);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, opts.refreshMs]);

  return { data, error, loading, reload: () => load(true), setData };
}

/** Lança o erro do Supabase (para usar com useData/try-catch). */
export function must<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data as T;
}
