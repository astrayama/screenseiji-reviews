"use client";

import { useEffect, useRef, useState } from "react";
import { api, DeskPost, DeskPostLite, DeskTag, Library } from "./api";
import { PostEditor } from "./PostEditor";
import { keepUnsaved, readUnsaved } from "./unsaved";
import type { PostForm } from "./unsaved";
import { isLive } from "@/lib/postRules";

/* The Blog tab: every post down the side, one open in the middle. */
export function BlogPanel({
  posts,
  loadError,
  library,
  tags,
  onChanged,
}: {
  posts: DeskPostLite[];
  loadError: string;
  library: Library;
  tags: DeskTag[];
  onChanged: () => Promise<void>;
}) {
  // `session` keys the editor rather than the post's id, so a new post's first
  // save doesn't remount it and lose what was typed in the meantime
  const [open, setOpen] = useState<{ session: number; post: DeskPost | null; restored: PostForm | null } | null>(null);
  const [error, setError] = useState("");
  const dirty = useRef(false);
  // the last post asked for: a slower answer to an earlier click is ignored
  const wanted = useRef<string | null>(null);

  function show(post: DeskPost | null, restored: PostForm | null = null) {
    dirty.current = false;
    if (!restored) keepUnsaved(null);
    setOpen((o) => ({ session: (o?.session ?? 0) + 1, post, restored }));
  }

  // writing left unsaved last time comes back before anything else can open
  useEffect(() => {
    const kept = readUnsaved();
    if (!kept) return;
    let gone = false;
    const load = kept.id
      ? api<{ post: DeskPost }>(`/api/desk/posts?id=${kept.id}`).then((r) => r.post)
      : Promise.resolve(null);
    load
      .then((post) => !gone && show(post, kept.form))
      .catch(() => {
        if (gone) return;
        setError("the post this writing belongs to wouldn't load, so here it is as a new one");
        show(null, kept.form);
      });
    return () => {
      gone = true;
    };
  }, []);

  const mayLeave = () => !dirty.current || confirm("Leave this post? What you haven't saved will be lost.");

  async function openPost(id: string) {
    if (open?.post?.id === id) return;
    setError("");
    wanted.current = id;
    try {
      const { post } = await api<{ post: DeskPost }>(`/api/desk/posts?id=${id}`);
      // asked once it's ready to show, so words typed while it loaded count
      if (wanted.current === id && mayLeave()) show(post);
    } catch (e) {
      setError(e instanceof Error ? e.message : "couldn't open that post");
    }
  }

  function startNew() {
    wanted.current = null;
    if (mayLeave()) show(null);
  }

  const live = posts.filter((p) => isLive(p));
  const waiting = posts.filter((p) => !isLive(p));

  return (
    <div className="desk-grid">
      <div className="col" style={{ gap: 14, minWidth: 0 }}>
        {(loadError || error) && (
          <p className="mono-note" role="alert" style={{ color: "var(--pink)", margin: 0 }}>{loadError || error}</p>
        )}
        {open ? (
          <PostEditor
            key={open.session}
            initial={open.post}
            restored={open.restored}
            library={library}
            tags={tags}
            onDirty={(d) => {
              dirty.current = d;
            }}
            // a save can finish after another post was opened
            onSaved={(post) => setOpen((o) => (o?.session === open.session ? { ...o, post } : o))}
            onDeleted={() => {
              dirty.current = false;
              keepUnsaved(null);
              setOpen((o) => (o?.session === open.session ? null : o));
            }}
            onChanged={onChanged}
          />
        ) : (
          <div className="empty col" style={{ gap: 12, alignItems: "center" }}>
            <p className="ttl" style={{ margin: 0 }}>{posts.length ? "Pick a post, or start one." : "No posts yet."}</p>
            <button className="btn btn--amber" onClick={startNew}>New post</button>
          </div>
        )}
      </div>

      <aside className="col" style={{ gap: 14 }}>
        {open && (
          <button className="btn" style={{ justifyContent: "center" }} onClick={startNew}>
            ＋ New post
          </button>
        )}
        {(
          [
            ["Drafts + scheduled", waiting, "no drafts waiting"],
            ["Published", live, "nothing published yet"],
          ] as const
        ).map(([label, group, empty]) => (
          <div className="gl col" key={label} style={{ padding: 12, gap: 8 }}>
            <span className="label" style={{ fontSize: 10 }}>{label}</span>
            {group.length ? (
              group.map((p) => (
                <button
                  key={p.id}
                  style={{ all: "unset", cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8 }}
                  aria-current={open?.post?.id === p.id}
                  onClick={() => openPost(p.id)}
                >
                  <span
                    style={{
                      fontSize: 12.5,
                      color: open?.post?.id === p.id ? "var(--amber)" : "var(--bright)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.title || "Untitled draft"}
                  </span>
                  <span className="mono-note" style={{ fontSize: 10.5, flex: "none" }}>
                    {isLive(p) ? (p.likes ? `♡ ${p.likes}` : "") : p.status}
                  </span>
                </button>
              ))
            ) : (
              <span className="mono-note" style={{ fontSize: 10.5 }}>{empty}</span>
            )}
          </div>
        ))}
      </aside>
    </div>
  );
}
