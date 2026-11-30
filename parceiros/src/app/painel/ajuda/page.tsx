import Link from "next/link";
import { PageHeader } from "@/components/ui";

const ITEMS = [
  ["Como recebo pedidos?", "Deixe a loja ONLINE, dentro do horário, com produtos ativos e estoque. Quando um pedido for direcionado para você, aparece uma janela com som e 60 segundos para aceitar."],
  ["Por que não estou recebendo pedidos?", "Verifique: loja aprovada e online, horário de funcionamento, área de atendimento cobrindo o cliente, estoque disponível, capacidade de pedidos simultâneos e se a loja não está no intervalo de 20 minutos após um aceite."],
  ["O que é o intervalo de 20 minutos?", "Após aceitar um pedido, sua loja fica 20 minutos sem receber novos pedidos automáticos, para distribuir oportunidades entre parceiros. Você continua atendendo os pedidos aceitos normalmente."],
  ["Como funciona o preço?", "Você define quanto quer RECEBER (repasse). A FlyBaterias define o preço ao consumidor. Lojas com menor custo total têm prioridade."],
  ["Quando recebo o repasse?", "Depois que o pedido é finalizado e validado pelo financeiro, ele entra em um repasse programado. Acompanhe em Financeiro → Meus repasses."],
  ["Posso alterar o preço de um pedido já aceito?", "Não. O valor acordado no momento do aceite fica registrado e não muda, mesmo que você altere o catálogo depois."],
];
export default function Help() {
  return (
    <>
      <PageHeader title="Central de ajuda" description="Dúvidas frequentes sobre a operação." />
      <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {ITEMS.map(([q, a]) => <details key={q} className="px-5 py-4"><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 text-sm text-muted">{a}</p></details>)}
      </div>
      <p className="mt-6 text-sm text-muted">Precisa de ajuda? Fale com a equipe FlyBaterias pelo WhatsApp oficial ou veja os <Link href="/termos-de-parceria" className="text-primary underline">Termos de parceria</Link>.</p>
    </>
  );
}
