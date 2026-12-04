"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RetroActivityLobby } from "@/components/retro/retro-activity-lobby";
import { inDiscord } from "@/lib/discord/activity";

// Static export cannot issue a server redirect, so the home page forwards in the browser.
export default function Home() {
  const router = useRouter();
  const [showLobby, setShowLobby] = useState(false);
  useEffect(() => {
    if (inDiscord) setShowLobby(true);
    else router.replace("/dashboard/");
  }, [router]);
  return showLobby ? <RetroActivityLobby /> : null;
}
