import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  inputClassName?: string;
  containerClassName?: string;
  name?: string;
};

// Google'ın Firefox suggest endpoint'i — CORS açık, format:
// [query, [suggestions], ...]
async function fetchSuggestions(q: string, signal: AbortSignal): Promise<string[]> {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=tr&gl=tr&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as [string, string[]];
  return Array.isArray(data?.[1]) ? data[1].slice(0, 8) : [];
}

export function SearchAutocomplete({
  value,
  onChange,
  onSubmit,
  placeholder,
  autoFocus,
  inputClassName,
  containerClassName,
  name = "q",
}: Props) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);

  // debounce + fetch
  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        const list = await fetchSuggestions(q, ctrl.signal);
        setSuggestions(list);
        setActive(-1);
      } catch {
        // sessizce yoksay (offline / CORS hatası)
      }
    }, 150);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [value]);

  // dışına tıklayınca kapa
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const visible = useMemo(
    () => open && suggestions.length > 0 && value.trim().length >= 2,
    [open, suggestions, value],
  );

  const choose = (s: string) => {
    onChange(s);
    setOpen(false);
    onSubmit(s);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!visible) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(suggestions.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (e.key === "Enter") {
      if (active >= 0) {
        e.preventDefault();
        choose(suggestions[active]);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${containerClassName ?? ""}`}>
      <input
        name={name}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={visible}
        aria-autocomplete="list"
        className={inputClassName}
      />
      {visible && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-xl border border-border bg-card py-1 shadow-lg"
        >
          {suggestions.map((s, i) => (
            <li
              key={s}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(s);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-4 py-2 text-left text-sm ${
                i === active ? "bg-muted" : "hover:bg-muted"
              }`}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}