"use client";
import * as React from "react";

/**
 * Relógio corrigido pela hora do SERVIDOR (o relógio do celular pode estar errado).
 * Recebe o "server_now" devolvido pelo banco e calcula a diferença uma vez.
 */
export function useServerNow(serverNow?: string | null, tickMs = 1000) {
  const offset = React.useRef(0);
  React.useEffect(() => { if (serverNow) offset.current = new Date(serverNow).getTime() - Date.now(); }, [serverNow]);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), tickMs); return () => clearInterval(t); }, [tickMs]);
  return now + offset.current;
}
