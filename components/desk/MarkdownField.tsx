"use client";

import { useRef, useState } from "react";
import { uploadImage } from "./images";
import { blockEdit, Edit, linePrefixEdit, linkEdit, listImages, setImageText, wrapEdit } from "@/lib/markdownEdit";

type Update = string | ((prev: string) => string);

const UPLOADING = "#uploading-";

type MakeEdit = (text: string, start: number, end: number) => Edit;

const BUTTONS: { label: string; title: string; key?: string; make: MakeEdit }[] = [
  { label: "B", title: "Bold (⌘B)", key: "b", make: (t, s, e) => wrapEdit(t, s, e, "**", "bold") },
  // underscores, so italic inside bold can't be mistaken for half of a **
  { label: "I", title: "Italic (⌘I)", key: "i", make: (t, s, e) => wrapEdit(t, s, e, "_", "italic") },
  { label: "Heading", title: "Heading", make: (t, s, e) => linePrefixEdit(t, s, e, "## ") },
  { label: "Quote", title: "Quote", make: (t, s, e) => linePrefixEdit(t, s, e, "> ") },
  { label: "List", title: "List", make: (t, s, e) => linePrefixEdit(t, s, e, "- ") },
  { label: "Link", title: "Link (⌘K)", key: "k", make: linkEdit },
];

/* The writing box: markdown with buttons for the common bits, and images by
   button, paste or drop. */
export function MarkdownField({
  value,
  onChange,
  onBusy,
}: {
  value: string;
  onChange: (next: Update) => void;
  /** true while an image is on its way, so the post isn't saved half-done */
  onBusy: (busy: boolean) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const uploads = useRef(0);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  /* Through the browser's own insert, so ⌘Z steps back over it. */
  function apply(e: Edit) {
    const ta = ref.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(e.from, e.to);
    const done = e.insert
      ? document.execCommand("insertText", false, e.insert)
      : document.execCommand("delete");
    if (!done) {
      ta.setRangeText(e.insert, e.from, e.to, "end");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    }
    ta.setSelectionRange(e.selStart, e.selEnd);
  }

  function edit(make: MakeEdit) {
    const ta = ref.current;
    if (ta) apply(make(ta.value, ta.selectionStart, ta.selectionEnd));
  }

  /* Swap a placeholder for the finished image without moving the cursor of
     someone who kept typing. */
  function settle(token: string, final: string) {
    const ta = ref.current;
    if (!ta || document.activeElement !== ta) {
      onChange((prev) => prev.replace(token, () => final));
      return;
    }
    const from = ta.value.indexOf(token);
    if (from === -1) return; // they deleted it while it uploaded
    const to = from + token.length;
    const shift = (n: number) => (n >= to ? n + final.length - token.length : Math.min(n, from));
    apply({ from, to, insert: final, selStart: shift(ta.selectionStart), selEnd: shift(ta.selectionEnd) });
  }

  async function addImages(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name));
    if (!images.length) {
      setError("that isn't an image");
      return;
    }
    setError("");
    const track = (n: number) => {
      uploads.current += n;
      setPending(uploads.current);
      onBusy(uploads.current > 0);
    };
    track(images.length);
    const jobs = images.map((file) => {
      const token = `![](${UPLOADING}${crypto.randomUUID()})`;
      edit((text, s, e) => blockEdit(text, s, e, token));
      return { file, token };
    });
    await Promise.all(
      jobs.map(async ({ file, token }) => {
        try {
          settle(token, `![](${await uploadImage(file)})`);
        } catch (e) {
          settle(token, "");
          setError(e instanceof Error ? e.message : "upload failed");
        } finally {
          track(-1);
        }
      })
    );
  }

  // keep each image's place in the full list: that's what setImageText counts by
  const images = listImages(value)
    .map((image, index) => ({ ...image, index }))
    .filter((image) => !image.url.startsWith(UPLOADING));

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 5 }} role="toolbar" aria-label="Formatting">
        {BUTTONS.map((b) => (
          <button
            key={b.label}
            type="button"
            className="chip"
            title={b.title}
            style={{
              cursor: "pointer",
              background: "none",
              fontWeight: b.label === "B" ? 800 : undefined,
              fontStyle: b.label === "I" ? "italic" : undefined,
            }}
            // keep the text selected while the button is pressed
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => edit(b.make)}
          >
            {b.label}
          </button>
        ))}
        <label className="chip" style={{ cursor: "pointer" }}>
          ＋ image
          <input
            type="file"
            accept="image/*"
            multiple
            style={{ display: "none" }}
            onChange={(e) => {
              addImages([...(e.target.files ?? [])]);
              e.target.value = ""; // so the same file can be picked again
            }}
          />
        </label>
        {pending > 0 && (
          <span className="mono-note" style={{ color: "var(--amber)" }}>
            uploading {pending} image{pending === 1 ? "" : "s"}…
          </span>
        )}
        {error && <span className="mono-note" role="alert" style={{ color: "var(--pink)" }}>{error}</span>}
      </div>

      <textarea
        ref={ref}
        className="input"
        rows={22}
        aria-label="Post body"
        placeholder={"Write in markdown. Paste or drop an image anywhere."}
        value={value}
        style={dragging ? { borderColor: "var(--amber)", borderStyle: "dashed" } : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
          const button = BUTTONS.find((b) => b.key === e.key.toLowerCase());
          if (!button) return;
          e.preventDefault();
          edit(button.make);
        }}
        onPaste={(e) => {
          const files = [...e.clipboardData.files];
          // text copied from a document can bring a picture of itself along
          if (!files.length || e.clipboardData.getData("text/plain")) return;
          e.preventDefault();
          addImages(files);
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          setDragging(false);
          const files = [...e.dataTransfer.files];
          if (!files.length) return;
          e.preventDefault();
          addImages(files);
        }}
      />

      {images.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <span className="label" style={{ fontSize: 10 }}>Images in this post</span>
          {images.map((image) => {
            const set = (patch: Partial<typeof image>) =>
              onChange((prev) => setImageText(prev, image.index, { ...image, ...patch }));
            return (
              <div className="gl row" key={image.index} style={{ padding: 8, gap: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt=""
                  style={{ width: 84, height: 64, objectFit: "cover", borderRadius: 8, flex: "none" }}
                />
                <div className="col" style={{ gap: 5, flex: 1, minWidth: 0 }}>
                  <input
                    className="input"
                    aria-label="Caption"
                    placeholder="caption, shown under the image (optional)"
                    value={image.caption}
                    onChange={(e) => set({ caption: e.target.value })}
                    style={{ padding: "6px 10px" }}
                  />
                  <input
                    className="input"
                    aria-label="Description"
                    placeholder="describe it for readers who can't see it"
                    value={image.alt}
                    onChange={(e) => set({ alt: e.target.value })}
                    style={{ padding: "6px 10px" }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
