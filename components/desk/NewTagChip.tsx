"use client";

import { useState } from "react";
import { api, DeskTag } from "./api";
import { TAG_COLORS } from "@/lib/util";

const EXAMPLE = { mood: "e.g. Melancholy", lens: "e.g. Philosophy" };

/* Invent a mood or a lens while writing. Genres have no chip: TMDB supplies
   those. `onCreated` applies the new tag to whatever is open. */
export function NewTagChip({
  kind,
  existing,
  onCreated,
}: {
  kind: "mood" | "lens";
  existing: DeskTag[];
  onCreated: (tag: DeskTag) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function close() {
    setOpen(false);
    setName("");
    setError("");
  }

  async function create() {
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    setError("");
    try {
      const count = existing.filter((t) => t.kind === kind).length;
      const { tag } = await api<{ tag: DeskTag }>("/api/desk/tags", {
        method: "POST",
        json: { name: clean, kind, color: TAG_COLORS[count % TAG_COLORS.length], sort_order: count },
      });
      await onCreated(tag);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : `couldn't add that ${kind}`);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        className="chip"
        style={{ cursor: "pointer", background: "none", borderStyle: "dashed" }}
        onClick={() => setOpen(true)}
      >
        ＋ new {kind}
      </button>
    );
  }

  return (
    <span className="row" style={{ gap: 5 }}>
      <input
        className="input"
        autoFocus
        aria-label={`New ${kind} name`}
        placeholder={EXAMPLE[kind]}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); create(); }
          if (e.key === "Escape") close();
        }}
        style={{ width: 150, padding: "5px 10px" }}
      />
      <button className="chip chip--solid" style={{ cursor: "pointer" }} onClick={create} disabled={busy || !name.trim()}>
        {busy ? "…" : "add"}
      </button>
      <button className="chip" style={{ cursor: "pointer", background: "none" }} onClick={close} aria-label="Cancel">
        ✕
      </button>
      {error && <span className="mono-note" style={{ color: "var(--pink)" }}>{error}</span>}
    </span>
  );
}
