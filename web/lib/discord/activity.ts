/**
 * Running as a Discord Activity: the app is framed on `<application id>.discordsays.com`, and Discord's proxy
 * is the only way out. The API is reached through the `/kp-api` URL mapping set in the Developer Portal.
 */
export const inDiscord = typeof window !== "undefined" && window.location.hostname.endsWith(".discordsays.com");

/** Rewrites an API or WebSocket URL to go through Discord's proxy; unchanged everywhere else. */
export function viaDiscord(url: string) {
  return inDiscord ? url.replace(/^(\w+):\/\/[^/]+/, `$1://${window.location.host}/kp-api`) : url;
}

/** A cookie set inside Discord's frame is third-party, so it must be partitioned to be kept at all. */
export function cookieFlags() {
  return inDiscord ? "samesite=None; secure; partitioned" : "samesite=Lax";
}

const clientId = () => window.location.hostname.split(".")[0];

async function connect() {
  const { DiscordSDK } = await import("@discord/embedded-app-sdk");
  const sdk = new DiscordSDK(clientId());
  await sdk.ready();
  // The frame cannot open other sites itself.
  document.addEventListener(
    "click",
    (event) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || !/^https?:$/.test(link.protocol) || link.host === window.location.host) return;
      event.preventDefault();
      void sdk.commands.openExternalLink({ url: link.href });
    },
    true,
  );
  return sdk;
}

let connection: ReturnType<typeof connect> | null = null;

/** The handshake runs once; Discord keeps its loading screen until it completes. */
export function discordSdk() {
  connection ??= connect().catch((error) => {
    connection = null;
    throw error;
  });
  return connection;
}

/** Asks Discord for a one-time code that the API exchanges for the person's Discord identity. */
export async function discordAuthCode() {
  const sdk = await discordSdk();
  const { code } = await sdk.commands.authorize({
    client_id: clientId(),
    response_type: "code",
    state: "",
    prompt: "none",
    scope: ["identify"],
  });
  return code;
}

export type DiscordActivityProof = { instance_id: string; code: string };

export async function discordActivityProof(): Promise<DiscordActivityProof> {
  const sdk = await discordSdk();
  return { instance_id: sdk.instanceId, code: await discordAuthCode() };
}
