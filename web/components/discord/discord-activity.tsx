"use client";

import { useEffect } from "react";
import { discordSdk, inDiscord } from "@/lib/discord/activity";

/** Completes the Activity handshake on whichever page Discord loads first. */
export function DiscordActivity() {
  useEffect(() => {
    if (inDiscord) void discordSdk().catch((error) => console.error("Discord Activity handshake failed:", error));
  }, []);
  return null;
}
