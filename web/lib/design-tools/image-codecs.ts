export type OutputFormat = "webp" | "avif" | "jpeg" | "png";
export const OUTPUT_FORMATS: OutputFormat[] = ["webp", "avif", "jpeg", "png"];
export const MIME: Record<OutputFormat, string> = {
  webp: "image/webp",
  avif: "image/avif",
  jpeg: "image/jpeg",
  png: "image/png",
};
const EXTENSION: Record<OutputFormat, string> = { webp: "webp", avif: "avif", jpeg: "jpg", png: "png" };

export type ImageJob = { id: number; file: Blob; format: OutputFormat; quality: number; maxWidth: number | null };
export type ImageJobResult =
  | { id: number; ok: true; buffer: ArrayBuffer; width: number; height: number }
  | { id: number; ok: false; error: string };

/** The input's own format when it is one the codecs write, so "keep format" still recompresses it. */
export function sameFormat(file: File): OutputFormat {
  const found = OUTPUT_FORMATS.find((f) => MIME[f] === file.type);
  return found ?? "webp";
}

export function outputName(name: string, format: OutputFormat) {
  const base = name.replace(/\.[^./]+$/, "") || "image";
  return `${base}.${EXTENSION[format]}`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, (result: ImageJobResult) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./image-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<ImageJobResult>) => {
      pending.get(event.data.id)?.(event.data);
      pending.delete(event.data.id);
    };
  }
  return worker;
}

/** Runs one image through the worker; jobs queue there in order. */
export function processImage(job: Omit<ImageJob, "id">): Promise<ImageJobResult> {
  const id = ++nextId;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    getWorker().postMessage({ ...job, id } satisfies ImageJob);
  });
}
