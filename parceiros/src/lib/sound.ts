"use client";
/** Alerta sonoro de novo pedido (gerado no navegador, sem arquivo externo). */
let ctx: AudioContext | null = null;
export function unlockAudio() {
  try { ctx ??= new AudioContext(); if (ctx.state === "suspended") ctx.resume(); } catch { /* sem áudio */ }
}
export function playAlert(times = 3) {
  try {
    ctx ??= new AudioContext();
    const c = ctx;
    for (let i = 0; i < times; i++) {
      const t0 = c.currentTime + i * 0.45;
      [880, 1320].forEach((f, j) => {
        const o = c.createOscillator(); const g = c.createGain();
        o.type = "triangle"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + j * 0.14);
        g.gain.exponentialRampToValueAtTime(0.35, t0 + j * 0.14 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + j * 0.14 + 0.18);
        o.connect(g).connect(c.destination); o.start(t0 + j * 0.14); o.stop(t0 + j * 0.14 + 0.2);
      });
    }
    if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
  } catch { /* navegador sem suporte */ }
}
export function browserNotify(title: string, body: string) {
  try {
    if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
      new Notification(title, { body, icon: "/icon-192.png", tag: "flyb-offer" });
    }
  } catch { /* ignore */ }
}
