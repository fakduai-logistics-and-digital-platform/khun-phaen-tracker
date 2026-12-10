export type HmacAlg = "HS256" | "HS384" | "HS512";
export type HashName = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

export const HMAC_ALGS: HmacAlg[] = ["HS256", "HS384", "HS512"];
export const HASH_NAMES: HashName[] = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

const encoder = new TextEncoder();

export function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(value: string) {
  const normalized = value.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized), (c) => c.charCodeAt(0));
}

export function toBase64Url(bytes: Uint8Array) {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(data: string, secret: Uint8Array<ArrayBuffer>, hash: HashName) {
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
}

/** Returns a hex digest, or an HMAC when a secret is given. */
export async function digestHex(text: string, hash: HashName, secret: string) {
  const bytes = secret
    ? await hmac(text, encoder.encode(secret), hash)
    : new Uint8Array(await crypto.subtle.digest(hash, encoder.encode(text)));
  return toHex(bytes);
}

function jwtSignature(data: string, secret: string, alg: HmacAlg, secretIsBase64: boolean) {
  const key = secretIsBase64 ? fromBase64(secret) : encoder.encode(secret);
  return hmac(data, key, `SHA-${alg.slice(2)}` as HashName).then(toBase64Url);
}

export async function verifyJwt(token: string, secret: string, alg: HmacAlg, secretIsBase64: boolean) {
  const [header, payload, signature] = token.trim().split(".");
  return (await jwtSignature(`${header}.${payload}`, secret, alg, secretIsBase64)) === signature;
}

export async function signJwt(payload: object, secret: string, alg: HmacAlg, secretIsBase64: boolean) {
  const segment = (value: object) => toBase64Url(encoder.encode(JSON.stringify(value)));
  const data = `${segment({ alg, typ: "JWT" })}.${segment(payload)}`;
  return `${data}.${await jwtSignature(data, secret, alg, secretIsBase64)}`;
}

async function passwordKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Output is base64 of salt, IV and ciphertext, in that order. */
export async function aesEncrypt(text: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await passwordKey(password, salt);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(text)));
  return toBase64(new Uint8Array([...salt, ...iv, ...cipher]));
}

export async function aesDecrypt(payload: string, password: string) {
  const bytes = fromBase64(payload);
  const key = await passwordKey(password, bytes.slice(0, SALT_BYTES));
  const iv = bytes.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, bytes.slice(SALT_BYTES + IV_BYTES));
  return new TextDecoder().decode(plain);
}
