// A photo, made ready on the phone before it is kept: shrunk to a size that
// still looks sharp full screen, turned the right way up, and saved as a new
// JPEG. Drawing it afresh leaves behind everything the camera wrote into the
// file, including where it was taken. Browser only.

/** Long edge of the kept photo. Sharp on a phone held either way, and a fraction of the camera's file. */
export const FULL_EDGE = 1600;
/** Long edge of the small copy used in strips and grids. */
export const THUMB_EDGE = 560;
/** What the server takes (lib/jar/photos.ts), with a little room to spare. */
const TARGET_BYTES = 640_000;

export interface Prepared {
  full: Blob;
  thumb: Blob;
  w: number;
  h: number;
}

type Source = ImageBitmap | HTMLImageElement;

async function decode(file: Blob): Promise<Source> {
  // The modern way reads the file's own "which way is up" note. The fallback is an <img>, which does the same.
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // some files only an <img> can read
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const sizeOf = (src: Source) => ("naturalWidth" in src ? { w: src.naturalWidth, h: src.naturalHeight } : { w: src.width, h: src.height });

function draw(src: Source, edge: number): HTMLCanvasElement {
  const { w, h } = sizeOf(src);
  const scale = Math.min(1, edge / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/jpeg", quality));

/** Shrinks and re-saves one picked file. Throws when the file is not a picture this phone can read. */
export async function prepare(file: Blob): Promise<Prepared> {
  const src = await decode(file);
  try {
    if (Math.min(sizeOf(src).w, sizeOf(src).h) < 1) throw new Error("empty image");
    let canvas = draw(src, FULL_EDGE);
    let full = await toJpeg(canvas, 0.82);
    // A very busy picture can still be heavy: a little more squeeze, then a little smaller.
    if (full.size > TARGET_BYTES) full = await toJpeg(canvas, 0.68);
    if (full.size > TARGET_BYTES) {
      canvas = draw(src, 1200);
      full = await toJpeg(canvas, 0.7);
    }
    const thumb = await toJpeg(draw(src, THUMB_EDGE), 0.72);
    return { full, thumb, w: canvas.width, h: canvas.height };
  } finally {
    if ("close" in src) src.close();
  }
}

/** The small copy of a photo that arrived from the other phone. */
export async function thumbOf(full: Blob): Promise<Blob> {
  const src = await decode(full);
  try {
    return await toJpeg(draw(src, THUMB_EDGE), 0.72);
  } finally {
    if ("close" in src) src.close();
  }
}
