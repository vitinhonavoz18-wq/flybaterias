import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BadgeDollarSign, BarChart3, BellRing, Gauge, Megaphone, MonitorSmartphone, ShieldCheck, Store, ToggleRight } from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonClass } from "@/components/ui/button-class";
import { HowItWorks, Reveal } from "@/components/landing";

export const metadata: Metadata = {
  title: "Seja parceiro FlyBaterias — receba pedidos de baterias na sua loja",
  description: "Sua loja vende baterias. A FlyBaterias traz os clientes. Receba pedidos no seu painel sem pagar anúncios antecipados.",
};

const BENEFITS = [
  { icon: BellRing, title: "Receba pedidos de novos clientes", text: "Oportunidades de venda chegam em tempo real no seu painel, com som e alerta." },
  { icon: BadgeDollarSign, title: "Defina seus próprios valores de repasse", text: "Você informa quanto quer receber por cada bateria. Simples e transparente." },
  { icon: Megaphone, title: "Não pague antecipadamente por anúncios", text: "A FlyBaterias investe no Google Ads e no atendimento. Sem mensalidade ou adesão." },
  { icon: Gauge, title: "Gerencie pedidos em tempo real", text: "Kanban com etapas de preparação, deslocamento, instalação e finalização." },
  { icon: BarChart3, title: "Acompanhe seus resultados financeiros", text: "Extrato de repasses por pedido, produto e período. Sem confundir pendente com pago." },
  { icon: ToggleRight, title: "Controle total da disponibilidade", text: "Fique online ou offline com um clique, defina horários, áreas e capacidade." },
  { icon: MonitorSmartphone, title: "Plataforma profissional de gestão", text: "Funciona no computador, tablet e celular. Equipe e entregadores com acesso próprio." },
  { icon: Store, title: "Aumente suas oportunidades de venda", text: "Mais clientes sem precisar contratar agência de marketing." },
];

const FAQ = [
  { q: "Preciso pagar alguma coisa para participar?", a: "Não. Inicialmente não há mensalidade, taxa de adesão ou cobrança antecipada de publicidade. A FlyBaterias ganha adicionando a margem comercial dela sobre o valor que você define." },
  { q: "Quem define o preço que o cliente paga?", a: "Você define quanto quer RECEBER por cada bateria (valor de repasse). O preço final ao consumidor é definido pela FlyBaterias, que cuida do anúncio e do atendimento." },
  { q: "Como os pedidos são distribuídos?", a: "Um sistema automático escolhe, entre as lojas que podem atender (aprovadas, online, no horário, com estoque, na região e com capacidade), a de menor custo total. Em caso de empate, contam o tempo estimado e o desempenho. Nada é sorteado." },
  { q: "Se eu aceitar um pedido, continuo recebendo outros?", a: "Após aceitar, sua loja entra em um intervalo de 20 minutos para novos pedidos automáticos. Isso distribui as oportunidades entre os parceiros. O intervalo não impede você de concluir pedidos já aceitos." },
  { q: "E se eu não puder atender?", a: "Você pode recusar. Se não responder no prazo (60 segundos), o pedido segue automaticamente para a próxima loja. A recusa não gera cobrança." },
  { q: "Os concorrentes veem meus preços?", a: "Não. Cada loja vê apenas os próprios preços, estoque e pedidos. Os dados do cliente só são liberados para a loja que aceitou o pedido." },
  { q: "Como recebo meus repasses?", a: "Depois que o pedido é concluído e validado, o repasse é programado e pago na conta cadastrada. Você acompanha tudo no extrato financeiro do painel." },
  { q: "Quais documentos preciso?", a: "CNPJ ativo, documento do responsável e comprovante de endereço. A análise é feita pela equipe FlyBaterias antes da liberação." },
];

export default function Landing() {
  return (
    <div className="bg-bg">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-abyss/85 text-white backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" aria-label="FlyBaterias Parceiros"><Logo variant="dark" className="h-10" /></Link>
          <nav className="flex items-center gap-1 sm:gap-2">
            <a href="#como-funciona" className="hidden rounded-lg px-3 py-2 text-sm text-[#c8d4ea] hover:text-white md:block">Como funciona</a>
            <a href="#duvidas" className="hidden rounded-lg px-3 py-2 text-sm text-[#c8d4ea] hover:text-white md:block">Dúvidas</a>
            <ThemeToggle className="text-[#c8d4ea] hover:bg-white/10 hover:text-white" />
            <Link href="/entrar" className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white/10">Já sou parceiro — acessar painel</Link>
          </nav>
        </div>
      </header>

      {/* HERO */}
      <section className="relative overflow-hidden bg-abyss text-white">
        <div aria-hidden className="absolute -right-40 -top-56 size-[680px] rounded-full bg-royal/45 blur-3xl" />
        <div aria-hidden className="absolute -bottom-48 left-1/4 size-[420px] rounded-full bg-volt/15 blur-3xl" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-20 md:py-28 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div>
            <p className="eyebrow text-volt">Programa de parceiros FlyBaterias</p>
            <h1 className="display mt-4 text-4xl sm:text-5xl lg:text-6xl">Sua loja vende baterias. <span className="text-volt">A FlyBaterias traz os clientes.</span></h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#c8d4ea]">Receba novas oportunidades de venda diretamente no seu painel, sem precisar investir antecipadamente em anúncios ou contratar uma agência de marketing.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/cadastro" className={buttonClass("volt", "lg", "rounded-full px-7")}>Quero ser parceiro <ArrowRight className="size-5" /></Link>
              <Link href="/cadastro" className={buttonClass("outline", "lg", "rounded-full border-white/25 px-7 text-white hover:bg-white/10")}>Cadastrar minha loja</Link>
            </div>
            <p className="mt-5 flex items-center gap-2 text-sm text-[#9aabc8]"><ShieldCheck className="size-4 text-volt" /> Sem mensalidade · sem adesão · sem anúncio antecipado</p>
          </div>
          <Reveal>
            <div className="relative mx-auto w-full max-w-md">
              <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-5 shadow-pop backdrop-blur">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#9aabc8]">Painel do parceiro</span>
                  <span className="flex items-center gap-1.5 rounded-full bg-[#34d27f]/15 px-2.5 py-1 text-xs font-semibold text-[#34d27f]"><span className="size-1.5 rounded-full bg-current" />Online</span>
                </div>
                <div className="mt-4 rounded-2xl border border-volt/40 bg-abyss-2 p-4 [animation:var(--animate-pulse-ring)]">
                  <p className="eyebrow text-volt">Novo pedido</p>
                  <p className="mt-2 text-lg font-bold">Bateria 60Ah · Instalação</p>
                  <p className="text-sm text-[#9aabc8]">Exemplo ilustrativo da tela de oferta</p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <span className="rounded-xl bg-[#34d27f] py-2.5 text-center text-sm font-bold text-[#06142f]">Aceitar</span>
                    <span className="rounded-xl bg-white/10 py-2.5 text-center text-sm font-bold">Recusar</span>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs text-[#9aabc8]">
                  {["Novos", "Em rota", "Finalizados"].map((l) => <div key={l} className="rounded-xl bg-white/5 py-3">{l}</div>)}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* BENEFÍCIOS */}
      <section className="mx-auto max-w-6xl px-4 py-20">
        <Reveal>
          <p className="eyebrow text-primary">Por que ser parceiro</p>
          <h2 className="display mt-3 max-w-2xl text-3xl sm:text-4xl">Mais vendas, sem custo de marketing para a sua loja.</h2>
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map((b, i) => (
            <Reveal key={b.title} delay={i * 0.04}>
              <div className="card h-full p-5 transition hover:-translate-y-0.5 hover:shadow-pop">
                <span className="grid size-11 place-items-center rounded-xl bg-info-soft text-primary"><b.icon className="size-5" /></span>
                <h3 className="mt-4 font-bold leading-snug">{b.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{b.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section id="como-funciona" className="bg-abyss py-20 text-white">
        <div className="mx-auto max-w-6xl px-4">
          <p className="eyebrow text-volt">Como funciona</p>
          <h2 className="display mt-3 text-3xl sm:text-4xl">Do cadastro ao repasse em 7 passos.</h2>
          <HowItWorks />
        </div>
      </section>

      {/* DIVISÃO DE PAPÉIS */}
      <section className="mx-auto max-w-6xl px-4 py-20">
        <div className="grid gap-6 md:grid-cols-2">
          <Reveal><div className="card h-full p-6">
            <p className="eyebrow text-primary">A FlyBaterias cuida de</p>
            <ul className="mt-4 space-y-2.5 text-sm">{["Anúncios no Google Ads e captação de clientes", "Atendimento comercial e identificação da bateria correta", "Preço final ao consumidor e recebimento", "Distribuição justa dos pedidos entre parceiros", "Pós-venda e qualidade do atendimento"].map((t) => <li key={t} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />{t}</li>)}</ul>
          </div></Reveal>
          <Reveal delay={0.05}><div className="card h-full p-6">
            <p className="eyebrow text-warning">Sua loja cuida de</p>
            <ul className="mt-4 space-y-2.5 text-sm">{["Manter as baterias em estoque e o catálogo atualizado", "Definir o valor que deseja receber", "Aceitar pedidos e fazer a entrega e instalação", "Recolher a bateria usada quando aplicável", "Cumprir as condições de garantia acordadas"].map((t) => <li key={t} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-volt" />{t}</li>)}</ul>
          </div></Reveal>
        </div>
      </section>

      {/* FAQ */}
      <section id="duvidas" className="mx-auto max-w-3xl px-4 pb-20">
        <p className="eyebrow text-primary">Perguntas frequentes</p>
        <h2 className="display mt-3 text-3xl">Tire suas dúvidas</h2>
        <div className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">{f.q}<span className="text-xl text-primary transition group-open:rotate-45">+</span></summary>
              <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA FINAL */}
      <section className="px-4 pb-20">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-royal to-abyss px-6 py-14 text-center text-white sm:px-12">
          <div aria-hidden className="absolute -right-20 -top-20 size-72 rounded-full bg-volt/20 blur-3xl" />
          <h2 className="display relative text-3xl sm:text-4xl">Pronto para receber novos clientes?</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-[#c8d4ea]">Cadastre sua loja em poucos minutos. Após a aprovação, é só ficar online e aceitar os pedidos.</p>
          <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/cadastro" className={buttonClass("volt", "lg", "rounded-full px-8")}>Cadastrar minha loja <ArrowRight className="size-5" /></Link>
            <Link href="/entrar" className={buttonClass("outline", "lg", "rounded-full border-white/25 px-8 text-white hover:bg-white/10")}>Já sou parceiro — acessar painel</Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} FlyBaterias · Ecossistema Conectfly</p>
          <nav className="flex flex-wrap gap-4">
            <Link href="/termos-de-parceria" className="hover:text-fg">Termos de parceria</Link>
            <Link href="/privacidade" className="hover:text-fg">Política de privacidade</Link>
            <a href="https://flybaterias.conectfly.com.br/" className="hover:text-fg">Site FlyBaterias</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
