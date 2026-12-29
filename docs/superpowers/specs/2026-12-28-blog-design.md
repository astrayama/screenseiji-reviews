# Blog: design

Approved 28 December 2026, with likes, newsletter sending and a home page
section added at approval.

## Why

Room for ideas that don't fit a scored review: a topic inside one film, two
episodes from different shows compared, a franchise read through a lens like
philosophy, psychology or spirituality. Every post is tied to something on
screen, and readers can find posts by lens.

## What readers get

- **/blog**: newest first, lenses to filter by. `/blog?lens=philosophy` is a
  shareable link.
- **/blog/[slug]**: title, one-line summary, optional cover, lenses, the
  writing, likes, and an "About" panel with the poster of everything the post
  covers. An item links to its review page only when that page exists.
- **Spoiler notice** at the top, naming exactly the linked items marked as
  spoiled ("Spoilers for X and Y"). Nothing in a post is blurred.
- **Film, show, season, episode and franchise pages** list the posts about
  them. This rolls up: an episode post also shows on its season, its show, and
  a film post on its franchise. It never rolls down.
- **Search** finds posts by title, summary, lens, or what they're about, and
  finds lenses themselves.
- **Home** has a "From the blog" row with the three latest; hidden when empty.
- Posts are in the RSS feed and the sitemap.

## What the writer gets

- A **Blog** tab in the Desk: write in markdown with buttons for common
  formatting, preview, save, schedule, publish, unpublish, delete.
- **Images** by button, paste or drag. They land at the cursor, are shrunk in
  the browser, and each gets boxes for a caption and a description.
- **Links** to any film, show, season, episode or franchise, including adding
  a title from TMDB without leaving the post.
- **Lenses** made while writing, managed in the Tags tab. They are separate
  from moods and genres.
- **Send to subscribers** from a live post: subject and text filled in and
  editable, a confirmation with the number of people, and a record of past
  sends.

## Rules

- A draft can be saved with nothing linked. Publishing or scheduling needs a
  title, some writing, and at least one link; a live post can't lose its last.
- The address follows the title until the post first goes live, then freezes.
- Saving a live post keeps its original date.
- Only a live post can be liked or emailed. One like per IP, as on reviews.
- Something a published or scheduled post is about can't be deleted from the
  library until the post is unlinked from it or unpublished.
- A post is emailed a second time only after a warning that it already went out.
- Unsaved writing is copied to the browser as it's typed and reopened next time.

## Approaches considered

- **Posts in the database, written in the Desk (chosen).** Same place and
  habits as reviews; publishing needs no deploy; drafts are hidden by the
  database itself.
- **Markdown files in the project.** Simpler to build, but every post and
  image would need a code change and a redeploy.
- **An outside CMS.** More editor features, but a second login and no direct
  knowledge of the films and episodes already in the library.

## Not doing

Comments, multiple authors, per-passage blurring, scheduled newsletter sends.
