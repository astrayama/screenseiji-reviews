import { createHmac } from "node:crypto";
import { adminDb } from "./supabase";

export type LikeState = { count: number; liked: boolean };

/* One like per IP. Vercel overwrites both headers with the real client
   address, so a reader can't spoof their way to a second like. The IP is
   hashed before it goes anywhere near the database. */
export function voterFromHeaders(h: Headers): string {
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Missing SESSION_SECRET");
  return createHmac("sha256", secret).update(`like:${ip}`).digest("hex");
}

/* Reviews and posts are liked the same way, in a table each. */
export type Likeable = "review" | "post";
export const LIKE_TABLES = {
  review: { likes: "review_likes", key: "review_id", of: "reviews" },
  post: { likes: "post_likes", key: "post_id", of: "posts" },
} as const;

export async function getLikeState(id: string, voter: string, kind: Likeable = "review"): Promise<LikeState> {
  const db = adminDb();
  const { likes, key } = LIKE_TABLES[kind];
  const [{ count }, { data: mine }] = await Promise.all([
    db.from(likes).select(key, { count: "exact", head: true }).eq(key, id),
    db.from(likes).select(key).eq(key, id).eq("voter", voter).maybeSingle(),
  ]);
  return { count: count ?? 0, liked: Boolean(mine) };
}
