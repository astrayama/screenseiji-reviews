import { NextRequest, NextResponse } from "next/server";
import { requireDesk, jsonError } from "@/lib/deskAuth";
import { isLive } from "@/lib/postRules";
import { adminDb } from "@/lib/supabase";
import { slugify } from "@/lib/util";

const TARGETS = ["title_id", "season_id", "episode_id", "franchise_id"] as const;
type Target = (typeof TARGETS)[number];
type LinkInput = Partial<Record<Target, string | null>> & { spoilers?: boolean };

type Body = {
  id?: string;
  action?: string;
  title?: string;
  summary?: string | null;
  body?: string | null;
  cover_url?: string | null;
  cover_alt?: string | null;
  publish_at?: string | null;
  links?: LinkInput[];
  tag_ids?: string[];
};

type Row = {
  id: string;
  slug: string;
  title: string;
  body: string | null;
  status: string;
  publish_at: string | null;
  published_at: string | null;
};

export async function GET(req: NextRequest) {
  const denied = await requireDesk();
  if (denied) return denied;
  const db = adminDb();
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const { data, error } = await db
      .from("posts")
      .select("*, links:post_links(*), tags:post_tags(tag_id), dispatches(sent_at, recipient_count)")
      .eq("id", id)
      .single();
    if (error) return jsonError(error.message, 404);
    return NextResponse.json({ post: data });
  }
  const [{ data, error }, { data: likes }] = await Promise.all([
    db
      .from("posts")
      .select("id, slug, title, status, publish_at, published_at, updated_at, tags:post_tags(tag_id)")
      .order("updated_at", { ascending: false }),
    db.from("post_like_counts").select("post_id, likes"),
  ]);
  if (error) return jsonError(error.message, 500);
  const likesById = new Map((likes ?? []).map((l) => [l.post_id, l.likes]));
  return NextResponse.json({ posts: (data ?? []).map((p) => ({ ...p, likes: likesById.get(p.id) ?? 0 })) });
}

/* POST makes a post, PATCH changes one. Both take the whole form. */
export async function POST(req: NextRequest) {
  return save(req, false);
}

export async function PATCH(req: NextRequest) {
  return save(req, true);
}

export async function DELETE(req: NextRequest) {
  const denied = await requireDesk();
  if (denied) return denied;
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return jsonError("id required");
  const { error } = await adminDb().from("posts").delete().eq("id", id);
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ ok: true });
}

async function save(req: NextRequest, existing: boolean) {
  const denied = await requireDesk();
  if (denied) return denied;
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return jsonError("bad request");
  }
  if (existing && !body.id) return jsonError("id required");

  const links = body.links ?? [];
  if (links.some((l) => TARGETS.filter((t) => l[t]).length !== 1)) {
    return jsonError("each link needs exactly one film, show, season, episode or franchise");
  }

  const db = adminDb();
  let before: Row | null = null;
  if (existing) {
    const { data, error } = await db
      .from("posts")
      .select("id, slug, title, body, status, publish_at, published_at")
      .eq("id", body.id!)
      .maybeSingle();
    if (error) return jsonError(error.message, 500);
    if (!data) return jsonError("that post was deleted", 404);
    before = data as Row;
  }

  const title = (body.title ?? "").trim();
  const patch: Record<string, unknown> = {
    title,
    summary: body.summary?.trim() || null,
    body: body.body || null,
    cover_url: body.cover_url || null,
    cover_alt: body.cover_alt?.trim() || null,
  };

  const now = new Date();
  if (body.action === "publish") {
    patch.status = "published";
    patch.published_at = now.toISOString();
    patch.publish_at = null;
  } else if (body.action === "schedule") {
    const at = body.publish_at ? new Date(body.publish_at) : null;
    if (!at || Number.isNaN(at.getTime())) return jsonError("pick a date and time to schedule it");
    patch.status = "scheduled";
    patch.publish_at = at.toISOString();
  } else if (body.action === "unpublish") {
    patch.status = "draft";
    patch.publish_at = null;
    // a scheduled post that already went live has been shared under this slug
    if (before?.status === "scheduled" && isLive(before, now)) patch.published_at = before.publish_at;
  }

  // Checked against where the post will end up, so saving can't strip a live
  // post of the things publishing required.
  const status = (patch.status as string | undefined) ?? before?.status ?? "draft";
  if (status !== "draft") {
    if (!title) return jsonError("give it a title before it goes live");
    if (!(body.body ?? "").trim()) return jsonError("write something before it goes live");
    if (!links.length) return jsonError("link it to at least one film, show, episode or franchise first");
  }

  // The address follows the title until the post first goes live, then
  // freezes, so a shared link survives a retitle.
  const everLive = before !== null && (before.published_at !== null || isLive(before, now));
  if (!before || (!everLive && title !== before.title)) {
    patch.slug = await freeSlug(slugify(title), before?.id ?? null);
  }

  // The post's own row goes last, because that's what makes it public: if
  // anything before it fails, nothing readers can see has changed. A new post
  // needs a row for its links to hang off, so it starts as a blank draft.
  let id = before?.id;
  if (!id) {
    const { data, error } = await db.from("posts").insert({ title, slug: patch.slug }).select("id").single();
    if (error) return jsonError(error.message, 500);
    id = data.id as string;
  }
  const failed =
    (await setLinks(id, links)) ??
    (await setLenses(id, body.tag_ids ?? [])) ??
    (await db.from("posts").update(patch).eq("id", id)).error?.message;
  if (failed) {
    // don't leave a half-made post behind for the retry to duplicate
    if (!before) await db.from("posts").delete().eq("id", id);
    return jsonError(failed, 500);
  }

  const { data: post, error: readError } = await db
    .from("posts")
    .select("*, links:post_links(*), tags:post_tags(tag_id), dispatches(sent_at, recipient_count)")
    .eq("id", id)
    .single();
  if (readError) return jsonError(readError.message, 500);
  return NextResponse.json({ post });
}

async function freeSlug(base: string, ownId: string | null): Promise<string> {
  const { data } = await adminDb().from("posts").select("id, slug").like("slug", `${base}%`);
  const taken = new Set((data ?? []).filter((p) => p.id !== ownId).map((p) => p.slug));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/* Both of these write the new rows before removing the old, so a failure
   half way leaves too many rather than none. They answer with an error
   message, or null when it worked. */
async function setLinks(postId: string, links: LinkInput[]): Promise<string | null> {
  const db = adminDb();
  const rows = new Map<string, Record<string, unknown>>();
  links.forEach((l, i) => {
    const target = Object.fromEntries(TARGETS.map((t) => [t, l[t] || null]));
    // the same thing twice is one link — two in one write would be an error
    const key = TARGETS.map((t) => target[t] ?? "").join("|");
    if (!rows.has(key)) rows.set(key, { post_id: postId, ...target, spoilers: Boolean(l.spoilers), sort_order: i });
  });

  let keep: string[] = [];
  if (rows.size) {
    const { data, error } = await db
      .from("post_links")
      .upsert([...rows.values()], { onConflict: ["post_id", ...TARGETS].join(",") })
      .select("id");
    if (error) {
      return error.code === "23503"
        ? "something this post links to is no longer in your library — take it off the list and save again"
        : error.message;
    }
    keep = data.map((r) => r.id);
  }
  let stale = db.from("post_links").delete().eq("post_id", postId);
  if (keep.length) stale = stale.not("id", "in", `(${keep.join(",")})`);
  const { error } = await stale;
  return error?.message ?? null;
}

async function setLenses(postId: string, tagIds: string[]): Promise<string | null> {
  const db = adminDb();
  // moods and genres describe titles; only lenses go on a post
  const { data: lenses, error: le } = tagIds.length
    ? await db.from("tags").select("id").eq("kind", "lens").in("id", tagIds)
    : { data: [], error: null };
  if (le) return le.message;
  const keep = (lenses ?? []).map((t) => t.id as string);
  if (keep.length) {
    const { error } = await db.from("post_tags").upsert(keep.map((tag_id) => ({ post_id: postId, tag_id })));
    if (error) return error.message;
  }
  let stale = db.from("post_tags").delete().eq("post_id", postId);
  if (keep.length) stale = stale.not("tag_id", "in", `(${keep.join(",")})`);
  const { error } = await stale;
  return error?.message ?? null;
}
