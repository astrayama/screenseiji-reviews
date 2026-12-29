import { NextRequest, NextResponse } from "next/server";
import { db, adminDb } from "@/lib/supabase";
import { getLikeState, LIKE_TABLES, voterFromHeaders } from "@/lib/likes";
import type { Likeable } from "@/lib/likes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* POST likes, DELETE takes the like back. The body names a reviewId or a
   postId. Both answer with the fresh count. */
export async function POST(req: NextRequest) {
  return toggle(req, true);
}

export async function DELETE(req: NextRequest) {
  return toggle(req, false);
}

async function toggle(req: NextRequest, like: boolean) {
  let body: { reviewId?: unknown; postId?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const kind: Likeable = body?.postId ? "post" : "review";
  const id = kind === "post" ? body?.postId : body?.reviewId;
  if (typeof id !== "string" || !UUID.test(id)) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const table = LIKE_TABLES[kind];
  // the public client only sees what's published, so drafts can't be liked
  const { data: target } = await db().from(table.of).select("id").eq("id", id).maybeSingle();
  if (!target) return NextResponse.json({ error: `no such ${kind}` }, { status: 400 });

  const voter = voterFromHeaders(req.headers);
  const likes = adminDb().from(table.likes);
  const { error } = like
    ? await likes.upsert({ [table.key]: id, voter }, { ignoreDuplicates: true })
    : await likes.delete().eq(table.key, id).eq("voter", voter);
  if (error) return NextResponse.json({ error: "something went sideways" }, { status: 500 });

  return NextResponse.json(await getLikeState(id, voter, kind));
}
