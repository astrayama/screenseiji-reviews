import Link from "next/link";
import type { Post } from "@/lib/posts";
import { fmtDate } from "@/lib/util";

/* What fills a card: the cover, or the posters of what the post is about. */
function CardArt({ post }: { post: Post }) {
  if (post.coverUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="post-art" src={post.coverUrl} alt="" loading="lazy" />;
  }
  const posters = [...new Set(post.links.map((l) => l.posterUrl).filter((u): u is string => Boolean(u)))].slice(0, 3);
  return (
    <div className="post-art post-art--posters" aria-hidden="true">
      {posters.map((url) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={url} src={url} alt="" loading="lazy" />
      ))}
    </div>
  );
}

/* A grid of posts. Lens chips are spans, not links — the whole card is one. */
export function PostCards({ posts, heading = "h3" }: { posts: Post[]; heading?: "h2" | "h3" }) {
  const Heading = heading;
  return (
    <div className="post-grid">
      {posts.map((p) => (
        <Link key={p.id} href={p.href} className="post-card col" style={{ gap: 14 }}>
          <CardArt post={p} />
          <div className="col" style={{ gap: 8 }}>
            {p.links.length > 0 && (
              <span className="mono-note post-about">{[...new Set(p.links.map((l) => l.label))].join(" · ")}</span>
            )}
            <Heading className="ttl" style={{ fontSize: 21, lineHeight: 1.2 }}>{p.title}</Heading>
            {p.summary && <p className="post-summary">{p.summary}</p>}
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {p.lenses.slice(0, 3).map((t) => (
                <span
                  key={t.id}
                  className="chip chip--tag"
                  style={{ ["--c" as string]: t.color, fontSize: 12, padding: "4px 10px" }}
                >
                  {t.name}
                </span>
              ))}
              {p.date && <span className="mono-note">{fmtDate(p.date)}</span>}
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
