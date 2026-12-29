"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Score } from "./Score";
import { splitTags } from "@/lib/util";
import type { TagKind } from "@/lib/util";

type Results = {
  franchises: { franchise: { slug: string; name: string }; count: number }[];
  films: TitleHit[];
  series: TitleHit[];
  lenses: { tag: { slug: string; name: string; color: string }; count: number }[];
  posts: {
    id: string;
    href: string;
    title: string;
    coverUrl: string | null;
    links: { label: string; posterUrl: string | null }[];
  }[];
};
type TitleHit = {
  title: { slug: string; name: string; year: number | null; kind: string; poster_url: string | null };
  tags: { id: string; name: string; color: string; kind: TagKind }[];
  score: number | null;
  emoji: string | null;
};

/* Instant as you type · ↑↓ + enter · amber ring = keyboard focus · ESC to close */
export function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [focus, setFocus] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function onInput(value: string) {
    setQ(value);
    if (value.trim().length < 2) setResults(null);
  }

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal });
        if (res.ok) {
          setResults(await res.json());
          setFocus(0);
        }
      } catch {
        /* aborted */
      }
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const flat = useMemo(
    () =>
      results
        ? [
            ...results.franchises.map((f) => `/franchises/${f.franchise.slug}`),
            ...results.films.map((h) => `/films/${h.title.slug}`),
            ...results.series.map((h) => `/series/${h.title.slug}`),
            ...results.lenses.map((l) => `/blog?lens=${l.tag.slug}`),
            ...results.posts.map((p) => p.href),
          ]
        : [],
    [results]
  );

  const go = useCallback(
    (href: string) => {
      onClose();
      router.push(href);
    },
    [onClose, router]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocus((f) => Math.min(f + 1, flat.length - 1));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocus((f) => Math.max(f - 1, 0));
      }
      if (e.key === "Enter" && flat[focus]) go(flat[focus]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flat, focus, go, onClose]);

  const filmsBase = results ? results.franchises.length : 0;
  const seriesBase = results ? filmsBase + results.films.length : 0;
  const lensBase = results ? seriesBase + results.series.length : 0;
  const postBase = results ? lensBase + results.lenses.length : 0;

  const hitProps = (i: number, href: string) => ({
    className: `search-hit${i === focus ? " is-focused" : ""}`,
    onMouseEnter: () => setFocus(i),
    onClick: () => go(href),
    style: { cursor: "pointer" },
  });

  return (
    <div className="overlay" onClick={onClose} role="dialog" aria-label="Search">
      <div className="overlay-panel col" onClick={(e) => e.stopPropagation()}>
        <div
          className="row"
          style={{
            border: "1px solid color-mix(in srgb, var(--amber) 45%, var(--line))",
            borderRadius: 999,
            padding: "12px 18px",
            background: "var(--bg-2)",
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--amber)" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => onInput(e.target.value)}
            placeholder="search films, series, posts, lenses…"
            style={{
              all: "unset",
              flex: 1,
              font: "500 15px var(--sans)",
              color: "var(--bright)",
            }}
          />
          <span className="mono-note" style={{ color: "var(--faint)", fontSize: 12 }}>
            ESC to close
          </span>
        </div>

        {results && (
          <div className="col" style={{ gap: 14, paddingTop: 6 }}>
            {results.franchises.length > 0 && (
              <div className="col" style={{ gap: 4 }}>
                <span className="label" style={{ fontSize: 10 }}>Franchises</span>
                {results.franchises.map((f, i) => (
                  <div key={f.franchise.slug} {...hitProps(i, `/franchises/${f.franchise.slug}`)}>
                    <span
                      style={{
                        width: 26, height: 26, borderRadius: "50%", flex: "none",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        border: "1px solid var(--border)", color: "var(--lav)", fontSize: 11,
                      }}
                    >
                      ◆
                    </span>
                    <b style={{ font: "700 15px var(--display)", color: "var(--bright)" }}>{f.franchise.name}</b>
                    <span className="chip" style={{ marginLeft: "auto" }}>
                      {f.count} review{f.count === 1 ? "" : "s"}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {(["films", "series"] as const).map(
              (group) =>
                results[group].length > 0 && (
                  <div className="col" style={{ gap: 4 }} key={group}>
                    <span className="label" style={{ fontSize: 10 }}>{group}</span>
                    {results[group].map((h, i) => {
                      const idx = (group === "films" ? filmsBase : seriesBase) + i;
                      const href = `/${group === "films" ? "films" : "series"}/${h.title.slug}`;
                      return (
                        <div key={h.title.slug} {...hitProps(idx, href)}>
                          {h.title.poster_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={h.title.poster_url}
                              alt=""
                              style={{ width: 30, height: 44, objectFit: "cover", borderRadius: 8, flex: "none" }}
                            />
                          ) : (
                            <span style={{ width: 30, height: 44, borderRadius: 8, background: "var(--panel-2)", flex: "none" }} />
                          )}
                          <b style={{ font: "700 15px var(--display)", color: "var(--bright)" }}>{h.title.name}</b>
                          {h.title.year && <span className="chip">{h.title.year}</span>}
                          {[...splitTags(h.tags).moods, ...splitTags(h.tags).genres]
                            .slice(0, 2)
                            .map((t) => (
                              <span
                                key={t.id}
                                className={`chip chip--tag${t.kind === "mood" ? " chip--mood" : ""}`}
                                style={{ ["--c" as string]: t.color, fontSize: 11, padding: "2px 9px" }}
                              >
                                {t.name}
                              </span>
                            ))}
                          <Score
                            score={h.score}
                            emoji={h.emoji}
                            variant="pill"
                            style={{ marginLeft: "auto", fontSize: 11 }}
                          />
                        </div>
                      );
                    })}
                  </div>
                )
            )}
            {results.lenses.length > 0 && (
              <div className="col" style={{ gap: 4 }}>
                <span className="label" style={{ fontSize: 10 }}>Lenses</span>
                {results.lenses.map((l, i) => (
                  <div key={l.tag.slug} {...hitProps(lensBase + i, `/blog?lens=${l.tag.slug}`)}>
                    <span className="chip chip--tag" style={{ ["--c" as string]: l.tag.color }}>{l.tag.name}</span>
                    <span className="mono-note" style={{ marginLeft: "auto" }}>
                      {l.count} post{l.count === 1 ? "" : "s"}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {results.posts.length > 0 && (
              <div className="col" style={{ gap: 4 }}>
                <span className="label" style={{ fontSize: 10 }}>Blog</span>
                {results.posts.map((p, i) => {
                  const art = p.coverUrl ?? p.links.find((l) => l.posterUrl)?.posterUrl;
                  return (
                    <div key={p.id} {...hitProps(postBase + i, p.href)}>
                      {art ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={art}
                          alt=""
                          style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 8, flex: "none" }}
                        />
                      ) : (
                        <span style={{ width: 44, height: 44, borderRadius: 8, background: "var(--panel-2)", flex: "none" }} />
                      )}
                      <span className="col" style={{ gap: 2, minWidth: 0 }}>
                        <b style={{ font: "700 15px/1.3 var(--display)", color: "var(--bright)" }}>{p.title}</b>
                        <span className="mono-note" style={{ fontSize: 12 }}>
                          {p.links.map((l) => l.label).join(" · ")}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {flat.length === 0 && (
              <p className="mono-note" style={{ textAlign: "center", padding: "10px 0" }}>
                nothing here matches “{q}”
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
