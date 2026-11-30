"use client";
import * as React from "react";
import { BellRing, Volume2 } from "lucide-react";
import { Alert, Button, Card, PageHeader } from "@/components/ui";
import { playAlert, unlockAudio } from "@/lib/sound";

export default function NotificationsSettings() {
  const [perm, setPerm] = React.useState<string>("default");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { if ("Notification" in window) setPerm(Notification.permission); else setPerm("unsupported"); }, []);
  return (
    <>
      <PageHeader title="Notificações" description="Como você é avisado sobre novos pedidos e eventos." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <Volume2 className="size-6 text-primary" />
          <h2 className="mt-3 font-bold">Alerta sonoro</h2>
          <p className="mt-1 text-sm text-muted">Toca quando chega uma nova oferta de pedido enquanto o painel estiver aberto. Mantenha o volume do aparelho ligado.</p>
          <Button className="mt-4" variant="secondary" onClick={() => { unlockAudio(); playAlert(2); }}>Testar som</Button>
        </Card>
        <Card className="p-5">
          <BellRing className="size-6 text-primary" />
          <h2 className="mt-3 font-bold">Notificações do navegador</h2>
          <p className="mt-1 text-sm text-muted">Mostra um aviso mesmo com o painel em segundo plano.</p>
          {perm === "granted" ? <Alert tone="success" className="mt-4">Ativadas neste aparelho.</Alert> : perm === "denied" ? <Alert tone="warning" className="mt-4">Bloqueadas. Libere nas configurações do navegador (ícone de cadeado na barra de endereço).</Alert> : perm === "unsupported" ? <Alert tone="warning" className="mt-4">Este navegador não suporta notificações.</Alert> :
            <Button className="mt-4" onClick={async () => setPerm(await Notification.requestPermission())}>Ativar notificações</Button>}
        </Card>
      </div>
      <Alert tone="info" className="mt-4" title="Importante">Os pedidos ficam salvos no servidor mesmo se a internet cair ou o painel estiver fechado. Ao reconectar, o painel sincroniza automaticamente. Notificações por WhatsApp estão preparadas para integração futura.</Alert>
    </>
  );
}
