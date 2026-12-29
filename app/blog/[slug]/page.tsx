import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPostPage } from "@/lib/posts";
import type { LinkedPostLink } from "@/lib/posts";
import { spoilerLine } from "@/lib/postRules";
import { renderMarkdown } from "@/lib/markdown";
import { getLikeState, voterFromHeaders } from "@/lib/likes";
import { fmtDate } from "@/lib/util";
import { LikeButton } from "@/components/LikeButton";
import { NewsletterBar } from "@/components/NewsletterBar";
import { PosterImg } from "@/components/PosterImg";
import { Reveal } from "@/components/Reveal";
import { TagChip } from "@/components/TagChip";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostPage(slug);
  if (!post) return { title: "Not found" };
  const description = post.summary ?? undefined;
  return {
    title: post.title,
    description,
    openGraph: {
      type: "article",
      title: post.title,
      description,
      url: post.href,
      siteName: "Screen Sage",
      ...(post.date ? { publishedTime: post.date } : {}),
      ...(post.coverUrl ? { images: [{ url: post.coverUrl, alt: post.coverAlt ?? "" }] } : {}),
    },
    twitter: { card: post.coverUrl ? "summary_large_image" : "summary" },
  };
}

const KIND_LABEL = { film: "Film", series: "Series", season: "Season", episode: "Episode", franchise: "Franchise" };
const SCHEMA_TYPE = {
  film: "Movie",
  series: "TVSeries",
  season: "TVSeason",
  episode: "TVEpisode",
  franchise: "CreativeWorkSeries",
};

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getPostPage(slug);
  if (!post) notFound();

  const likes = await getLikeState(post.id, voterFromHeaders(await headers()), "post");
  const spoilers = spoilerLine(post.links.filter((l) => l.spoilers).map((l) => l.label));
  const base = process.env.SITE_URL ?? "";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    url: `${base}${post.href}`,
    author: { "@type": "Person", name: "The Sage" },
    ...(post.summary ? { description: post.summary } : {}),
    ...(post.coverUrl ? { image: post.coverUrl } : {}),
    ...(post.date ? { datePublished: post.date } : {}),
    ...(post.lenses.length ? { keywords: post.lenses.map((t) => t.name).join(", ") } : {}),
    about: post.links.map((l) => ({ "@type": SCHEMA_TYPE[l.kind], name: l.label })),
  };

  return (
    <article className="wrap col" style={{ gap: 36 }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <header className="col" style={{ gap: 18 }}>
        <nav className="crumb" aria-label="Breadcrumb">
          <Link href="/blog">Blog</Link> › {post.title}
        </nav>
        <h1 className="ttl" style={{ fontSize: "clamp(34px, 5vw, 54px)", maxWidth: 900, textWrap: "balance" }}>
          {post.title}
        </h1>
        {post.summary && (
          <p style={{ margin: 0, fontSize: 19, lineHeight: 1.55, maxWidth: 720 }}>{post.summary}</p>
        )}
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {post.lenses.map((t) => (
            <TagChip key={t.id} tag={t} />
          ))}
          {post.date && <span className="mono-note">{fmtDate(post.date)}</span>}
        </div>
      </header>

      {post.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="post-cover" src={post.coverUrl} alt={post.coverAlt ?? ""} />
      )}

      <div className="review-grid review-grid--post">
        <div className="review-main col" style={{ gap: 36, maxWidth: 760 }}>
          {spoilers && <p className="spoiler-note">{spoilers}</p>}
          <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(post.body) }} />
          <LikeButton postId={post.id} initialCount={likes.count} initialLiked={likes.liked} />
        </div>

        {post.links.length > 0 && (
          <aside className="review-side">
            <section className="gl col" style={{ padding: "24px 22px", gap: 16 }}>
              <h2 className="label" style={{ margin: 0 }}>About</h2>
              {post.links.map((l) => (
                <AboutItem key={l.id} link={l} />
              ))}
            </section>
          </aside>
        )}
      </div>

      <Reveal>
        <NewsletterBar />
      </Reveal>
    </article>
  );
}

/* A link when there's a review page to go to, otherwise just the poster. */
function AboutItem({ link }: { link: LinkedPostLink }) {
  const inner = (
    <>
      <div style={{ width: 56, flex: "none" }}>
        <PosterImg src={link.posterUrl} alt="" />
      </div>
      <div className="col" style={{ gap: 3, minWidth: 0 }}>
        <b style={{ font: "700 16px/1.3 var(--display)", color: "var(--bright)" }}>{link.name}</b>
        {link.detail && <span style={{ fontSize: 14 }}>{link.detail}</span>}
        <span className="mono-note" style={{ color: link.href ? "var(--amber)" : undefined }}>
          {link.href ? (link.kind === "franchise" ? "See the franchise →" : "Read the review →") : KIND_LABEL[link.kind]}
        </span>
      </div>
    </>
  );
  return link.href ? (
    <Link href={link.href} className="row tiltable" style={{ gap: 14 }}>{inner}</Link>
  ) : (
    <div className="row" style={{ gap: 14 }}>{inner}</div>
  );
}
