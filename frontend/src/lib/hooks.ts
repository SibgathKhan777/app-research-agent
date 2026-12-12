import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Filters, sort and page live in the URL, so a filtered view can be shared, bookmarked and restored with Back.
 * Setting a key to "" or undefined removes it. Any change other than to `offset` resets paging.
 */
export function useUrlState<K extends string>(defaults: Record<K, string>) {
  const [sp, setSp] = useSearchParams();
  const key = sp.toString();
  const state = useMemo(() => {
    const out = { ...defaults };
    for (const k of Object.keys(defaults) as K[]) { const v = sp.get(k); if (v !== null) out[k] = v; }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback((patch: Partial<Record<K, string | undefined>>) => {
    setSp((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch) as [K, string | undefined][]) {
        if (v === undefined || v === "" || v === defaults[k]) next.delete(k); else next.set(k, v);
      }
      if (!("offset" in patch)) next.delete("offset");
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setSp]);
  return [state, set] as const;
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** A text box bound to a URL param, written back after the user pauses typing. */
export function useDebouncedParam(value: string, commit: (v: string) => void, ms = 250) {
  const [text, setText] = useState(value);
  const debounced = useDebounced(text, ms);
  useEffect(() => { if (debounced !== value) commit(debounced); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  useEffect(() => { setText(value); }, [value]);
  return [text, setText] as const;
}

/** Is `url` on one of the app's own domains (or a subdomain of one)? */
export function officialMatcher(domains: string[]) {
  const ds = domains.map((d) => d.toLowerCase().replace(/^www\./, ""));
  return (url: string): boolean | null => {
    if (!ds.length) return null;
    try {
      const h = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
      return ds.some((d) => h === d || h.endsWith(`.${d}`));
    } catch { return null; }
  };
}
