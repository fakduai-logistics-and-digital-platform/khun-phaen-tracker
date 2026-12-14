import { api } from "@/lib/api/apis";
import type { User } from "@/lib/auth/auth-provider";
import { discordAuthCode } from "@/lib/discord/activity";

export type DiscordSignInFailure = "not_linked" | "unavailable" | "generic";
export type DiscordSignInResult = { token: string; user: User } | { failure: DiscordSignInFailure };

/** Asks Discord who is in the Activity and signs in the one account that verified that Discord ID. */
export async function discordActivitySignIn(): Promise<DiscordSignInResult> {
  try {
    const res = await api.discord.activityLogin(await discordAuthCode());
    const data = await res.json();
    if (!res.ok) {
      return { failure: data.reason === "not_linked" || data.reason === "unavailable" ? data.reason : "generic" };
    }
    return {
      token: data.token,
      user: {
        id: data.id || "",
        email: data.email || "",
        user_id: data.user_id || "",
        role: data.role || "user",
        discord_id: data.discord_id,
        profile: data.profile,
      },
    };
  } catch (cause) {
    console.error("Discord sign-in failed:", cause);
    return { failure: "generic" };
  }
}
