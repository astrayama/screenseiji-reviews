"use client";

import type { DraftLink } from "./api";

/* What's in the post editor. `publish_at` is as the date box has it. */
export type PostForm = {
  title: string;
  summary: string;
  body: string;
  cover_url: string;
  cover_alt: string;
  links: DraftLink[];
  tag_ids: string[];
  publish_at: string;
};

/* The unsaved post, copied to this browser as it's typed. Leaving by a menu
   link, the back button or a crash gives no chance to ask "are you sure?", so
   the Blog tab picks it back up next time instead. One is enough: only one
   post is open at once, and an unsaved one always reopens first. */
export type Unsaved = { id: string | null; form: PostForm };

const KEY = "desk:unsaved-post";

export function readUnsaved(): Unsaved | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Unsaved | null;
    return kept && typeof kept.form?.body === "string" && Array.isArray(kept.form.links) ? kept : null;
  } catch {
    return null;
  }
}

export function keepUnsaved(unsaved: Unsaved | null) {
  try {
    if (unsaved) localStorage.setItem(KEY, JSON.stringify(unsaved));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage full or blocked: the editor still works, just without a copy */
  }
}

/* A save finished, perhaps after the editor was left: the copy is either
   what was just saved, or newer words that now belong to a post with an id. */
export function settleUnsaved(was: string | null, saved: PostForm, id: string) {
  const kept = readUnsaved();
  if (!kept || kept.id !== was) return;
  keepUnsaved(JSON.stringify(kept.form) === JSON.stringify(saved) ? null : { ...kept, id });
}
