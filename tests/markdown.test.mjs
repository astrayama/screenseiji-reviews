import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown } from "../lib/markdown.ts";
import { wrapEdit, linePrefixEdit, linkEdit, blockEdit, applyEdit, listImages, setImageText } from "../lib/markdownEdit.ts";

test("an image with a caption becomes a figure", () => {
  const html = renderMarkdown('![A red door](https://x.test/a.jpg "The door, again")');
  assert.match(html, /<figure>/);
  assert.match(html, /<img[^>]+src="https:\/\/x\.test\/a\.jpg"[^>]+alt="A red door"/);
  assert.match(html, /<figcaption>The door, again<\/figcaption>/);
  assert.doesNotMatch(html, /<p>\s*<figure/);
});

test("an image without a caption stays a plain image, and text is untouched", () => {
  assert.doesNotMatch(renderMarkdown("![a](https://x.test/a.jpg)"), /figcaption/);
  assert.equal(renderMarkdown("Hello **you**").trim(), "<p>Hello <strong>you</strong></p>");
  assert.equal(renderMarkdown(null), "");
});

test("markup in a caption or description can't break out of the page", () => {
  const html = renderMarkdown('![a "b" <i>](https://x.test/a.jpg "<b>c</b>")');
  assert.doesNotMatch(html, /<b>c<\/b>/);
  assert.doesNotMatch(html, /alt="a "b"/);
});

test("captions with quotes, brackets and backslashes survive a round trip", () => {
  const body = "Before\n\n![](https://x.test/a.jpg)\n\nAfter";
  const caption = 'She says "no" [twice] \\ leaves';
  const alt = "Door [red]";
  const next = setImageText(body, 0, { alt, caption });
  assert.deepEqual(listImages(next).map(({ alt, caption, url }) => ({ alt, caption, url })), [
    { alt, caption, url: "https://x.test/a.jpg" },
  ]);
  const html = renderMarkdown(next);
  assert.match(html, /<figcaption>She says &quot;no&quot; \[twice\] \\ leaves<\/figcaption>/);
  assert.match(html, /alt="Door \[red\]"/);
  assert.ok(next.startsWith("Before\n\n![") && next.endsWith(")\n\nAfter"));
});

test("changing one image leaves the others alone, and a cleared caption goes away", () => {
  const body = '![one](u1 "c1")\n\n![two](u2 "c2")';
  assert.equal(setImageText(body, 1, { alt: "two", caption: "" }), '![one](u1 "c1")\n\n![two](u2)');
});

test("bold wraps the selection, and pressing it again unwraps", () => {
  const on = applyEdit("say hello now", wrapEdit("say hello now", 4, 9, "**", "bold"));
  assert.equal(on.text, "say **hello** now");
  assert.equal(on.text.slice(on.selStart, on.selEnd), "hello");
  const off = applyEdit(on.text, wrapEdit(on.text, on.selStart, on.selEnd, "**", "bold"));
  assert.equal(off.text, "say hello now");
  assert.equal(off.text.slice(off.selStart, off.selEnd), "hello");
});

test("bold with nothing selected leaves a word to type over", () => {
  const r = applyEdit("", wrapEdit("", 0, 0, "**", "bold"));
  assert.equal(r.text, "**bold**");
  assert.equal(r.text.slice(r.selStart, r.selEnd), "bold");
});

test("line buttons work on every selected line, and toggle off", () => {
  const src = "one\ntwo\nthree";
  const on = applyEdit(src, linePrefixEdit(src, 1, 5, "- "));
  assert.equal(on.text, "- one\n- two\nthree");
  assert.equal(applyEdit(on.text, linePrefixEdit(on.text, on.selStart, on.selEnd, "- ")).text, src);
});

test("a link keeps the words and leaves the address selected", () => {
  const r = applyEdit("read this", linkEdit("read this", 5, 9));
  assert.equal(r.text, "read [this](https://)");
  assert.equal(r.text.slice(r.selStart, r.selEnd), "https://");
});

test("an image lands on its own paragraph wherever the cursor is", () => {
  assert.equal(applyEdit("ab", blockEdit("ab", 1, 1, "![](u)")).text, "a\n\n![](u)\n\nb");
  assert.equal(applyEdit("a\n\n", blockEdit("a\n\n", 3, 3, "![](u)")).text, "a\n\n![](u)\n\n");
  assert.equal(applyEdit("", blockEdit("", 0, 0, "![](u)")).text, "![](u)\n\n");
});

test("typing on after an image starts a new paragraph, so the caption still works", () => {
  const src = "First.\n\nLast.";
  const r = applyEdit(src, blockEdit(src, 6, 6, '![](u "c")'));
  const typed = r.text.slice(0, r.selEnd) + "Middle." + r.text.slice(r.selEnd);
  const html = renderMarkdown(typed);
  assert.match(html, /<figcaption>c<\/figcaption>/);
  assert.match(html, /<p>Middle\.<\/p>\n<p>Last\.<\/p>/);
});

test("an image survives any punctuation in its description and caption", () => {
  const url = "https://x.test/blog/a.webp";
  for (const alt of ["Roy`s face", "*Alien* poster", "a _b_ ~c~ <i> & d", "[x] \\ (y)"]) {
    for (const caption of ["", "it`s \"here\"", "`code` & <b>", "*stars* \\ ]"]) {
      const body = setImageText(`![](${url})`, 0, { alt, caption });
      assert.deepEqual(listImages(body), [{ alt, caption, url }]);
      const html = renderMarkdown(body);
      const plain = (s) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
      assert.equal(plain(html.match(/alt="([^"]*)"/)?.[1] ?? `no image: ${html}`), alt);
      if (caption) assert.equal(plain(html.match(/<figcaption>(.*)<\/figcaption>/)?.[1] ?? `no caption: ${html}`), caption);
    }
  }
});
