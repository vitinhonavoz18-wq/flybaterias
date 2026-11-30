import type { Metadata } from "next";
import { LegalPage } from "@/components/legal";
export const metadata: Metadata = { title: "Política de privacidade" };

export default function Privacy() {
  return (
    <LegalPage title="Política de Privacidade — FlyBaterias Parceiros" updated="30/11/2026">
      <h2>1. Dados tratados</h2>
      <ul><li>Parceiros: dados cadastrais da empresa e do responsável, documentos, dados bancários e registros de uso da plataforma.</li><li>Consumidores: nome, telefone, endereço de atendimento e dados do veículo, necessários para executar o pedido.</li></ul>
      <h2>2. Finalidades e bases legais (LGPD)</h2>
      <p>Execução de contrato (atendimento dos pedidos e repasses), cumprimento de obrigação legal (fiscal e contábil), legítimo interesse (segurança, prevenção a fraudes e melhoria do serviço) e consentimento quando aplicável (ex.: cookies de marketing).</p>
      <h2>3. Compartilhamento</h2>
      <p>Os dados do consumidor são compartilhados somente com o parceiro efetivamente atribuído ao pedido, na medida necessária ao atendimento. Parceiros não têm acesso a dados de outros parceiros.</p>
      <h2>4. Segurança</h2>
      <p>Controle de acesso por perfil, isolamento entre lojas no banco de dados, armazenamento privado de documentos, criptografia em trânsito e registro de auditoria de operações sensíveis.</p>
      <h2>5. Retenção</h2>
      <p>Dados pessoais de consumidores de pedidos encerrados são anonimizados após o prazo de retenção definido (padrão de 5 anos, sujeito a validação jurídica e fiscal). Registros financeiros são mantidos conforme a legislação.</p>
      <h2>6. Direitos do titular</h2>
      <p>O titular pode solicitar confirmação, acesso, correção, anonimização, portabilidade ou eliminação dos dados pelos canais oficiais da FlyBaterias. As solicitações são registradas e atendidas nos prazos legais.</p>
      <h2>7. Contato do encarregado (DPO)</h2>
      <p>A definir pela FlyBaterias e publicar neste espaço.</p>
    </LegalPage>
  );
}
