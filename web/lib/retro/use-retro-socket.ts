"use client";

import { viaDiscord } from "@/lib/discord/activity";
import { useEffect, useRef } from "react";
import { api, API_BASE_URL } from "@/lib/api/apis";

const WS_BASE = viaDiscord(
  process.env.NEXT_PUBLIC_WS_URL || API_BASE_URL.replace(/^http/, "ws").replace(/\/api\/?$/, "/ws"),
);
const RETRY_MS = 3000;

/**
 * Live updates from the shared retro room. Separate from the workspace socket so a retro does not
 * depend on which workspace is open. Events only say that something changed; `onChange` refetches.
 * It also fires after a reconnect, since events may have been missed while offline.
 */
export function useRetroSocket(onChange: (event: { action: string; id?: string }) => void, enabled = true) {
  const callback = useRef(onChange);
  callback.current = onChange;

  useEffect(() => {
    if (!enabled) return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let reconnecting = false;

    async function open() {
      if (stopped) return;
      try {
        const res = await api.retros.realtimeTicket();
        if (res.status === 401 || res.status === 403 || stopped) return;
        if (!res.ok) throw new Error("ticket");
        const { ticket } = await res.json();
        if (typeof ticket !== "string" || stopped) return;
        const url = new URL(WS_BASE);
        url.searchParams.set("ticket", ticket);
        socket = new WebSocket(url.href);
        socket.onopen = () => {
          if (reconnecting) callback.current({ action: "refresh" });
          reconnecting = false;
        };
        socket.onmessage = (message) => {
          try {
            const frame = JSON.parse(message.data);
            if (frame.type !== "data" || typeof frame.data !== "string") return;
            const event = JSON.parse(frame.data);
            if (event.entity === "retro") callback.current({ action: event.action, id: event.id });
          } catch {
            /* Ignore malformed transport messages. */
          }
        };
        socket.onclose = retry;
        socket.onerror = () => socket?.close();
      } catch {
        retry();
      }
    }

    function retry() {
      if (stopped) return;
      reconnecting = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void open(), RETRY_MS);
    }

    void open();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [enabled]);
}
