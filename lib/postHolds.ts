import { adminDb } from "@/lib/supabase";

/* Deleting something from the library also deletes the links to it. For a post
   readers can see, or are about to, that would quietly drop its spoiler
   notice and maybe leave it about nothing, so the delete is refused instead.
   Answers with what to tell the writer, or null when nothing's in the way. */
export async function heldByPosts(kind: "title" | "season" | "franchise", id: string): Promise<string | null> {
  const db = adminDb();
  // deleting a show takes its seasons and episodes too
  const seasonIds =
    kind === "title"
      ? ((await db.from("seasons").select("id").eq("title_id", id)).data ?? []).map((s) => s.id as string)
      : kind === "season"
        ? [id]
        : [];
  const episodeIds = seasonIds.length
    ? ((await db.from("episodes").select("id").in("season_id", seasonIds)).data ?? []).map((e) => e.id as string)
    : [];

  const lookups = [
    ...(kind === "season" ? [] : [{ column: `${kind}_id`, ids: [id] }]),
    { column: "season_id", ids: seasonIds },
    { column: "episode_id", ids: episodeIds },
  ].filter((l) => l.ids.length);

  const names = new Set<string>();
  for (const { column, ids } of lookups) {
    const { data, error } = await db
      .from("post_links")
      .select("post:posts!inner(title, status)")
      .in(column, ids)
      .neq("post.status", "draft");
    // no posts table yet means no posts; anything else, don't risk it
    if (error) {
      if (error.code === "PGRST205" || error.code === "42P01") return null;
      return error.message;
    }
    for (const row of data as unknown as { post: { title: string } }[]) names.add(row.post.title);
  }
  if (!names.size) return null;
  const list = [...names].map((n) => `“${n}”`).join(", ");
  return `the blog ${names.size === 1 ? "post" : "posts"} ${list} ${names.size === 1 ? "is" : "are"} about this — unlink it there first, or unpublish`;
}
