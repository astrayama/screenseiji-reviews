import { Marked } from "marked";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Its own instance, so the caption rule below can't leak into other users of
// the shared `marked`.
const md = new Marked({
  renderer: {
    /* An image alone in its paragraph with a title — ![alt](url "caption") —
       is a figure, and the title is its caption. */
    paragraph(token) {
      const only = token.tokens.length === 1 ? token.tokens[0] : null;
      if (only?.type !== "image" || !only.title) return false; // marked's own <p>
      const img = this.parser.parseInline([{ ...only, title: null }]);
      return `<figure>${img}<figcaption>${esc(only.title)}</figcaption></figure>\n`;
    },
  },
});

// Reviews and posts are authored only by the site owner in Sage Desk,
// so raw HTML passthrough is acceptable here.
export function renderMarkdown(text: string | null | undefined): string {
  if (!text) return "";
  return md.parse(text, { async: false }) as string;
}
