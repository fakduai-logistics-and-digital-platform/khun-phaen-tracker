/// <reference lib="webworker" />
// Decodes with the browser, then resizes and encodes with the Squoosh codecs compiled to WebAssembly (jSquash),
// off the main thread so a slow AVIF encode does not freeze the page.
import type { ImageJob, ImageJobResult } from "./image-codecs";

async function decode(file: Blob) {
  const bitmap = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas in this browser");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

async function resize(image: ImageData, maxWidth: number | null) {
  if (!maxWidth || image.width <= maxWidth) return image;
  const { default: resizeImage } = await import("@jsquash/resize");
  const height = Math.max(1, Math.round((image.height * maxWidth) / image.width));
  return resizeImage(image, { width: maxWidth, height, method: "lanczos3" });
}

async function encode(image: ImageData, format: ImageJob["format"], quality: number) {
  switch (format) {
    case "webp":
      return (await import("@jsquash/webp")).encode(image, { quality });
    case "avif":
      // Speed 6 keeps a phone-sized photo to a few seconds on one thread; the page cannot use the threaded build.
      return (await import("@jsquash/avif")).encode(image, { quality, speed: 6 });
    case "jpeg":
      return (await import("@jsquash/jpeg")).encode(image, { quality });
    case "png":
      return (await import("@jsquash/oxipng")).optimise(image, { level: 2 });
  }
}

self.onmessage = async (event: MessageEvent<ImageJob>) => {
  const { id, file, format, quality, maxWidth } = event.data;
  try {
    const decoded = await decode(file);
    const image = await resize(decoded, maxWidth);
    const buffer = await encode(image, format, quality);
    const result: ImageJobResult = { id, ok: true, buffer, width: image.width, height: image.height };
    self.postMessage(result, { transfer: [buffer] });
  } catch (e) {
    const result: ImageJobResult = { id, ok: false, error: e instanceof Error ? e.message : String(e) };
    self.postMessage(result);
  }
};
