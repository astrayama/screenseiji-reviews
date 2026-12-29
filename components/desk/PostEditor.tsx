"use client";

import { useEffect, useState } from "react";
import { api, DeskPost, DeskTag, Library } from "./api";
import { uploadImage } from "./images";
import { MarkdownField } from "./MarkdownField";
import { NewTagChip } from "./NewTagChip";
import { PostLinksField, spoiledLabels } from "./PostLinksField";
import { SendPost } from "./SendPost";
import { keepUnsaved, settleUnsaved } from "./unsaved";
import type { PostForm } from "./unsaved";
import { renderMarkdown } from "@/lib/markdown";
import { isLive, spoilerLine } from "@/lib/postRules";

function toForm(p: DeskPost | null): PostForm {
  return {
    title: p?.title ?? "",
    summary: p?.summary ?? "",
    body: p?.body ?? "",
    cover_url: p?.cover_url ?? "",
    cover_alt: p?.cover_alt ?? "",
    links: [...(p?.links ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ title_id, season_id, episode_id, franchise_id, spoilers }) => ({
        title_id, season_id, episode_id, franchise_id, spoilers,
      })),
    tag_ids: p?.tags.map((t) => t.tag_id) ?? [],
    publish_at: toLocalInput(p?.publish_at ?? null),
  };
}

/* A datetime-local box reads as local time, so an ISO string can't go in raw. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const DONE: Record<string, string> = {
  publish: "published ✦",
  schedule: "scheduled",
  unpublish: "back to draft",
};

export function PostEditor({
  initial,
  restored,
  library,
  tags,
  onDirty,
  onSaved,
  onDeleted,
  onChanged,
}: {
  initial: DeskPost | null;
  /** writing that was never saved, picked up from last time */
  restored: PostForm | null;
  library: Library;
  tags: DeskTag[];
  onDirty: (dirty: boolean) => void;
  onSaved: (post: DeskPost) => void;
  onDeleted: () => void;
  onChanged: () => Promise<void>;
}) {
  const [post, setPost] = useState(initial);
  const [form, setForm] = useState(() => restored ?? toForm(initial));
  // what the server has, to tell saved from unsaved
  const [baseline, setBaseline] = useState(() => JSON.stringify(toForm(initial)));
  const [status, setStatus] = useState<{ text: string; bad?: boolean; unsaved?: boolean } | null>(
    restored ? { text: "picked up where you left off — not saved yet", unsaved: true } : null
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const dirty = JSON.stringify(form) !== baseline;
  const live = post !== null && isLive(post);
  const busy = saving || uploading || coverBusy;
  const lenses = tags.filter((t) => t.kind === "lens");

  const scheduled = post?.status === "scheduled" && !live;

  const set = (patch: Partial<PostForm>) => setForm((f) => ({ ...f, ...patch }));

  const postId = post?.id ?? null;
  useEffect(() => {
    keepUnsaved(dirty ? { id: postId, form } : null);
  }, [dirty, form, postId]);

  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, onDirty]);

  async function save(action?: "publish" | "schedule" | "unpublish") {
    setSaving(true);
    setStatus(null);
    const sent = form;
    try {
      const { post: saved } = await api<{ post: DeskPost }>("/api/desk/posts", {
        method: post ? "PATCH" : "POST",
        json: {
          ...sent,
          ...(post ? { id: post.id } : {}),
          ...(action ? { action } : {}),
          publish_at: sent.publish_at ? new Date(sent.publish_at).toISOString() : null,
        },
      });
      settleUnsaved(postId, sent, saved.id);
      setPost(saved);
      setBaseline(JSON.stringify(sent));
      setStatus({ text: action ? DONE[action] : live ? "updated ✦" : "saved" });
      onSaved(saved);
      await onChanged();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "save failed", bad: true });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!post || !confirm(`Delete "${post.title || "this draft"}"? This can't be undone.`)) return;
    try {
      await api(`/api/desk/posts?id=${post.id}`, { method: "DELETE" });
      onDeleted();
      await onChanged();
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "couldn't delete it", bad: true });
    }
  }

  async function setCover(file: File | undefined) {
    if (!file) return;
    setCoverBusy(true);
    setStatus(null);
    try {
      set({ cover_url: await uploadImage(file) });
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "upload failed", bad: true });
    } finally {
      setCoverBusy(false);
    }
  }

  const spoilers = spoilerLine(spoiledLabels(form.links, library));

  return (
    <section className="col" style={{ gap: 18 }}>
      <div className="row between">
        <span className="label label--amber">{post ? "Editing" : "New post"}</span>
        <span className="chip">{live ? "live" : (post?.status ?? "not saved yet")}</span>
      </div>

      <input
        className="input"
        aria-label="Title"
        placeholder="title"
        value={form.title}
        onChange={(e) => set({ title: e.target.value })}
        style={{ font: "800 22px var(--display)" }}
      />
      <div className="col" style={{ gap: 6 }}>
        <span className="label" style={{ fontSize: 10 }}>Summary (one line — shown on cards and in search results)</span>
        <input
          className="input"
          aria-label="Summary"
          value={form.summary}
          onChange={(e) => set({ summary: e.target.value })}
        />
      </div>

      <PostLinksField
        links={form.links}
        onChange={(change) => setForm((f) => ({ ...f, links: change(f.links) }))}
        library={library}
        onLibraryChanged={onChanged}
      />

      <div className="col" style={{ gap: 6 }}>
        <span className="label" style={{ fontSize: 10 }}>Lenses</span>
        <div className="row" style={{ flexWrap: "wrap", gap: 5 }}>
          {lenses.map((t) => {
            const on = form.tag_ids.includes(t.id);
            return (
              <button
                key={t.id}
                className={`chip chip--tag${on ? " is-active" : ""}`}
                aria-pressed={on}
                style={{
                  ["--c" as string]: t.color,
                  cursor: "pointer",
                  background: on ? `color-mix(in srgb, ${t.color} 25%, transparent)` : "none",
                }}
                onClick={() =>
                  set({ tag_ids: on ? form.tag_ids.filter((id) => id !== t.id) : [...form.tag_ids, t.id] })
                }
              >
                {t.name} {on ? "✓" : ""}
              </button>
            );
          })}
          <NewTagChip
            kind="lens"
            existing={tags}
            onCreated={async (tag) => {
              setForm((f) => ({ ...f, tag_ids: [...f.tag_ids, tag.id] }));
              await onChanged();
            }}
          />
        </div>
      </div>

      <div className="col" style={{ gap: 6 }}>
        <span className="label" style={{ fontSize: 10 }}>Cover (optional — without one, cards show the posters)</span>
        <div className="row" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
          {form.cover_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={form.cover_url}
              alt=""
              style={{ width: 160, aspectRatio: "16/9", objectFit: "cover", borderRadius: 10 }}
            />
          )}
          <div className="col" style={{ gap: 6, flex: 1, minWidth: 200 }}>
            <div className="row" style={{ gap: 6 }}>
              <label className="chip" style={{ cursor: "pointer" }}>
                {coverBusy ? "uploading…" : form.cover_url ? "change cover" : "＋ cover"}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    setCover(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {form.cover_url && (
                <button
                  className="chip"
                  style={{ cursor: "pointer", background: "none" }}
                  onClick={() => set({ cover_url: "", cover_alt: "" })}
                >
                  remove
                </button>
              )}
            </div>
            {form.cover_url && (
              <input
                className="input"
                aria-label="Cover description"
                placeholder="describe it for readers who can't see it"
                value={form.cover_alt}
                onChange={(e) => set({ cover_alt: e.target.value })}
              />
            )}
          </div>
        </div>
      </div>

      <div className="col" style={{ gap: 6 }}>
        <span className="label" style={{ fontSize: 10 }}>The post — markdown</span>
        <MarkdownField
          value={form.body}
          onChange={(next) =>
            setForm((f) => ({ ...f, body: typeof next === "function" ? next(f.body) : next }))
          }
          onBusy={setUploading}
        />
      </div>

      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        {live ? (
          <button className="btn btn--amber" onClick={() => save()} disabled={busy || !dirty}>Update</button>
        ) : (
          <>
            <button className="btn btn--amber" onClick={() => save("publish")} disabled={busy}>
              {scheduled ? "Publish now" : "Publish"}
            </button>
            {/* a scheduled post saves its date along with its words */}
            {!scheduled && (
              <button className="btn btn--ghost" onClick={() => save()} disabled={busy}>Save draft</button>
            )}
          </>
        )}
        <button className="btn btn--ghost" onClick={() => setPreviewOpen((o) => !o)}>
          {previewOpen ? "Hide preview" : "Preview"}
        </button>
        {!live && (
          <span className="row" style={{ gap: 5 }}>
            <input
              className="input"
              type="datetime-local"
              aria-label="Publish at"
              value={form.publish_at}
              onChange={(e) => set({ publish_at: e.target.value })}
              style={{ width: 200, padding: "6px 10px" }}
            />
            <button className="btn btn--ghost" onClick={() => save("schedule")} disabled={busy || !form.publish_at}>
              {scheduled ? "Save" : "Schedule"}
            </button>
          </span>
        )}
        {post && post.status !== "draft" && (
          <button className="btn btn--ghost" onClick={() => save("unpublish")} disabled={busy}>Unpublish</button>
        )}
        {post && (
          <button className="btn btn--ghost" style={{ color: "var(--pink)" }} onClick={remove} disabled={busy}>
            Delete
          </button>
        )}
      </div>
      <div className="row" style={{ minHeight: 20 }} role="status">
        {/* "saved" stops being true at the next keystroke */}
        {status && (status.bad || status.unsaved || !dirty) ? (
          <span className="mono-note" style={{ color: status.bad ? "var(--pink)" : "var(--amber)" }}>{status.text}</span>
        ) : (
          dirty && <span className="mono-note">unsaved changes</span>
        )}
        {live && post && (
          <a className="mono-note" href={`/blog/${post.slug}`} target="_blank" style={{ textDecoration: "underline" }}>
            view live →
          </a>
        )}
      </div>

      {previewOpen && (
        <div className="gl col" style={{ padding: 22, gap: 14 }}>
          <span className="label" style={{ fontSize: 10 }}>Preview</span>
          <h2 className="ttl" style={{ fontSize: 32 }}>{form.title || "Untitled"}</h2>
          {form.summary && <p style={{ margin: 0, fontSize: 17 }}>{form.summary}</p>}
          {form.cover_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="post-cover" src={form.cover_url} alt={form.cover_alt} />
          )}
          {spoilers && <p className="spoiler-note">{spoilers}</p>}
          <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(form.body || "_nothing yet_") }} />
        </div>
      )}

      {live && post && <SendPost key={post.id} post={post} dirty={dirty} spoilers={spoilers} onSent={setPost} />}
    </section>
  );
}
