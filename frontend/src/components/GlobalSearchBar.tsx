import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BedDouble,
  BookmarkCheck,
  Building2,
  Compass,
  Search,
  Users,
  X,
} from "lucide-react";
import { phase4Api } from "../api/phase4";
import type { GlobalSearchItem } from "../types/phase4";

const CATEGORY_ICON: Record<GlobalSearchItem["category"], typeof Building2> = {
  company: Building2,
  hotel: BedDouble,
  trip: Users,
  itinerary: BookmarkCheck,
  page: Compass,
};

export function GlobalSearchBar() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GlobalSearchItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Ctrl+K / Cmd+K focus shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === "Escape") {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close when clicking outside
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    const cleaned = query.trim();
    if (!cleaned) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(() => {
      void phase4Api
        .globalSearch(cleaned)
        .then((res) => setResults(res.data.items))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const handleSelect = (item: GlobalSearchItem) => {
    setOpen(false);
    setQuery("");
    navigate(item.route);
  };

  return (
    <div ref={wrapRef} className="relative w-full max-w-xs xl:max-w-sm">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder="Search IV places, hotels, trips..."
        aria-label="Global search"
        className="w-full rounded-xl border border-slate-200 bg-surface py-1.5 pl-9 pr-14 text-xs text-navy placeholder:text-slate-400 transition-colors focus:border-brand-blue focus:bg-white sm:text-sm"
      />
      {query ? (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            setResults([]);
          }}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : (
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 sm:inline">
          Ctrl K
        </kbd>
      )}

      {open && query.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-96 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-card">
          {loading ? (
            <p className="px-3 py-4 text-center text-xs text-slate-400">Searching CampusIV...</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-slate-500">
              No matches for &ldquo;{query}&rdquo;. Try a city, company, hotel, or &ldquo;register&rdquo;.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {results.map((item) => {
                const Icon = CATEGORY_ICON[item.category] || Compass;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(item)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-surface"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-brand-blue">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-navy">{item.title}</p>
                        <p className="truncate text-[11px] text-slate-500">{item.subtitle}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                        {item.badge}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
