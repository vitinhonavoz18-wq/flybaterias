"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Vídeo da campanha por cima da imagem "poster" do topo (só ≥ 768 px).
 *  - Não é montado no celular, com "reduzir movimento", com economia de dados
 *    ou em conexão 2G: nesses casos fica a arte estática (nada é baixado).
 *  - Aparece só quando realmente começa a tocar; se o navegador bloquear o
 *    autoplay ou der erro, a arte estática continua visível (fallback).
 *  - Pausa quando o topo sai da tela (economiza bateria/processador).
 */
const QUERY = "(min-width: 768px) and (prefers-reduced-motion: no-preference)";

function subscribe(cb: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function canPlay() {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType || "")) return false;
  return window.matchMedia(QUERY).matches;
}

export default function HeroVideo({ src }: { src: string }) {
  const on = useSyncExternalStore(subscribe, canPlay, () => false);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => {});
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, [on]);

  if (!on) return null;
  // poster = a mesma imagem que o <picture> já carregou (sem baixar de novo)
  const poster = (document.querySelector(".xmas-scene-img") as HTMLImageElement | null)?.currentSrc || undefined;
  return (
    <video
      ref={ref}
      className="xmas-video"
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      poster={poster}
      disablePictureInPicture
      disableRemotePlayback
      aria-hidden="true"
      tabIndex={-1}
      onPlaying={(e) => e.currentTarget.setAttribute("data-playing", "")}
      onError={(e) => e.currentTarget.remove()}
    >
      <source src={src} type="video/mp4" />
    </video>
  );
}
