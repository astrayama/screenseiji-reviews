import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireDesk, jsonError } from "@/lib/deskAuth";
import { adminDb } from "@/lib/supabase";

const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/* Images for blog posts — stored in the posters bucket under blog/. The Desk
   shrinks photos before sending; 4MB is the ceiling because Vercel refuses
   request bodies over 4.5MB before this code ever runs. */
export async function POST(req: NextRequest) {
  const denied = await requireDesk();
  if (denied) return denied;
  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get("file");
  } catch {
    return jsonError("bad request");
  }
  if (!(file instanceof File)) return jsonError("file required");
  const ext = TYPES[file.type];
  if (!ext) return jsonError("use a JPEG, PNG, WebP or GIF image");
  if (file.size > 4 * 1024 * 1024) return jsonError("keep images under 4MB");

  const bucket = adminDb().storage.from("posters");
  const path = `blog/${randomUUID()}.${ext}`;
  const { error } = await bucket.upload(path, await file.arrayBuffer(), {
    contentType: file.type,
    cacheControl: "31536000",
  });
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ url: bucket.getPublicUrl(path).data.publicUrl });
}
