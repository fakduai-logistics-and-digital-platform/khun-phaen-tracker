export type SshKeyType = "ed25519" | "rsa-4096" | "rsa-2048" | "ecdsa-p256";

export const SSH_KEY_TYPES: SshKeyType[] = ["ed25519", "rsa-4096", "rsa-2048", "ecdsa-p256"];

const encoder = new TextEncoder();

function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function uint32(value: number) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value);
  return out;
}

function sshString(value: Uint8Array | string) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  return concat(uint32(bytes.length), bytes);
}

/** SSH integers are signed, so a set high bit needs a leading zero byte. */
function mpint(bytes: Uint8Array) {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0) start++;
  const trimmed = bytes.subarray(start);
  return sshString(trimmed[0] & 0x80 ? concat(new Uint8Array(1), trimmed) : trimmed);
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64Url(value = "") {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}

async function keyParts(type: SshKeyType) {
  const algorithm =
    type === "ed25519"
      ? { name: "Ed25519" }
      : type === "ecdsa-p256"
        ? { name: "ECDSA", namedCurve: "P-256" }
        : {
            name: "RSASSA-PKCS1-v1_5",
            modulusLength: Number(type.slice(4)),
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: "SHA-256",
          };
  const pair = (await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);

  if (type === "ed25519") {
    const name = "ssh-ed25519";
    const pub = fromBase64Url(jwk.x);
    return {
      name,
      publicBlob: concat(sshString(name), sshString(pub)),
      privateFields: concat(sshString(name), sshString(pub), sshString(concat(fromBase64Url(jwk.d), pub))),
    };
  }

  if (type === "ecdsa-p256") {
    const name = "ecdsa-sha2-nistp256";
    const point = concat(new Uint8Array([4]), fromBase64Url(jwk.x), fromBase64Url(jwk.y));
    const publicBlob = concat(sshString(name), sshString("nistp256"), sshString(point));
    return { name, publicBlob, privateFields: concat(publicBlob, mpint(fromBase64Url(jwk.d))) };
  }

  const name = "ssh-rsa";
  const n = mpint(fromBase64Url(jwk.n));
  const e = mpint(fromBase64Url(jwk.e));
  const [d, qi, p, q] = [jwk.d, jwk.qi, jwk.p, jwk.q].map((v) => mpint(fromBase64Url(v)));
  return {
    name,
    publicBlob: concat(sshString(name), e, n),
    privateFields: concat(sshString(name), n, e, d, qi, p, q),
  };
}

/** Generates an unencrypted key pair in the formats `ssh-keygen` writes. */
export async function generateSshKey(type: SshKeyType, comment: string) {
  const { name, publicBlob, privateFields } = await keyParts(type);
  const check = crypto.getRandomValues(new Uint8Array(4));
  const body = concat(check, check, privateFields, sshString(comment));
  const padding = Uint8Array.from({ length: (8 - (body.length % 8)) % 8 }, (_, i) => i + 1);
  const file = concat(
    encoder.encode("openssh-key-v1\0"),
    sshString("none"),
    sshString("none"),
    sshString(""),
    uint32(1),
    sshString(publicBlob),
    sshString(concat(body, padding)),
  );
  const lines = toBase64(file).match(/.{1,70}/g) ?? [];

  return {
    publicKey: [name, toBase64(publicBlob), comment].filter(Boolean).join(" "),
    privateKey: `-----BEGIN OPENSSH PRIVATE KEY-----\n${lines.join("\n")}\n-----END OPENSSH PRIVATE KEY-----\n`,
  };
}
