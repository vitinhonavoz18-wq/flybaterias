"use client";
import * as React from "react";
import { motion, MotionConfig } from "motion/react";
import { BadgeDollarSign, ClipboardCheck, PackageSearch, Power, Store, Truck, Wallet } from "lucide-react";

/** Revela o conteúdo ao entrar na tela (respeita "reduzir movimento" do sistema). */
export function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.55, delay, ease: [0.16, 1, 0.3, 1] }}>
        {children}
      </motion.div>
    </MotionConfig>
  );
}

const STEPS = [
  { icon: Store, title: "Cadastre sua loja", text: "Dados da empresa, operação, área e conta para repasse." },
  { icon: PackageSearch, title: "Escolha as baterias que comercializa", text: "Selecione do catálogo universal — sem digitar especificações técnicas." },
  { icon: BadgeDollarSign, title: "Informe quanto deseja receber", text: "Defina seu valor de repasse e o estoque de cada produto." },
  { icon: Power, title: "Ative sua operação", text: "Após a aprovação, fique online quando quiser receber pedidos." },
  { icon: ClipboardCheck, title: "Receba e aceite pedidos", text: "Ofertas chegam em tempo real com alerta sonoro. Aceite em um toque." },
  { icon: Truck, title: "Entregue e instale as baterias", text: "Acompanhe cada etapa no Kanban, com entregador e confirmação." },
  { icon: Wallet, title: "Acompanhe seus repasses", text: "Extrato completo, do pedido concluído ao pagamento na sua conta." },
];

export function HowItWorks() {
  return (
    <MotionConfig reducedMotion="user">
      <ol className="relative mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <motion.li key={s.title} initial={{ opacity: 0, y: 24, scale: 0.98 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true, margin: "-40px" }}
            transition={{ duration: 0.5, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
            className={`relative rounded-2xl border border-white/10 bg-white/[0.04] p-5 ${i === 6 ? "md:col-span-2 lg:col-span-1" : ""}`}>
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-volt font-bold text-[#101114]">{i + 1}</span>
              <s.icon className="size-5 text-sky" aria-hidden />
            </div>
            <h3 className="mt-4 font-bold">{s.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#9aabc8]">{s.text}</p>
          </motion.li>
        ))}
      </ol>
    </MotionConfig>
  );
}
