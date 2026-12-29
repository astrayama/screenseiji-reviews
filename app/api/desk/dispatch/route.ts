import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { requireDesk, jsonError } from "@/lib/deskAuth";
import { adminDb, db as publicDb } from "@/lib/supabase";
import { renderMarkdown } from "@/lib/markdown";

function emailHtml(bodyHtml: string, siteUrl: string, unsubUrl: string): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#34305a;">
<div style="max-width:560px;margin:0 auto;padding:36px 24px;font-family:Georgia,serif;color:#d8d2f0;">
  <p style="font-size:20px;letter-spacing:3px;margin:0 0 26px;color:#ffd9a8;">SCREEN SAGE</p>
  <div style="font-size:17px;line-height:1.6;color:#eae6ff;">${bodyHtml}</div>
  <p style="margin:30px 0 0;"><a href="${siteUrl}" style="color:#ffd9a8;">screen sage →</a></p>
  <hr style="border:none;border-top:1px solid #4a4478;margin:30px 0 14px;">
  <p style="font-size:12px;color:#8a7fb8;font-family:monospace;">
    dispatches from the seeker · <a href="${unsubUrl}" style="color:#8a7fb8;">unsubscribe</a>
  </p>
</div></body></html>`;
}

/* Mail apps ignore stylesheets, so the few things a post's body can hold are
   styled inline. */
function emailBody(html: string): string {
  return html
    .replaceAll("<img ", '<img style="max-width:100%;height:auto;border-radius:12px;" ')
    .replaceAll("<a ", '<a style="color:#ffd9a8;" ')
    .replaceAll("<figure>", '<figure style="margin:0 0 1em;">')
    .replaceAll("<figcaption>", '<figcaption style="font-size:14px;color:#b3abd6;">')
    .replaceAll("<blockquote>", '<blockquote style="margin:0 0 1em;padding-left:16px;border-left:2px solid #ffd9a8;">');
}

export async function POST(req: NextRequest) {
  const denied = await requireDesk();
  if (denied) return denied;

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NEWSLETTER_FROM;
  if (!apiKey || !from) {
    return jsonError("Resend isn't configured yet — set RESEND_API_KEY and NEWSLETTER_FROM in the environment", 400);
  }

  let body: { subject?: string; markdown?: string; review_id?: string | null; post_id?: string | null; again?: boolean };
  try {
    body = await req.json();
  } catch {
    return jsonError("bad request");
  }
  if (!body.subject?.trim() || !body.markdown?.trim()) return jsonError("subject and body required");

  if (body.post_id) {
    // the public client sees only live posts: never email a link that 404s
    const { data: live } = await publicDb().from("posts").select("id").eq("id", body.post_id).maybeSingle();
    if (!live) return jsonError("publish the post before sending it");
  }

  const db = adminDb();
  if (body.post_id && !body.again) {
    // an answer can get lost after the emails went out, and the retry
    // shouldn't mail everyone a second copy
    const { data: past, error: pe } = await db.from("dispatches").select("id").eq("post_id", body.post_id).limit(1);
    if (pe) return jsonError(pe.message, 500);
    if (past.length) return jsonError("this post has already been sent to your subscribers", 409);
  }
  const { data: subs, error } = await db
    .from("subscribers")
    .select("email, token")
    .is("unsubscribed_at", null);
  if (error) return jsonError(error.message, 500);
  if (!subs?.length) return jsonError("no active subscribers yet", 400);

  const siteUrl = process.env.SITE_URL ?? "http://localhost:3000";
  const bodyHtml = emailBody(renderMarkdown(body.markdown));
  const resend = new Resend(apiKey);

  let sent = 0;
  const failures: string[] = [];
  for (let i = 0; i < subs.length; i += 100) {
    const chunk = subs.slice(i, i + 100);
    const { error: sendError } = await resend.batch.send(
      chunk.map((s) => ({
        from,
        to: s.email,
        subject: body.subject!.trim(),
        html: emailHtml(bodyHtml, siteUrl, `${siteUrl}/unsubscribe?token=${s.token}`),
      }))
    );
    if (sendError) failures.push(sendError.message);
    else sent += chunk.length;
  }

  let unrecorded = false;
  if (sent > 0) {
    const { error: re } = await db.from("dispatches").insert({
      review_id: body.review_id ?? null,
      // only when there is one, so plain dispatches don't need the new column
      ...(body.post_id ? { post_id: body.post_id } : {}),
      subject: body.subject.trim(),
      recipient_count: sent,
    });
    unrecorded = Boolean(re);
  }
  if (failures.length && sent === 0) return jsonError(`sending failed: ${failures[0]}`, 502);
  return NextResponse.json({ sent, failed: failures.length ? failures[0] : null, unrecorded });
}
