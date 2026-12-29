-- Blog posts: writing that sits beside the reviews. A post has no score; what
-- ties it to the site is post_links (what it's about) and its lenses.

-- ========== lenses ==========
-- A lens (philosophy, psychology, spirituality…) is a third kind of tag. It
-- goes on posts, never on titles, so moods and genres are untouched.
alter table public.tags drop constraint tags_kind_check;
alter table public.tags add constraint tags_kind_check
  check (kind in ('genre', 'mood', 'lens'));

-- ========== posts ==========
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null default '',
  summary text,
  body text,
  cover_url text,
  cover_alt text,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'published')),
  publish_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_status_idx on public.posts (status, published_at desc);
create trigger posts_touch before update on public.posts
  for each row execute function public.touch_updated_at();

comment on column public.posts.published_at is
  'When the post last went live. Kept through an unpublish: once set, the slug is frozen so shared links survive a retitle.';

-- ========== what a post is about ==========
-- Each link targets exactly one thing, like a review does, with franchises
-- added. "nulls not distinct" makes the unique rule work across the empty
-- columns, so a post can't list the same episode twice.
create table public.post_links (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  title_id uuid references public.titles(id) on delete cascade,
  season_id uuid references public.seasons(id) on delete cascade,
  episode_id uuid references public.episodes(id) on delete cascade,
  franchise_id uuid references public.franchises(id) on delete cascade,
  spoilers boolean not null default false,
  sort_order integer not null default 0,
  check (num_nonnulls(title_id, season_id, episode_id, franchise_id) = 1),
  constraint post_links_target_key
    unique nulls not distinct (post_id, title_id, season_id, episode_id, franchise_id)
);
create index post_links_title_idx on public.post_links (title_id);
create index post_links_season_idx on public.post_links (season_id);
create index post_links_episode_idx on public.post_links (episode_id);
create index post_links_franchise_idx on public.post_links (franchise_id);

comment on column public.post_links.spoilers is
  'The post gives this one away; it is named in the notice at the top.';

create table public.post_tags (
  post_id uuid not null references public.posts(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  primary key (post_id, tag_id)
);
create index post_tags_tag_idx on public.post_tags (tag_id);

-- ========== likes ==========
-- Same rule as review_likes: one per IP, stored only as an HMAC.
create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  voter text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, voter)
);

create view public.post_like_counts with (security_invoker = true) as
  select post_id, count(*)::int as likes
  from public.post_likes
  group by post_id;

-- ========== newsletter ==========
-- lets the Desk say when a post was already sent
alter table public.dispatches
  add column post_id uuid references public.posts(id) on delete set null;
create index dispatches_post_idx on public.dispatches (post_id);

-- ========== RLS: the public sees live posts and nothing else ==========
alter table public.posts enable row level security;
alter table public.post_links enable row level security;
alter table public.post_tags enable row level security;
alter table public.post_likes enable row level security;

create policy "live posts are public" on public.posts for select
  using (status = 'published' or (status = 'scheduled' and publish_at <= now()));

create policy "links of live posts" on public.post_links for select
  using (exists (select 1 from public.posts p where p.id = post_id));

create policy "lenses of live posts" on public.post_tags for select
  using (exists (select 1 from public.posts p where p.id = post_id));

-- post_likes: no anon policy (app server only), like review_likes
