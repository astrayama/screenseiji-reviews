/* What the Desk's formatting buttons do to the text. Each returns the piece
   to replace and where the selection should land, so the editor can apply it
   as one undoable step. No imports, so `npm test` can run it directly. */

export type Edit = { from: number; to: number; insert: string; selStart: number; selEnd: number };

export function applyEdit(text: string, e: Edit): { text: string; selStart: number; selEnd: number } {
  return { text: text.slice(0, e.from) + e.insert + text.slice(e.to), selStart: e.selStart, selEnd: e.selEnd };
}

/* bold, italic: wrap the selection, or unwrap it if it's already wrapped */
export function wrapEdit(text: string, start: number, end: number, mark: string, placeholder: string): Edit {
  const n = mark.length;
  if (end > start && text.slice(start - n, start) === mark && text.slice(end, end + n) === mark) {
    return { from: start - n, to: end + n, insert: text.slice(start, end), selStart: start - n, selEnd: end - n };
  }
  const inner = text.slice(start, end) || placeholder;
  return { from: start, to: end, insert: mark + inner + mark, selStart: start + n, selEnd: start + n + inner.length };
}

/* heading, quote, list: every line the selection touches, on or off */
export function linePrefixEdit(text: string, start: number, end: number, prefix: string): Edit {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  // a selection ending right after a line break doesn't touch the next line
  const reach = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const nl = text.indexOf("\n", reach);
  const to = nl === -1 ? text.length : nl;
  const lines = text.slice(from, to).split("\n");
  const on = lines.every((l) => l.startsWith(prefix));
  const insert = lines.map((l) => (on ? l.slice(prefix.length) : prefix + l)).join("\n");
  return start === end
    ? { from, to, insert, selStart: from + insert.length, selEnd: from + insert.length }
    : { from, to, insert, selStart: from, selEnd: from + insert.length };
}

export function linkEdit(text: string, start: number, end: number): Edit {
  const words = text.slice(start, end) || "words";
  const url = "https://";
  const at = start + words.length + 3; // past "[words]("
  return { from: start, to: end, insert: `[${words}](${url})`, selStart: at, selEnd: at + url.length };
}

/* a block (an image) on its own paragraph, wherever the cursor is */
export function blockEdit(text: string, start: number, end: number, block: string): Edit {
  const before = text.slice(0, start);
  const lead = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  // always a fresh paragraph after it: text on the image's own line would
  // stop it being a figure, and its caption would disappear
  const insert = `${lead}${block}\n\n`;
  const caret = start + insert.length;
  return { from: start, to: end, insert, selStart: caret, selEnd: caret };
}

/* ---------- the images in a post ---------- */

export type BodyImage = { alt: string; caption: string; url: string };

// ![alt](url "caption"), allowing \-escapes and one level of (…) in the url
const IMAGE = /!\[((?:\\.|[^\]\\])*)\]\(\s*((?:\\.|[^\s()\\]|\([^\s()]*\))+)(?:\s+"((?:\\.|[^"\\])*)")?\s*\)/g;

const unescape = (s: string) => s.replace(/\\([!-/:-@[-`{-~])/g, "$1");

export function listImages(body: string): BodyImage[] {
  return [...body.matchAll(IMAGE)].map((m) => ({
    alt: unescape(m[1]),
    url: m[2],
    caption: unescape(m[3] ?? ""),
  }));
}

/* Backslashes everything markdown would read as formatting. A lone backtick
   is enough to stop an image being an image. */
export const escapeAlt = (s: string) => s.replace(/[\\[\]`*_~<&]/g, "\\$&");

export function setImageText(body: string, index: number, { alt, caption }: { alt: string; caption: string }): string {
  let i = -1;
  return body.replace(IMAGE, (whole, _alt: string, url: string) => {
    i += 1;
    if (i !== index) return whole;
    const a = escapeAlt(alt);
    const c = caption.replace(/[\\"`<&]/g, "\\$&");
    return `![${a}](${url}${c ? ` "${c}"` : ""})`;
  });
}
