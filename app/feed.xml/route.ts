import { getVisibleReviewCards, getSiteConfig } from "@/lib/queries";
import type { ReviewCard } from "@/lib/queries";
import { getPosts } from "@/lib/posts";
import type { Post } from "@/lib/posts";
import { spoilerLine } from "@/lib/postRules";
import { renderMarkdown } from "@/lib/markdown";

export const dynamic = "force-dynamic";

function esc(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function cdata(s: string): string {
  // "]]>" inside content would close the CDATA section early
  return `<![CDATA[${s.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}

function postItem(p: Post, base: string): string {
  const link = `${base}${p.href}`;
  const spoilers = spoilerLine(p.links.filter((l) => l.spoilers).map((l) => l.label));
  const body = [
    p.coverUrl ? `<p><img src="${esc(p.coverUrl)}" alt="${esc(p.coverAlt ?? "")}"/></p>` : "",
    p.summary ? `<p><em>${esc(p.summary)}</em></p>` : "",
    spoilers ? `<p><strong>${esc(spoilers)}</strong></p>` : "",
    renderMarkdown(p.body),
    `<p><a href="${link}">Read on Screen Sage →</a></p>`,
  ].filter(Boolean);
  return `  <item>
    <title>${esc(p.title)}</title>
    <link>${link}</link>
    <guid isPermaLink="false">${p.id}</guid>
${p.date ? `    <pubDate>${new Date(p.date).toUTCString()}</pubDate>\n` : ""}${p.summary ? `    <description>${esc(p.summary)}</description>\n` : ""}${p.lenses.map((t) => `    <category>${esc(t.name)}</category>\n`).join("")}    <content:encoded>${cdata(body.join("\n"))}</content:encoded>
  </item>`;
}

function reviewItem(c: ReviewCard, base: string): string {
  // "— 🤩 9.2/10", "— 🤩", "— 9.2/10", or nothing
  const bits = [c.emoji, c.score !== null ? `${c.score.toFixed(1)}/10` : null].filter(Boolean);
  const scoreBit = bits.length ? ` — ${bits.join(" ")}` : "";
  const link = `${base}${c.href}`;
  const categories = c.tags
    .map((t) => `    <category>${esc(t.name)}</category>`)
    .join("\n");
  // full spoiler-free review in the feed; the spoiler zone never leaves the site
  const bodyParts: string[] = [];
  if (c.emoji || c.score !== null) {
    const verdictBits = [
      c.emoji,
      c.score !== null ? `${c.score.toFixed(1)} / 10` : null,
    ].filter(Boolean);
    bodyParts.push(`<p><strong>The verdict: ${esc(verdictBits.join(" "))}</strong></p>`);
  }
  if (c.verdict) bodyParts.push(`<p><em>${esc(c.verdict)}</em></p>`);
  if (c.review.body_spoiler_free) bodyParts.push(renderMarkdown(c.review.body_spoiler_free));
  if (c.review.body_spoilers) {
    bodyParts.push(`<p><em>There is also a spoiler zone — it only unveils on the site.</em></p>`);
  }
  bodyParts.push(`<p><a href="${link}">Read on Screen Sage →</a></p>`);
  return `  <item>
    <title>${esc(c.displayName)}${esc(scoreBit)}</title>
    <link>${link}</link>
    <guid isPermaLink="false">${c.review.id}</guid>
${c.date ? `    <pubDate>${new Date(c.date).toUTCString()}</pubDate>\n` : ""}${c.verdict ? `    <description>${esc(c.verdict)}</description>\n` : ""}${categories ? categories + "\n" : ""}    <content:encoded>${cdata(bodyParts.join("\n"))}</content:encoded>
  </item>`;
}

export async function GET() {
  const base = process.env.SITE_URL ?? "http://localhost:3000";
  const [cards, posts, cfg] = await Promise.all([
    getVisibleReviewCards(),
    getPosts({ withBody: true }),
    getSiteConfig(),
  ]);
  // reviews and posts in one stream, newest first
  const recent = [
    ...cards.map((c) => ({ date: c.date, render: () => reviewItem(c, base) })),
    ...posts.map((p) => ({ date: p.date, render: () => postItem(p, base) })),
  ]
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .slice(0, 30);
  const lastBuild = recent[0]?.date ? new Date(recent[0].date).toUTCString() : new Date().toUTCString();
  const description = cfg.tagline || "Film and series reviews from a single voice. No algorithms, one sage.";

  const items = recent.map((r) => r.render()).join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>Screen Sage</title>
  <link>${base}</link>
  <atom:link href="${base}/feed.xml" rel="self" type="application/rss+xml"/>
  <description>${esc(description)}</description>
  <language>en</language>
  <lastBuildDate>${lastBuild}</lastBuildDate>
  <ttl>60</ttl>
${items}
</channel>
</rss>`;
  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
