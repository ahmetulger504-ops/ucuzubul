import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "ucuzbul.searchHistory.v1";
const MAX = 12;

function read(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string").slice(0, MAX);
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

export function useSearchHistory() {
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    setHistory(read());
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setHistory(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const push = useCallback((raw: string) => {
    const q = raw.trim();
    if (q.length < 2) return;
    setHistory((prev) => {
      const next = [q, ...prev.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, MAX);
      write(next);
      return next;
    });
  }, []);

  const remove = useCallback((q: string) => {
    setHistory((prev) => {
      const next = prev.filter((x) => x !== q);
      write(next);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setHistory([]);
    write([]);
  }, []);

  return { history, push, remove, clear };
}
