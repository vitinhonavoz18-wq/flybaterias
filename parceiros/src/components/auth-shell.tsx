import Link from "next/link";
import { ShieldCheck, Zap, TrendingUp } from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

export function AuthShell({ title, subtitle, children, wide }: { title: string; subtitle?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden overflow-hidden bg-abyss p-10 text-white lg:flex lg:flex-col">
        <div aria-hidden className="absolute -right-40 -top-40 size-[520px] rounded-full bg-royal/40 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 -left-20 size-[380px] rounded-full bg-volt/15 blur-3xl" />
        <Link href="/" className="relative"><Logo variant="dark" className="h-14" /></Link>
        <div className="relative mt-auto space-y-6">
          <p className="eyebrow text-volt">Parceiros FlyBaterias</p>
          <h2 className="display text-4xl">Sua loja vende baterias. A FlyBaterias traz os clientes.</h2>
          <ul className="space-y-3 text-sm text-[#c8d4ea]">
            <li className="flex gap-3"><Zap className="size-5 shrink-0 text-volt" /> Pedidos em tempo real direto no seu painel</li>
            <li className="flex gap-3"><TrendingUp className="size-5 shrink-0 text-volt" /> Você define quanto quer receber por bateria</li>
            <li className="flex gap-3"><ShieldCheck className="size-5 shrink-0 text-volt" /> Sem mensalidade e sem pagar anúncios antecipados</li>
          </ul>
        </div>
      </aside>
      <main className="flex flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="lg:invisible"><Logo className="h-9" /></Link>
          <ThemeToggle />
        </div>
        <div className={`mx-auto my-auto w-full py-8 ${wide ? "max-w-3xl" : "max-w-md"}`}>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
