import Link from "next/link";
import type { Metadata } from "next";
import { countLenses, getPosts } from "@/lib/posts";
import { PostCards } from "@/components/PostCards";
import { TagChip } from "@/components/TagChip";
import { NewsletterBar } from "@/components/NewsletterBar";
import { Reveal } from "@/components/Reveal";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ lens?: string | string[] }> };

async function load(searchParams: Props["searchParams"]) {
  const { lens } = await searchParams;
  const slug = Array.isArray(lens) ? lens[0] : lens;
  const all = await getPosts();
  const lenses = countLenses(all);
  const active = slug ? (lenses.find((l) => l.tag.slug === slug)?.tag ?? null) : null;
  const posts = slug ? all.filter((p) => p.lenses.some((t) => t.slug === slug)) : all;
  return { slug, lenses, active, posts, total: all.length };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { active } = await load(searchParams);
  if (!active) {
    return {
      title: "Blog",
      description: "Longer thoughts on films and series: one idea at a time, across everything on screen.",
    };
  }
  return {
    title: `${active.name} — blog`,
    description: `Films and series seen through ${active.name.toLowerCase()}.`,
  };
}

export default async function BlogPage({ searchParams }: Props) {
  const { slug, lenses, active, posts, total } = await load(searchParams);

  return (
    <div className="wrap col" style={{ gap: 36 }}>
      <header className="col" style={{ gap: 18 }}>
        <div className="row between" style={{ alignItems: "baseline", flexWrap: "wrap" }}>
          <h1 className="ttl" style={{ fontSize: "clamp(34px, 4.5vw, 48px)" }}>
            {active ? active.name : "Blog"}
          </h1>
          <span className="mono-note">
            {posts.length} post{posts.length === 1 ? "" : "s"}
          </span>
        </div>
        {lenses.length > 0 && (
          <nav className="row" style={{ flexWrap: "wrap", gap: 8 }} aria-label="Lenses">
            <Link className={slug ? "chip" : "chip chip--solid"} href="/blog">All</Link>
            {lenses.map((l) => (
              <TagChip
                key={l.tag.id}
                tag={l.tag}
                count={l.count}
                active={l.tag.slug === slug}
                // pressing the lens you're on takes it off
                href={l.tag.slug === slug ? "/blog" : undefined}
              />
            ))}
          </nav>
        )}
      </header>

      {posts.length ? (
        <PostCards posts={posts} heading="h2" />
      ) : (
        <div className="empty col" style={{ gap: 6 }}>
          <p className="ttl" style={{ fontSize: 20, margin: 0 }}>Nothing here yet.</p>
          <p className="mono-note" style={{ margin: 0 }}>
            {total ? "no post uses this lens — try another" : "the first post is being written — check back soon"}
          </p>
        </div>
      )}

      <Reveal>
        <NewsletterBar />
      </Reveal>
    </div>
  );
}
