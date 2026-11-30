import Link from "next/link";
import { Logo } from "@/components/logo";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-line bg-surface"><div className="mx-auto flex h-16 max-w-3xl items-center px-4"><Link href="/"><Logo className="h-9" /></Link></div></header>
      <article className="mx-auto max-w-3xl px-4 py-12 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_p]:mt-3 [&_p]:leading-relaxed [&_p]:text-muted [&_ul]:mt-3 [&_ul]:space-y-1.5 [&_ul]:text-muted">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="!mt-2 text-sm">Última atualização: {updated}</p>
        <div className="mt-4 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning">Minuta para revisão jurídica. O texto final deve ser validado pela assessoria jurídica e contábil da FlyBaterias antes da operação comercial.</div>
        {children}
      </article>
    </div>
  );
}
