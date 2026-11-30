"use client";
import * as React from "react";
import { supabase } from "@/lib/supabase/client";

/**
 * Escuta mudanças no banco em tempo real (respeitando as permissões do usuário).
 * Se a conexão cair, ao reconectar chamamos onChange para sincronizar o estado REAL.
 */
export function useRealtime(channel: string, tables: { table: string; filter?: string }[], onChange: () => void, enabled = true) {
  const cb = React.useRef(onChange);
  React.useEffect(() => { cb.current = onChange; });
  const key = JSON.stringify(tables);
  React.useEffect(() => {
    if (!enabled) return;
    const sb = supabase();
    let ch = sb.channel(`${channel}-${Math.random().toString(36).slice(2)}`);
    for (const t of tables) {
      ch = ch.on("postgres_changes" as never, { event: "*", schema: "public", table: t.table, ...(t.filter ? { filter: t.filter } : {}) } as never, () => cb.current());
    }
    let wasDown = false;
    ch.subscribe((status: string) => {
      if (status === "SUBSCRIBED" && wasDown) cb.current();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") wasDown = true;
    });
    const onOnline = () => cb.current();
    const onVisible = () => { if (document.visibilityState === "visible") cb.current(); };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => { sb.removeChannel(ch); window.removeEventListener("online", onOnline); document.removeEventListener("visibilitychange", onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, key, enabled]);
}
