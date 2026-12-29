"use client";

import { useEffect, useState } from "react";
import { api, DeskPost } from "./api";
import { escapeAlt } from "@/lib/markdownEdit";
import { fmtDate } from "@/lib/util";

/* Email a live post to subscribers. Starts as a short note with a link;
   everything in it can be changed before it goes. */
export function SendPost({
  post,
  dirty,
  spoilers,
  onSent,
}: {
  post: DeskPost;
  dirty: boolean;
  spoilers: string | null;
  onSent: (post: DeskPost) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [subject, setSubject] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    api<{ subscribers: { unsubscribed_at: string | null }[] }>("/api/desk/subscribers")
      .then((r) => setActive(r.subscribers.filter((s) => !s.unsubscribed_at).length))
      .catch((e) => setStatus({ text: e instanceof Error ? e.message : "couldn't count subscribers", bad: true }));
  }, [open]);

  const link = `[Read it on Screen Sage →](${window.location.origin}/blog/${post.slug})`;
  const cover = post.cover_url ? `![${escapeAlt(post.cover_alt ?? "")}](${post.cover_url})` : null;
  const compose = (...parts: (string | null)[]) => parts.filter(Boolean).join("\n\n");
  const note = compose(cover, post.summary, link);
  const whole = compose(cover, spoilers && `_${spoilers}_`, post.body, link);

  const sends = [...post.dispatches].sort((a, b) => b.sent_at.localeCompare(a.sent_at));
  const last = sends[0];

  async function send() {
    const people = `${active} subscriber${active === 1 ? "" : "s"}`;
    const again = last ? `You already sent this post on ${fmtDate(last.sent_at)}. ` : "";
    if (!confirm(`${again}Send "${subject.trim()}" to ${people}?`)) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await api<{ sent: number; failed: string | null; unrecorded: boolean }>("/api/desk/dispatch", {
        method: "POST",
        json: { subject, markdown, post_id: post.id, again: Boolean(last) },
      });
      setStatus({
        text:
          `sent to ${res.sent} ✦` +
          (res.failed ? ` — some failed: ${res.failed}` : "") +
          (res.unrecorded ? " — but the Desk couldn't note it down, so don't send it again" : ""),
        bad: Boolean(res.failed || res.unrecorded),
      });
      onSent({
        ...post,
        dispatches: [...post.dispatches, { sent_at: new Date().toISOString(), recipient_count: res.sent }],
      });
    } catch (e) {
      setStatus({ text: e instanceof Error ? e.message : "sending failed", bad: true });
      // it may have gone out all the same, so see what the server has on record
      api<{ post: DeskPost }>(`/api/desk/posts?id=${post.id}`)
        .then((r) => onSent({ ...post, dispatches: r.post.dispatches }))
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="gl col" style={{ padding: 16, gap: 10 }}>
      <div className="row between" style={{ flexWrap: "wrap" }}>
        <span className="col" style={{ gap: 3 }}>
          <span className="label" style={{ fontSize: 10 }}>Newsletter</span>
          <span className="mono-note">
            {last
              ? `last sent ${fmtDate(last.sent_at)} to ${last.recipient_count}`
              : "not sent to subscribers yet"}
          </span>
        </span>
        <button
          className="btn btn--ghost"
          onClick={() => {
            if (!open) {
              setSubject(post.title);
              setMarkdown(note);
              setStatus(null);
            }
            setOpen(!open);
          }}
        >
          {open ? "Close" : "Send to subscribers"}
        </button>
      </div>

      {open && (
        <>
          {dirty && (
            <p className="mono-note" style={{ margin: 0, color: "var(--pink)" }}>
              this post has unsaved changes — update it first so the email matches
            </p>
          )}
          <input className="input" aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <div className="row" style={{ gap: 5 }}>
            <button className="chip" style={{ cursor: "pointer", background: "none" }} onClick={() => setMarkdown(note)}>
              summary + link
            </button>
            <button className="chip" style={{ cursor: "pointer", background: "none" }} onClick={() => setMarkdown(whole)}>
              the whole post
            </button>
          </div>
          <textarea
            className="input"
            rows={8}
            aria-label="Email body"
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
          />
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button
              className="btn btn--amber"
              onClick={send}
              disabled={busy || dirty || !active || !subject.trim() || !markdown.trim()}
            >
              {busy ? "sending…" : active === null ? "…" : `Send to ${active}`}
            </button>
            {active === 0 && <span className="mono-note">nobody has subscribed yet</span>}
          </div>
        </>
      )}
      {status && (
        <span className="mono-note" role="status" style={{ color: status.bad ? "var(--pink)" : "var(--amber)" }}>
          {status.text}
        </span>
      )}
    </div>
  );
}
