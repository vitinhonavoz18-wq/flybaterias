/* eslint-disable @next/next/no-img-element */
import { cn } from "@/lib/utils";

/** Logomarca: versão clara (fundo claro) e escura (fundo escuro) trocadas pelo tema. */
export function Logo({ className, variant = "auto" }: { className?: string; variant?: "auto" | "dark" | "light" }) {
  if (variant === "dark") return <img src="/brand/flybaterias-logo-dark-320.webp" alt="FlyBaterias" width={320} height={171} className={cn("h-10 w-auto", className)} />;
  if (variant === "light") return <img src="/brand/flybaterias-logo.webp" alt="FlyBaterias" width={320} height={171} className={cn("h-10 w-auto", className)} />;
  return (
    <>
      <img src="/brand/flybaterias-logo.webp" alt="FlyBaterias" width={320} height={171} className={cn("h-10 w-auto dark:hidden", className)} />
      <img src="/brand/flybaterias-logo-dark-320.webp" alt="" aria-hidden width={320} height={171} className={cn("hidden h-10 w-auto dark:block", className)} />
    </>
  );
}
export function LogoMark({ className }: { className?: string }) {
  return <img src="/brand/flybaterias-icon.png" alt="FlyBaterias" width={64} height={64} className={cn("size-9 rounded-xl object-contain", className)} />;
}
