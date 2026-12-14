"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DiscordActivityHome } from "@/components/discord/activity-home";
import { inDiscord } from "@/lib/discord/activity";

// Static export cannot issue a server redirect, so the home page forwards in the browser.
export default function Home() {
  const router = useRouter();
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    if (inDiscord) setFramed(true);
    else router.replace("/dashboard/");
  }, [router]);
  return framed ? <DiscordActivityHome /> : null;
}
