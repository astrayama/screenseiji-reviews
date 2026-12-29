/* The blog's rules that don't need a database — kept free of imports so
   `npm test` can run them as they are. */

/* What one link points at, with everything above it filled in: an episode
   carries its season and show, a film its franchise. */
export type LinkIds = {
  titleId: string | null;
  seasonId: string | null;
  episodeId: string | null;
  franchiseId: string | null;
};

export type Subject =
  | { titleId: string }
  | { seasonId: string }
  | { episodeId: string }
  | { franchiseId: string };

/* Rolls up, never down: an episode post belongs on its show's page, but a
   post about the whole show isn't about any one episode. */
export function isAbout(link: LinkIds, subject: Subject): boolean {
  if ("titleId" in subject) return link.titleId === subject.titleId;
  if ("seasonId" in subject) return link.seasonId === subject.seasonId;
  if ("episodeId" in subject) return link.episodeId === subject.episodeId;
  return link.franchiseId === subject.franchiseId;
}

/* Every word has to turn up somewhere, so "philosophy severance" finds the
   post with that lens about that show. */
export function matchesPost(fields: (string | null | undefined)[], q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  const haystack = fields.filter(Boolean).join("\n").toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export function spoilerLine(labels: string[]): string | null {
  const names = [...new Set(labels)];
  if (!names.length) return null;
  const last = names[names.length - 1];
  const rest = names.slice(0, -1);
  return `Spoilers for ${rest.length ? `${rest.join(", ")} and ${last}` : last}`;
}

type Timing = { status: string; publish_at: string | null; published_at: string | null };

/* published_at outlives an unpublish (it's what freezes the slug), so the
   status decides which date is the real one. */
export function postDate(p: Timing): string | null {
  return p.status === "scheduled" ? p.publish_at : p.published_at;
}

/* The same test the database policy makes. */
export function isLive(p: Timing, now: Date = new Date()): boolean {
  if (p.status === "published") return true;
  return p.status === "scheduled" && p.publish_at !== null && new Date(p.publish_at) <= now;
}
