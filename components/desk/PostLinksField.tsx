"use client";

import { useEffect, useState } from "react";
import { api, DeskTitle, DraftLink, Library } from "./api";
import { Poster } from "./shared";
import { useTmdbSearch } from "./useTmdbSearch";
import type { TmdbHit } from "./useTmdbSearch";

type FranchiseLite = { id: string; name: string };

const linkKey = (l: DraftLink) =>
  [l.title_id, l.season_id, l.episode_id, l.franchise_id].map((x) => x ?? "").join("|");

/* Finds what a link points at. The label matches the one the site shows. */
function describe(l: DraftLink, library: Library, franchises: FranchiseLite[]) {
  if (l.franchise_id) {
    const f =
      franchises.find((x) => x.id === l.franchise_id) ??
      library.titles.find((t) => t.franchise?.id === l.franchise_id)?.franchise;
    return f ? { label: f.name, title: null } : null;
  }
  for (const t of library.titles) {
    if (l.title_id === t.id) return { label: t.name, title: t };
    for (const s of t.seasons) {
      if (l.season_id === s.id) return { label: `${t.name} Season ${s.number}`, title: t };
      const e = l.episode_id ? s.episodes.find((x) => x.id === l.episode_id) : undefined;
      if (e) return { label: `${t.name} S${s.number}E${e.number}`, title: t };
    }
  }
  return null;
}

/* The labels of the links marked as spoiled, for the preview's notice. */
export function spoiledLabels(links: DraftLink[], library: Library): string[] {
  return links
    .filter((l) => l.spoilers)
    .map((l) => describe(l, library, [])?.label)
    .filter((s): s is string => Boolean(s));
}

/* What the post is about: any mix of films, shows, seasons, episodes and
   franchises. A show starts as "the whole show" and can be narrowed. */
export function PostLinksField({
  links,
  onChange,
  library,
  onLibraryChanged,
}: {
  links: DraftLink[];
  /** a change to the latest list, not a new list: an import can finish long
      after the render that started it */
  onChange: (change: (links: DraftLink[]) => DraftLink[]) => void;
  library: Library;
  onLibraryChanged: () => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [importing, setImporting] = useState<number | null>(null);
  const [franchises, setFranchises] = useState<FranchiseLite[]>([]);
  const [loaded, setLoaded] = useState(false);
  const tmdb = useTmdbSearch(q);

  // again whenever the library changes: importing a film can make a franchise
  useEffect(() => {
    api<{ franchises: FranchiseLite[] }>("/api/desk/franchises")
      .then((r) => {
        setFranchises(r.franchises);
        setLoaded(true);
      })
      .catch((e) => setNote(e instanceof Error ? e.message : "couldn't load franchises"));
  }, [library]);

  const needle = q.trim().toLowerCase();
  const searching = needle.length >= 2;
  const titles = searching ? library.titles.filter((t) => t.name.toLowerCase().includes(needle)).slice(0, 6) : [];
  const sagas = searching ? franchises.filter((f) => f.name.toLowerCase().includes(needle)).slice(0, 4) : [];
  const hits = tmdb.hits
    .filter((h) => !titles.some((t) => t.kind === h.kind && t.name === h.name && t.year === h.year))
    .slice(0, 6);

  function add(link: DraftLink, name: string) {
    if (links.some((l) => linkKey(l) === linkKey(link))) {
      setNote(
        link.title_id && library.titles.find((t) => t.id === link.title_id)?.kind === "series"
          ? `${name} is already linked — pick an episode on that one first, then add the show again`
          : `${name} is already linked`
      );
      return;
    }
    onChange((now) => (now.some((l) => linkKey(l) === linkKey(link)) ? now : [...now, link]));
    setQ("");
    setNote("");
  }

  async function importHit(hit: TmdbHit) {
    setImporting(hit.tmdbId);
    setNote("");
    try {
      const { title } = await api<{ title: DeskTitle }>("/api/desk/tmdb/import", {
        method: "POST",
        json: { tmdbId: hit.tmdbId, kind: hit.kind },
      });
      await onLibraryChanged();
      add({ title_id: title.id, spoilers: false }, title.name);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "import failed");
    } finally {
      setImporting(null);
    }
  }

  function retarget(index: number, value: string) {
    const [column, id] = value.split(":");
    const next: DraftLink = { [column]: id, spoilers: links[index].spoilers };
    if (links.some((l, i) => i !== index && linkKey(l) === linkKey(next))) {
      setNote("that one is already linked");
      return;
    }
    setNote("");
    onChange((now) => now.map((l, i) => (i === index ? next : l)));
  }

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row between" style={{ flexWrap: "wrap" }}>
        <span className="label" style={{ fontSize: 10 }}>About</span>
        <span className="mono-note" style={{ fontSize: 10 }}>at least one before it can be published</span>
      </div>

      {links.map((l, i) => {
        const found = describe(l, library, franchises);
        const t = found?.title ?? null;
        return (
          <div className="gl row" key={linkKey(l)} style={{ padding: 8, flexWrap: "wrap" }}>
            <Poster url={t?.poster_url ?? null} w={34} />
            <div className="col" style={{ gap: 5, flex: 1, minWidth: 180 }}>
              <span className="row" style={{ gap: 6 }}>
                <b style={{ color: "var(--bright)", fontSize: 14 }}>{t?.name ?? found?.label ?? (loaded ? "no longer in your library" : "loading…")}</b>
                {found && (
                  <span className="chip" style={{ fontSize: 10, padding: "3px 9px" }}>{t?.kind ?? "franchise"}</span>
                )}
              </span>
              {t?.kind === "series" && (
                <select
                  className="input"
                  aria-label={`Which part of ${t.name}`}
                  style={{ padding: "6px 10px", maxWidth: 360 }}
                  value={
                    l.title_id ? `title_id:${l.title_id}` : l.season_id ? `season_id:${l.season_id}` : `episode_id:${l.episode_id}`
                  }
                  onChange={(e) => retarget(i, e.target.value)}
                >
                  <option value={`title_id:${t.id}`}>the whole show</option>
                  {[...t.seasons]
                    .sort((a, b) => a.number - b.number)
                    .map((s) => (
                      <optgroup key={s.id} label={`Season ${s.number}`}>
                        <option value={`season_id:${s.id}`}>Season {s.number}, all of it</option>
                        {[...s.episodes]
                          .sort((a, b) => a.number - b.number)
                          .map((e) => (
                            <option key={e.id} value={`episode_id:${e.id}`}>
                              S{s.number}E{e.number}
                              {e.name ? ` — ${e.name}` : ""}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                </select>
              )}
            </div>
            {/* one unit, so on a phone they wrap together */}
            <span className="row" style={{ marginLeft: "auto" }}>
              <label className="row" style={{ gap: 6, fontSize: 13, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={l.spoilers}
                  onChange={(e) => {
                    const { checked } = e.target;
                    onChange((now) => now.map((x) => (linkKey(x) === linkKey(l) ? { ...x, spoilers: checked } : x)));
                  }}
                  style={{ accentColor: "var(--amber)" }}
                />
                has spoilers
              </label>
              <button
                className="chip"
                style={{ cursor: "pointer", background: "none" }}
                aria-label={`Unlink ${found?.label ?? "this"}`}
                onClick={() => onChange((now) => now.filter((x) => linkKey(x) !== linkKey(l)))}
              >
                ✕
              </button>
            </span>
          </div>
        );
      })}

      <input
        className="input"
        aria-label="Link a film, show or franchise"
        placeholder="link a film, show or franchise…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setNote("");
        }}
      />
      {(note || tmdb.error) && (
        <span className="mono-note" role="alert" style={{ color: "var(--pink)" }}>{note || tmdb.error}</span>
      )}

      {searching && (
        <div className="col" style={{ gap: 5 }}>
          {titles.map((t) => (
            <Result
              key={t.id}
              poster={t.poster_url}
              name={t.name}
              year={t.year}
              kind={t.kind}
              action="link"
              onClick={() => add({ title_id: t.id, spoilers: false }, t.name)}
            />
          ))}
          {sagas.map((f) => (
            <Result
              key={f.id}
              poster={null}
              name={f.name}
              year={null}
              kind="franchise"
              action="link"
              onClick={() => add({ franchise_id: f.id, spoilers: false }, f.name)}
            />
          ))}
          {hits.length > 0 && (
            <span className="mono-note" style={{ fontSize: 10 }}>not in your library yet — linking adds it</span>
          )}
          {hits.map((h) => (
            <Result
              key={`${h.kind}-${h.tmdbId}`}
              poster={h.posterUrl}
              name={h.name}
              year={h.year}
              kind={h.kind}
              action={importing === h.tmdbId ? "adding…" : "add + link"}
              disabled={importing !== null}
              onClick={() => importHit(h)}
            />
          ))}
          {!tmdb.configured && (
            <span className="mono-note" style={{ fontSize: 10 }}>
              only your library is searched — the TMDB key is missing
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function Result({
  poster,
  name,
  year,
  kind,
  action,
  disabled,
  onClick,
}: {
  poster: string | null;
  name: string;
  year: number | null;
  kind: string;
  action: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="gl row"
      style={{ padding: 8, cursor: "pointer", textAlign: "left", width: "100%" }}
      disabled={disabled}
      onClick={onClick}
    >
      <Poster url={poster} w={28} />
      <b style={{ color: "var(--bright)", fontSize: 14 }}>{name}</b>
      <span className="chip" style={{ fontSize: 10, padding: "3px 9px" }}>{kind}</span>
      {year && <span className="mono-note">{year}</span>}
      <span className="mono-note" style={{ marginLeft: "auto", color: "var(--amber)" }}>{action}</span>
    </button>
  );
}
