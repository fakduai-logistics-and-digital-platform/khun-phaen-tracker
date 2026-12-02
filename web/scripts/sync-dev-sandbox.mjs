// Puts what the Dev sandbox page boots into public/dev-sandbox/ (git-ignored): the unkernel browser SDK and
// kernel from node_modules, the Alpine image (fetchDistro checks it against the release's SHA-256), and each
// service's files (Alpine packages, the FerretDB binary), checked against the hashes pinned in
// lib/dev-sandbox/packages.json. Files marked gzip are stored compressed and inflated by the page.
// Runs before dev, build and build:pages.
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { fetchDistro } from "unkernel/node";
import manifest from "../lib/dev-sandbox/packages.json" with { type: "json" };

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(web, "public/dev-sandbox");
const sdk = join(web, "node_modules/unkernel/dist");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function syncFile({ file, sha256: expected, url, gzip }) {
  const target = join(out, "files", gzip ? `${file}.gz` : file);
  if (existsSync(target)) {
    const stored = await readFile(target);
    if (sha256(gzip ? gunzipSync(stored) : stored) === expected) return;
  }
  const source = url ?? `${manifest.mirror}/${file}`;
  const res = await fetch(source);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status} from ${source}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== expected) throw new Error(`${file}: SHA-256 ${actual} does not match the pinned ${expected}`);
  await writeFile(target, gzip ? gzipSync(bytes, { level: 9 }) : bytes);
}

await rm(join(out, "apk"), { recursive: true, force: true });
await mkdir(join(out, "files"), { recursive: true });
await rm(join(out, "sdk"), { recursive: true, force: true });
await mkdir(join(out, "sdk"), { recursive: true });
await cp(join(sdk, "web.mjs"), join(out, "sdk/web.mjs"));
await cp(join(sdk, "unkernel.wasm"), join(out, "sdk/unkernel.wasm"));
await cp(join(sdk, "_chunks"), join(out, "sdk/_chunks"), { recursive: true });
const distro = await fetchDistro("alpine", { cacheDir: join(web, "node_modules/.cache/unkernel") });
await cp(distro, join(out, "alpine.erofs"));
for (const file of Object.values(manifest.services).flatMap((s) => s.files)) await syncFile(file);
console.log(`dev-sandbox: ready in ${out}`);
