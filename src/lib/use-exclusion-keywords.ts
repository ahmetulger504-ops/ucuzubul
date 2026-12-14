import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "ucuzbul.exclusionKeywords.v1";

function read(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0);
  } catch {
    return [];
  }
}

function write(list: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // yoksay
  }
}

export function useExclusionKeywords() {
  // SSR hydration'ı bozmamak için başlangıçta boş; mount sonrası oku.
  const [keywords, setKeywords] = useState<string[]>([]);

  useEffect(() => {
    setKeywords(read());
  }, []);

  const persist = useCallback((next: string[]) => {
    setKeywords(next);
    write(next);
  }, []);

  const add = useCallback(
    (raw: string) => {
      const parts = raw
        .split(/[,\n]/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length >= 2 && s.length <= 40);
      if (parts.length === 0) return;
      setKeywords((prev) => {
        const set = new Set(prev);
        for (const p of parts) set.add(p);
        const next = Array.from(set);
        write(next);
        return next;
      });
    },
    [],
  );

  const remove = useCallback((k: string) => {
    setKeywords((prev) => {
      const next = prev.filter((x) => x !== k);
      write(next);
      return next;
    });
  }, []);

  const clear = useCallback(() => persist([]), [persist]);

  return { keywords, add, remove, clear };
}