"use client";

import { useEffect, useState } from "react";

export type TmdbHit = {
  tmdbId: number;
  kind: "film" | "series";
  name: string;
  year: number | null;
  posterUrl: string | null;
  overview: string;
};

/* Searches TMDB as you type. Hits stay up while a search is being refined,
   but not once the words have changed to something else. */
export function useTmdbSearch(q: string) {
  const query = q.trim();
  const [found, setFound] = useState<{ query: string; hits: TmdbHit[] }>({ query: "", hits: [] });
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (query.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/desk/tmdb/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal });
        const body = await res.json();
        if (res.ok) {
          setConfigured(body.configured !== false);
          setFound({ query, hits: body.hits ?? [] });
          setError("");
        } else setError(body.error ?? "search failed");
      } catch {
        /* aborted */
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  const current = query.length >= 2 && found.query.slice(0, 2) === query.slice(0, 2);
  return { hits: current ? found.hits : [], configured, error: query.length >= 2 ? error : "" };
}
