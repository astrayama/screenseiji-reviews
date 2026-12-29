import { getPostsAbout } from "@/lib/posts";
import type { Subject } from "@/lib/postRules";
import { PostCards } from "./PostCards";
import { Reveal } from "./Reveal";

/* The posts about whatever page this sits on. Nothing at all when there are
   none, so a page without posts looks as it always did. */
export async function PostsAbout({ subject }: { subject: Subject }) {
  const posts = await getPostsAbout(subject);
  if (!posts.length) return null;
  return (
    <Reveal>
      <section className="col" style={{ gap: 18 }}>
        <h2 className="sec-title" style={{ fontSize: 24 }}>From the blog</h2>
        <PostCards posts={posts} />
      </section>
    </Reveal>
  );
}
