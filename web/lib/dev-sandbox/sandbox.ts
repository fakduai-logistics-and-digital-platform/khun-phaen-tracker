"use client";

import type { KernelHandle, TailscaleControlState, TailscaleEvent, TailscaleState } from "unkernel/web";
import { withBase } from "@/lib/base-path";
import { get, writable } from "@/lib/store";
import manifest from "./packages.json";

type UnkernelSdk = typeof import("unkernel/web");

export type SandboxService = keyof typeof manifest.services;
export const SANDBOX_SERVICES = Object.keys(manifest.services) as SandboxService[];
export const servicePort = (service: SandboxService) => manifest.services[service].port;
const requires = (service: SandboxService) => manifest.services[service].requires as SandboxService[];
const dependents = (service: SandboxService) => SANDBOX_SERVICES.filter((s) => requires(s).includes(service));

export type MachinePhase = "off" | "booting" | "on" | "error";
export type ServicePhase = "stopped" | "starting" | "running" | "stopping" | "error";
export type ServiceState = { phase: ServicePhase; error?: string };

export type SandboxTailscale = {
  state: TailscaleState;
  /** MagicDNS name, once the node is registered. */
  name: string;
  address: string | null;
  authURL: string | null;
  error: string | null;
};

/** What this browser remembers between visits: the tailnet identity and the services' password. */
export type SavedMachine = { hostname: string; password: string; login: TailscaleControlState | null };

export type SandboxState = {
  machine: MachinePhase;
  error: string | null;
  tailscale: SandboxTailscale | null;
  saved: SavedMachine | null;
  services: Record<SandboxService, ServiceState>;
};

const ASSETS = "/dev-sandbox";
const STORAGE_KEY = "kp-dev-sandbox";
// The browser has no socket access, so non-tailnet traffic needs a Wisp proxy. The sandbox only serves
// tailnet peers, so the proxy is a placeholder that is never contacted.
const NO_WISP = "wss://wisp.invalid/";
const PG_DATA = "/var/lib/kp-postgres";
const PSQL = "psql -U postgres -h /run/postgresql -Atc";
/** The user NATS and Mosquitto require; Postgres and FerretDB use "postgres". */
export const SERVICE_USER = "kp";

// Each command gets the password as $1; success is exit 0 with `ready` in stdout.
const COMMANDS: Record<SandboxService, { start: string; stop: string; ready: string }> = {
  redis: {
    start:
      "redis-server --daemonize yes --protected-mode no --requirepass \"$1\" --save '' --appendonly no >/dev/null && " +
      'sleep 1 && redis-cli -a "$1" --no-auth-warning ping',
    stop: 'redis-cli -a "$1" --no-auth-warning shutdown nosave >/dev/null 2>&1; sleep 0.5; ! redis-cli -a "$1" --no-auth-warning ping >/dev/null 2>&1 && echo down',
    ready: "PONG",
  },
  postgres: {
    start: [
      "sudo mkdir -p /run/postgresql " + PG_DATA,
      "sudo chown user /run/postgresql " + PG_DATA,
      `{ [ -f ${PG_DATA}/PG_VERSION ] || { printf '%s\\n' "$1" > /tmp/kp-pgpass && ` +
        `initdb -D ${PG_DATA} -U postgres --auth-local=trust --auth-host=scram-sha-256 --pwfile=/tmp/kp-pgpass -E UTF8 >/dev/null && ` +
        `rm -f /tmp/kp-pgpass && echo 'host all all 0.0.0.0/0 scram-sha-256' >> ${PG_DATA}/pg_hba.conf && ` +
        // TimescaleDB must be preloaded; telemetry is off because the machine has no internet of its own.
        `printf "shared_preload_libraries = 'timescaledb'\\ntimescaledb.telemetry_level = off\\n" >> ${PG_DATA}/postgresql.conf; }; }`,
      `pg_ctl -D ${PG_DATA} -o "-c listen_addresses='*'" -l /tmp/kp-postgres.log -w start >/dev/null`,
      `${PSQL} 'select 42'`,
    ].join(" && "),
    stop: `pg_ctl -D ${PG_DATA} stop -m fast >/dev/null && echo down`,
    ready: "42",
  },
  // FerretDB v1 keeps documents in Postgres and passes the client's user and password through to it,
  // so a client without the password is refused by Postgres.
  mongodb: {
    start: [
      `{ ${PSQL} "select 1 from pg_database where datname='ferretdb'" | grep -q 1 || createdb -U postgres -h /run/postgresql ferretdb; }`,
      "(nohup ferretdb --postgresql-url=postgres://127.0.0.1:5432/ferretdb --listen-addr=:27017 --telemetry=disable --log-level=warn >/tmp/kp-ferretdb.log 2>&1 &)",
      "for i in $(seq 1 60); do nc -z 127.0.0.1 27017 && echo ready && exit 0; sleep 0.5; done; tail -5 /tmp/kp-ferretdb.log; exit 1",
    ].join(" && "),
    stop: "pkill -x ferretdb; for i in $(seq 1 20); do nc -z 127.0.0.1 27017 || { echo down; exit 0; }; sleep 0.25; done; exit 1",
    ready: "ready",
  },
  nats: {
    start: [
      `(nohup nats-server -a 0.0.0.0 -p 4222 --user ${SERVICE_USER} --pass "$1" >/tmp/kp-nats.log 2>&1 &)`,
      "for i in $(seq 1 40); do nc -z 127.0.0.1 4222 && echo ready && exit 0; sleep 0.25; done; tail -5 /tmp/kp-nats.log; exit 1",
    ].join(" && "),
    stop: "pkill -x nats-server; for i in $(seq 1 20); do nc -z 127.0.0.1 4222 || { echo down; exit 0; }; sleep 0.25; done; exit 1",
    ready: "ready",
  },
  mqtt: {
    start: [
      "printf 'listener 1883 0.0.0.0\\nallow_anonymous false\\npassword_file /tmp/kp-mosquitto.passwd\\n' > /tmp/kp-mosquitto.conf",
      "rm -f /tmp/kp-mosquitto.passwd && touch /tmp/kp-mosquitto.passwd && chmod 600 /tmp/kp-mosquitto.passwd",
      `mosquitto_passwd -b /tmp/kp-mosquitto.passwd ${SERVICE_USER} "$1"`,
      "mosquitto -c /tmp/kp-mosquitto.conf -d",
      "for i in $(seq 1 40); do nc -z 127.0.0.1 1883 && echo ready && exit 0; sleep 0.25; done; exit 1",
    ].join(" && "),
    stop: "pkill -x mosquitto; for i in $(seq 1 20); do nc -z 127.0.0.1 1883 || { echo down; exit 0; }; sleep 0.25; done; exit 1",
    ready: "ready",
  },
  // Manticore has no login of its own, so it listens on loopback only and nginx puts basic auth in front of
  // its HTTP API on the public port. The MySQL protocol port is not exposed for the same reason.
  search: {
    start: [
      "mkdir -p /tmp/kp-manticore/data /tmp/kp-nginx/logs",
      "printf 'searchd {\\n  listen = 127.0.0.1:19308:http\\n  log = /tmp/kp-manticore/searchd.log\\n  query_log = /tmp/kp-manticore/query.log\\n  pid_file = /tmp/kp-manticore/searchd.pid\\n  data_dir = /tmp/kp-manticore/data\\n}\\n' > /tmp/kp-manticore/manticore.conf",
      "searchd -c /tmp/kp-manticore/manticore.conf >/tmp/kp-manticore/start.log 2>&1",
      `printf '${SERVICE_USER}:{PLAIN}%s\\n' "$1" > /tmp/kp-nginx/htpasswd`,
      "chmod 600 /tmp/kp-nginx/htpasswd",
      "printf 'pid /tmp/kp-nginx/nginx.pid;\\nerror_log /tmp/kp-nginx/logs/error.log;\\nevents {}\\nhttp {\\n  access_log off;\\n  client_body_temp_path /tmp/kp-nginx/body;\\n  proxy_temp_path /tmp/kp-nginx/proxy;\\n  fastcgi_temp_path /tmp/kp-nginx/fastcgi;\\n  uwsgi_temp_path /tmp/kp-nginx/uwsgi;\\n  scgi_temp_path /tmp/kp-nginx/scgi;\\n  server {\\n    listen 9308;\\n    location / {\\n      auth_basic \"manticore\";\\n      auth_basic_user_file /tmp/kp-nginx/htpasswd;\\n      proxy_pass http://127.0.0.1:19308;\\n    }\\n  }\\n}\\n' > /tmp/kp-nginx/nginx.conf",
      "nginx -p /tmp/kp-nginx -c /tmp/kp-nginx/nginx.conf -e /tmp/kp-nginx/logs/error.log",
      "for i in $(seq 1 80); do nc -z 127.0.0.1 19308 && nc -z 127.0.0.1 9308 && echo ready && exit 0; sleep 0.25; done; tail -5 /tmp/kp-manticore/start.log; exit 1",
    ].join(" && "),
    stop: [
      "nginx -p /tmp/kp-nginx -c /tmp/kp-nginx/nginx.conf -s stop 2>/dev/null",
      "searchd -c /tmp/kp-manticore/manticore.conf --stopwait >/dev/null 2>&1",
      "for i in $(seq 1 20); do nc -z 127.0.0.1 9308 || nc -z 127.0.0.1 19308 || { echo down; exit 0; }; sleep 0.25; done; exit 1",
    ].join("; "),
    ready: "ready",
  },
};

const stoppedServices = () =>
  Object.fromEntries(SANDBOX_SERVICES.map((s) => [s, { phase: "stopped" }])) as Record<SandboxService, ServiceState>;

export const sandbox = writable<SandboxState>({
  machine: "off",
  error: null,
  tailscale: null,
  saved: null,
  services: stoppedServices(),
});

// The machine lives at module level so it keeps running while the user moves around the app.
let vm: KernelHandle | null = null;
let generation = 0;
let installed = new Set<SandboxService>();
let queue: Promise<unknown> = Promise.resolve();
let savedLoaded = false;
let autoConnected = false;

function patch(next: Partial<SandboxState>) {
  sandbox.update((s) => ({ ...s, ...next }));
}
function setService(service: SandboxService, state: ServiceState) {
  sandbox.update((s) => ({ ...s, services: { ...s.services, [service]: state } }));
}
function serialize<T>(task: () => Promise<T>) {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

function readSaved(): SavedMachine | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedMachine) : null;
  } catch {
    return null;
  }
}
function writeSaved(saved: SavedMachine | null) {
  patch({ saved });
  try {
    if (saved) localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Without storage the machine still works; it just asks for a login again next visit. */
  }
}

let sdkPromise: Promise<UnkernelSdk> | null = null;
function loadSdk() {
  // Loaded at run time from public/dev-sandbox (scripts/sync-dev-sandbox.mjs) so the kernel stays out of the bundle.
  sdkPromise ??= import(/* @vite-ignore */ withBase(`${ASSETS}/sdk/web.mjs`)) as Promise<UnkernelSdk>;
  return sdkPromise;
}
function assetUrl(path: string) {
  return new URL(withBase(`${ASSETS}/${path}`), window.location.href).href;
}
function randomSecret(bytes = 12) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}
export function defaultSandboxHostname() {
  return `kp-dev-${randomSecret(2)}`;
}

async function fetchFile(file: string, gzip: boolean) {
  const res = await fetch(assetUrl(`files/${file}${gzip ? ".gz" : ""}`));
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // A host may already have undone the gzip with Content-Encoding; only inflate real gzip data.
  if (!gzip || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const inflated = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(inflated).arrayBuffer());
}

function onTailscale(event: TailscaleEvent) {
  if (event.type === "state") {
    const saved = get(sandbox).saved;
    if (saved) writeSaved({ ...saved, login: event.state });
    return;
  }
  if (event.type !== "status") return;
  const s = event.status;
  const next: SandboxTailscale = {
    state: s.state,
    name: s.name,
    address: s.addresses.find((a) => !a.includes(":")) ?? null,
    authURL: s.authURL ?? null,
    error: s.error ?? null,
  };
  // Status events also carry traffic counters; only notify when what the page shows changes.
  const prev = get(sandbox).tailscale;
  if (
    prev &&
    prev.state === next.state &&
    prev.name === next.name &&
    prev.address === next.address &&
    prev.authURL === next.authURL &&
    prev.error === next.error
  ) {
    return;
  }
  patch({ tailscale: next });
}

/** Reads the remembered machine once, and reconnects it on the first visit of this page load. */
export function initSandbox() {
  if (!savedLoaded) {
    savedLoaded = true;
    patch({ saved: readSaved() });
  }
  const { saved, machine } = get(sandbox);
  if (!autoConnected && saved?.login && machine === "off") {
    autoConnected = true;
    void connect({ hostname: saved.hostname, authKey: "" });
  }
}

export async function connect({ hostname, authKey }: { hostname: string; authKey: string }) {
  if (vm || get(sandbox).machine === "booting") return;
  autoConnected = true;
  const run = ++generation;
  const stale = () => run !== generation;
  const prior = get(sandbox).saved;
  // A new name is a new tailnet machine, so an earlier login does not carry over.
  const saved: SavedMachine =
    prior && prior.hostname === hostname ? prior : { hostname, password: randomSecret(), login: null };
  writeSaved(saved);
  patch({ machine: "booting", error: null, tailscale: null, services: stoppedServices() });
  try {
    const sdk = await loadSdk();
    const support = await sdk.checkSupport();
    if (!support.ok) throw new Error(support.problems.join("; "));
    const kernel = await sdk.createKernel({
      distro: assetUrl("alpine.erofs"),
      net: {
        kind: "net",
        backend: { kind: "wisp", servers: NO_WISP },
        tailscale: {
          hostname,
          ...(saved.login ? { state: saved.login } : {}),
          ...(authKey.trim() ? { authKey: authKey.trim() } : {}),
        },
      },
      onTailscale,
    });
    if (stale()) {
      void kernel.stop();
      return;
    }
    vm = kernel;
    installed = new Set();
    patch({ machine: "on" });
  } catch (e) {
    if (stale()) return;
    patch({ machine: "error", error: e instanceof Error ? e.message : String(e) });
  }
}

export function disconnect() {
  generation++;
  void vm?.stop();
  vm = null;
  installed = new Set();
  queue = Promise.resolve();
  patch({ machine: "off", error: null, tailscale: null, services: stoppedServices() });
}

/** Disconnects and drops the remembered login and password; the next connect is a new machine. */
export function forgetMachine() {
  disconnect();
  writeSaved(null);
}

async function exec(command: string) {
  const kernel = vm;
  const password = get(sandbox).saved?.password;
  if (!kernel || !password) throw new Error("The machine is not running");
  return kernel.exec("sh", ["-c", command, "sh", password]);
}

async function install(service: SandboxService) {
  if (installed.has(service) || !vm) return;
  const files: Record<string, Uint8Array> = {};
  for (const entry of manifest.services[service].files) {
    files[entry.file] = await fetchFile(entry.file, "gzip" in entry && entry.gzip);
  }
  await vm.mount(`/mnt/kp-${service}`, files);
  const command =
    service === "mongodb"
      ? "sudo install -m755 /mnt/kp-mongodb/ferretdb-linux-arm64 /usr/local/bin/ferretdb"
      : `sudo apk add --no-network -q /mnt/kp-${service}/*.apk`;
  const result = await exec(command);
  if (result.exitCode !== 0) throw new Error(result.stderr.trim() || `install exit ${result.exitCode}`);
  installed.add(service);
}

async function runStart(service: SandboxService) {
  if (get(sandbox).services[service].phase === "running") return;
  for (const dep of requires(service)) await runStart(dep);
  const run = generation;
  setService(service, { phase: "starting" });
  try {
    await install(service);
    const result = await exec(COMMANDS[service].start);
    if (run !== generation) return;
    if (result.exitCode !== 0 || !result.stdout.includes(COMMANDS[service].ready)) {
      throw new Error((result.stderr || result.stdout).trim() || `exit ${result.exitCode}`);
    }
    setService(service, { phase: "running" });
  } catch (e) {
    if (run !== generation) return;
    setService(service, { phase: "error", error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

async function runStop(service: SandboxService) {
  if (get(sandbox).services[service].phase !== "running") return;
  for (const dep of dependents(service)) await runStop(dep);
  const run = generation;
  setService(service, { phase: "stopping" });
  const result = await exec(COMMANDS[service].stop).catch((e: unknown) => ({
    exitCode: 1,
    stdout: "",
    stderr: e instanceof Error ? e.message : String(e),
  }));
  if (run !== generation) return;
  setService(
    service,
    result.stdout.includes("down")
      ? { phase: "stopped" }
      : { phase: "error", error: result.stderr.trim() || `exit ${result.exitCode}` },
  );
}

export function startService(service: SandboxService) {
  return serialize(() => runStart(service)).catch(() => undefined);
}
export function stopService(service: SandboxService) {
  return serialize(() => runStop(service));
}
