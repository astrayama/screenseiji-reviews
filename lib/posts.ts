import { db } from "./supabase";
import { episodeHref, getVisibleReviewCards, seasonHref, titleHref } from "./queries";
import type { Episode, Franchise, ReviewCard, Season, Tag, Title } from "./queries";
import { isAbout, matchesPost, postDate } from "./postRules";
import type { LinkIds, Subject } from "./postRules";

/* ---------- row types ---------- */

type LinkRow = {
  id: string;
  spoilers: boolean;
  sort_order: number;
  title: Title | null;
  season: (Season & { title: Title }) | null;
  episode: (Episode & { season: Season & { title: Title } }) | null;
  franchise: (Franchise & { titles: Pick<Title, "poster_url" | "franchise_order" | "year">[] }) | null;
};

type PostRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  body?: string | null;
  cover_url: string | null;
  cover_alt: string | null;
  status: string;
  publish_at: string | null;
  published_at: string | null;
  links: LinkRow[];
  lenses: { tag: Tag | null }[];
};

/* One thing a post is about, ready to render. */
export type PostLink = {
  id: string;
  kind: "film" | "series" | "season" | "episode" | "franchise";
  ids: LinkIds;
  /** "Severance" */
  name: string;
  /** "Season 1", "S1E9 — The We We Are", or null for the whole thing */
  detail: string | null;
  /** "Severance S1E9" — short enough for a sentence */
  label: string;
  posterUrl: string | null;
  spoilers: boolean;
  /** extra words search should find it by */
  also: string[];
  path: string;
};

export type Post = {
  id: string;
  slug: string;
  href: string;
  title: string;
  summary: string | null;
  body: string | null;
  coverUrl: string | null;
  coverAlt: string | null;
  date: string | null;
  lenses: Tag[];
  links: PostLink[];
};

const FIELDS = "id, slug, title, summary, cover_url, cover_alt, status, publish_at, published_at";
const TITLE = "titles(*, franchise:franchises(*))";
const RELATED = `
  lenses:post_tags(tag:tags(*)),
  links:post_links(id, spoilers, sort_order,
    title:${TITLE},
    season:seasons(*, title:${TITLE}),
    episode:episodes(*, season:seasons(*, title:${TITLE})),
    franchise:franchises(*, titles(poster_url, franchise_order, year)))`;

function resolveLink(l: LinkRow): PostLink | null {
  const base = { id: l.id, spoilers: l.spoilers };
  const root = (t: Title) => ({ titleId: t.id, franchiseId: t.franchise_id });
  const also = (t: Title, ...more: (string | null)[]) =>
    [t.franchise?.name ?? null, ...more].filter((s): s is string => Boolean(s));

  if (l.title) {
    const t = l.title;
    return {
      ...base, kind: t.kind, ids: { ...root(t), seasonId: null, episodeId: null },
      name: t.name, detail: null, label: t.name, posterUrl: t.poster_url, also: also(t), path: titleHref(t),
    };
  }
  if (l.season) {
    const { title: t, ...s } = l.season;
    return {
      ...base, kind: "season", ids: { ...root(t), seasonId: s.id, episodeId: null },
      name: t.name, detail: `Season ${s.number}`, label: `${t.name} Season ${s.number}`,
      posterUrl: s.poster_url ?? t.poster_url, also: also(t, s.name), path: seasonHref(t.slug, s.number),
    };
  }
  if (l.episode) {
    const { season, ...e } = l.episode;
    const t = season.title;
    const code = `S${season.number}E${e.number}`;
    return {
      ...base, kind: "episode", ids: { ...root(t), seasonId: season.id, episodeId: e.id },
      name: t.name, detail: e.name ? `${code} — ${e.name}` : code, label: `${t.name} ${code}`,
      posterUrl: season.poster_url ?? t.poster_url, also: also(t, e.name),
      path: episodeHref(t.slug, season.number, e.number),
    };
  }
  if (l.franchise) {
    const f = l.franchise;
    // a franchise has no poster of its own; borrow its first entry's
    const first = [...f.titles]
      .filter((t) => t.poster_url)
      .sort((a, b) => (a.franchise_order ?? 999) - (b.franchise_order ?? 999) || (a.year ?? 0) - (b.year ?? 0))[0];
    return {
      ...base, kind: "franchise", ids: { titleId: null, seasonId: null, episodeId: null, franchiseId: f.id },
      name: f.name, detail: null, label: f.name, posterUrl: first?.poster_url ?? null, also: [],
      path: `/franchises/${f.slug}`,
    };
  }
  return null;
}

function resolvePost(r: PostRow): Post {
  return {
    id: r.id,
    slug: r.slug,
    href: `/blog/${r.slug}`,
    title: r.title,
    summary: r.summary,
    body: r.body ?? null,
    coverUrl: r.cover_url,
    coverAlt: r.cover_alt,
    date: postDate(r),
    lenses: r.lenses
      .map((x) => x.tag)
      .filter((t): t is Tag => t !== null)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
    links: [...r.links]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(resolveLink)
      .filter((l): l is PostLink => l !== null),
  };
}

/* The code can go live before the migration does. Posts are an extra on the
   home and review pages, so a missing table means "no posts yet" there, not a
   broken site. Any other error still surfaces. */
function tableMissing(error: { code?: string }): boolean {
  // PGRST200 is how an older API says it, by way of the missing relationship
  return error.code === "PGRST205" || error.code === "PGRST200" || error.code === "42P01";
}

/* ---------- reads ---------- */

/* Every live post, newest first. Bodies only when asked for (the feed). */
export async function getPosts({ withBody = false } = {}): Promise<Post[]> {
  const { data, error } = await db()
    .from("posts")
    .select(`${FIELDS}${withBody ? ", body" : ""}, ${RELATED}`);
  if (error) {
    if (tableMissing(error)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as PostRow[])
    .map(resolvePost)
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

export async function getPostsAbout(subject: Subject): Promise<Post[]> {
  return (await getPosts()).filter((p) => p.links.some((l) => isAbout(l.ids, subject)));
}

/* A review page exists only once something there has been reviewed; a
   franchise page always does. */
function hasPage(link: PostLink, cards: ReviewCard[]): boolean {
  const { titleId, seasonId, episodeId } = link.ids;
  switch (link.kind) {
    case "franchise":
      return true;
    case "film":
    case "series":
      return cards.some((c) => c.rootTitle.id === titleId);
    case "season":
      return cards.some((c) => c.review.season_id === seasonId || c.review.episode?.season.id === seasonId);
    case "episode":
      return cards.some((c) => c.review.episode_id === episodeId);
  }
}

export type LinkedPostLink = PostLink & { href: string | null };

export type PostPage = Omit<Post, "links"> & { links: LinkedPostLink[] };

export async function getPostPage(slug: string): Promise<PostPage | null> {
  const { data, error } = await db()
    .from("posts")
    .select(`${FIELDS}, body, ${RELATED}`)
    .eq("slug", slug)
    .maybeSingle();
  if (error) {
    if (tableMissing(error)) return null;
    throw error;
  }
  if (!data) return null;
  const post = resolvePost(data as unknown as PostRow);
  const cards = await getVisibleReviewCards();
  return { ...post, links: post.links.map((l) => ({ ...l, href: hasPage(l, cards) ? l.path : null })) };
}

/* ---------- lenses + search ---------- */

export type LensCount = { tag: Tag; count: number };

export function countLenses(posts: Post[]): LensCount[] {
  const seen = new Map<string, LensCount>();
  for (const p of posts) {
    for (const tag of p.lenses) {
      const hit = seen.get(tag.id);
      if (hit) hit.count += 1;
      else seen.set(tag.id, { tag, count: 1 });
    }
  }
  return [...seen.values()].sort(
    (a, b) => a.tag.sort_order - b.tag.sort_order || a.tag.name.localeCompare(b.tag.name)
  );
}

export async function searchPosts(q: string): Promise<{ lenses: LensCount[]; posts: Post[] }> {
  const posts = await getPosts();
  return {
    lenses: countLenses(posts).filter((l) => matchesPost([l.tag.name], q)).slice(0, 5),
    posts: posts
      .filter((p) =>
        matchesPost(
          [
            p.title,
            p.summary,
            ...p.lenses.map((t) => t.name),
            ...p.links.flatMap((l) => [l.name, l.detail, l.label, ...l.also]),
          ],
          q
        )
      )
      .slice(0, 6),
  };
}
