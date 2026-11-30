import type { Metadata } from "next";
import { LegalPage } from "@/components/legal";
export const metadata: Metadata = { title: "Termos de parceria" };

export default function Terms() {
  return (
    <LegalPage title="Termos de Parceria — FlyBaterias Parceiros" updated="30/11/2026">
      <h2>1. Objeto</h2>
      <p>Estes termos regulam a participação de lojas de baterias automotivas (“Parceiro”) na plataforma FlyBaterias Parceiros, por meio da qual a FlyBaterias capta consumidores, realiza o atendimento comercial e encaminha pedidos para atendimento pelos parceiros.</p>
      <h2>2. Responsabilidades da FlyBaterias</h2>
      <ul><li>Investir em captação de clientes (ex.: Google Ads) sem cobrança antecipada ao Parceiro.</li><li>Realizar o atendimento comercial e definir o preço final ao consumidor.</li><li>Distribuir os pedidos por critérios objetivos e auditáveis.</li><li>Gerenciar recebimentos e efetuar os repasses devidos.</li><li>Conduzir o pós-venda centralizado.</li></ul>
      <h2>3. Responsabilidades do Parceiro</h2>
      <ul><li>Manter catálogo, valores de repasse e estoque atualizados.</li><li>Responder às ofertas no prazo estabelecido.</li><li>Realizar entrega, instalação e recolhimento da bateria usada quando aplicável.</li><li>Cumprir as condições de garantia acordadas e a legislação aplicável (inclusive logística reversa).</li><li>Utilizar os dados dos consumidores exclusivamente para executar o pedido atribuído.</li></ul>
      <h2>4. Remuneração</h2>
      <p>O Parceiro recebe o valor de repasse vigente no momento do aceite do pedido, acrescido de eventual taxa de deslocamento previamente configurada. A FlyBaterias remunera-se pela diferença entre o preço ao consumidor e o repasse. Não há mensalidade ou taxa de adesão nesta fase.</p>
      <h2>5. Distribuição de pedidos e intervalo</h2>
      <p>Os pedidos são ofertados de forma sequencial à loja elegível de menor custo total. Após aceitar um pedido, a loja entra em intervalo de distribuição (padrão de 20 minutos). Ofertas não respondidas no prazo são redirecionadas.</p>
      <h2>6. Repasses</h2>
      <p>Os repasses são realizados após a conclusão e validação do pedido, conforme calendário informado no painel. Contestações devem ser registradas pelo painel.</p>
      <h2>7. Suspensão e encerramento</h2>
      <p>A FlyBaterias poderá suspender ou bloquear parceiros em caso de descumprimento, fraude, reclamações recorrentes ou documentação irregular, mediante registro do motivo.</p>
      <h2>8. Aspectos fiscais</h2>
      <p>A responsabilidade pela venda e emissão de documentos fiscais segue o modelo comercial validado pela FlyBaterias e por sua contabilidade, a ser formalizado com cada Parceiro.</p>
    </LegalPage>
  );
}
