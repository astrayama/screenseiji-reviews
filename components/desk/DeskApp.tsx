"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, Library, DeskTag, DeskPostLite, Category } from "./api";
import { WritePanel } from "./WritePanel";
import { BlogPanel } from "./BlogPanel";
import { LibraryPanel } from "./LibraryPanel";
import { TagsPanel } from "./TagsPanel";
import { RailPanel } from "./RailPanel";
import { ListsPanel } from "./ListsPanel";
import { AudiencePanel } from "./AudiencePanel";
import { SettingsPanel } from "./SettingsPanel";

const TABS = ["Write", "Blog", "Library", "Tags", "Rail", "Lists", "Audience", "Settings"] as const;
export type DeskTab = (typeof TABS)[number];

export function DeskApp() {
  const [tab, setTab] = useState<DeskTab>("Write");
  const [library, setLibrary] = useState<Library | null>(null);
  const [tags, setTags] = useState<DeskTag[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [posts, setPosts] = useState<DeskPostLite[]>([]);
  const [postsError, setPostsError] = useState("");
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const [lib, tg, cat, blog] = await Promise.all([
        api<Library>("/api/desk/titles"),
        api<{ tags: DeskTag[] }>("/api/desk/tags"),
        api<{ categories: Category[] }>("/api/desk/categories"),
        // trouble with the blog shouldn't lock you out of the reviews
        api<{ posts: DeskPostLite[] }>("/api/desk/posts").then(
          (r) => ({ posts: r.posts, error: "" }),
          (e) => ({ posts: null, error: e instanceof Error ? e.message : "couldn't load your posts" })
        ),
      ]);
      setLibrary(lib);
      setTags(tg.tags);
      setCategories(cat.categories);
      if (blog.posts) setPosts(blog.posts);
      setPostsError(blog.error);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "couldn't load the desk");
    }
  }, []);

  useEffect(() => {
    (async () => {
      await reload();
    })();
  }, [reload]);

  // An open Desk keeps the code it was loaded with, so a fix that's already
  // live can stay hidden behind an old tab. Notice a newer deploy and offer a
  // reload (never force one — there may be unsaved writing).
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    let loadedWith: string | null | undefined;
    async function check() {
      try {
        const { version } = await api<{ version: string | null }>("/api/desk/version");
        if (loadedWith === undefined) loadedWith = version;
        else if (loadedWith && version && version !== loadedWith) setOutdated(true);
      } catch {
        // offline or signed out — try again next time
      }
    }
    function onVisible() {
      if (document.visibilityState === "visible") check();
    }
    check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, 5 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, []);

  // Once opened, the Blog tab stays mounted behind the others: a long post
  // shouldn't vanish because you went to look something up in the Library.
  const [blogOpened, setBlogOpened] = useState(false);

  const router = useRouter();
  async function logout() {
    await fetch("/api/desk/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <div className="wrap col" style={{ gap: 18, maxWidth: 1100 }}>
      <div
        className="row between"
        style={{
          background: "rgba(255,217,168,.12)",
          border: "1px solid rgba(255,217,168,.4)",
          borderRadius: 10,
          padding: "9px 16px",
        }}
      >
        <span className="label label--amber" style={{ letterSpacing: 2 }}>▣ Sage Desk — private</span>
        <div className="row">
          <span className="mono-note" style={{ color: "#c9a88a", fontSize: 10 }}>password gate · noindex</span>
          <button className="chip" style={{ cursor: "pointer", background: "none" }} onClick={logout}>
            leave
          </button>
        </div>
      </div>

      <nav className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <button
            key={t}
            className={t === tab ? "chip chip--solid" : "chip"}
            style={{ cursor: "pointer", background: t === tab ? undefined : "none" }}
            onClick={() => {
              setTab(t);
              if (t === "Blog") setBlogOpened(true);
            }}
          >
            {t}
          </button>
        ))}
      </nav>

      {outdated && (
        <p className="mono-note" style={{ color: "var(--amber)" }}>
          the Desk has been updated since you opened it — save what you&apos;re writing, then{" "}
          <button className="chip" style={{ cursor: "pointer" }} onClick={() => window.location.reload()}>
            reload
          </button>
        </p>
      )}

      {error && (
        <p className="mono-note" style={{ color: "var(--pink)" }}>
          {error} — <button className="chip" style={{ cursor: "pointer" }} onClick={reload}>retry</button>
        </p>
      )}

      {!library && !error && <p className="mono-note">loading the desk…</p>}

      {library && (
        <>
          {tab === "Write" && (
            <WritePanel library={library} tags={tags} categories={categories} onChanged={reload} />
          )}
          {blogOpened && (
            <div style={{ display: tab === "Blog" ? undefined : "none" }}>
              <BlogPanel posts={posts} loadError={postsError} library={library} tags={tags} onChanged={reload} />
            </div>
          )}
          {tab === "Library" && <LibraryPanel library={library} onChanged={reload} />}
          {tab === "Tags" && (
            <TagsPanel
              tags={tags}
              categories={categories}
              usedTagIds={
                new Set([...library.titleTags, ...posts.flatMap((p) => p.tags)].map((x) => x.tag_id))
              }
              onChanged={reload}
            />
          )}
          {tab === "Rail" && <RailPanel library={library} />}
          {tab === "Lists" && <ListsPanel library={library} />}
          {tab === "Audience" && <AudiencePanel />}
          {tab === "Settings" && <SettingsPanel />}
        </>
      )}
    </div>
  );
}
