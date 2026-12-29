"use client";

const MAX_SIDE = 2000;
const KEEP_BYTES = 1024 * 1024;
const MAX_BYTES = 4 * 1024 * 1024;

/* Uploads an image for a post and answers with its public address. */
export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", await shrink(file));
  const res = await fetch("/api/desk/upload-image", { method: "POST", body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "upload failed");
  return body.url;
}

/* A phone photo is bigger than the server accepts and far bigger than a page
   needs. JPEGs are always redrawn, whatever their size, because redrawing
   drops the location a phone writes into them. */
async function shrink(file: File): Promise<File> {
  if (file.type === "image/gif") {
    // redrawing would keep only the first frame
    if (file.size > MAX_BYTES) throw new Error("that GIF is over 4MB — try a shorter or smaller one");
    return file;
  }

  let source: ImageBitmap;
  try {
    source = await createImageBitmap(file);
  } catch {
    throw new Error(`this browser can't open ${file.name || "that file"} — try a JPEG or PNG`);
  }

  const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
  const small = scale === 1 && file.size <= KEEP_BYTES;
  if (small && (file.type === "image/png" || file.type === "image/webp")) return file;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("couldn't resize that image");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();

  let blob = await toBlob(canvas, "image/webp");
  if (blob?.type !== "image/webp") {
    // Safari can't write WebP. JPEG has no transparency, so put the page's
    // background behind the picture rather than black.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#0f0d18";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    blob = await toBlob(canvas, "image/jpeg");
  }
  if (!blob || blob.size > MAX_BYTES) throw new Error("that image is too big even after shrinking");
  return new File([blob], "image", { type: blob.type });
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
}
