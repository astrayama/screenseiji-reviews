import { NextRequest, NextResponse } from "next/server";
import { searchPosts } from "@/lib/posts";
import { searchSite } from "@/lib/queries";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) {
    return NextResponse.json({ franchises: [], films: [], series: [], lenses: [], posts: [] });
  }
  const [reviews, blog] = await Promise.all([searchSite(q), searchPosts(q)]);
  return NextResponse.json({ ...reviews, ...blog });
}
