"use client";
import * as React from "react";
import { Alert, Button, Card, Field, Input, PageHeader } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useAccess } from "@/hooks/use-access";
import { errorMessage } from "@/lib/utils";

export default function Security() {
  const toast = useToast();
  const { profile } = useAccess();
  const [pw, setPw] = React.useState(""); const [pw2, setPw2] = React.useState(""); const [busy, setBusy] = React.useState(false);
  async function change() {
    if (pw.length < 8 || !/\d/.test(pw) || !/[A-Za-z]/.test(pw)) return toast.error("Senha fraca", "Use 8+ caracteres com letras e números.");
    if (pw !== pw2) return toast.error("As senhas não conferem");
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Senha alterada"); setPw(""); setPw2("");
  }
  async function signOutAll() { await supabase().auth.signOut({ scope: "global" }); window.location.href = "/entrar"; }
  return (
    <>
      <PageHeader title="Segurança" description={`Conta: ${profile?.email ?? ""}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <h2 className="font-bold">Alterar senha</h2>
          <Field label="Nova senha"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Confirmar nova senha"><Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></Field>
          <Button onClick={change} loading={busy}>Salvar nova senha</Button>
        </Card>
        <Card className="space-y-4 p-5">
          <h2 className="font-bold">Sessões</h2>
          <p className="text-sm text-muted">Perdeu um aparelho ou desconfia de acesso indevido? Encerre todas as sessões e entre novamente.</p>
          <Button variant="danger" onClick={signOutAll}>Sair de todos os dispositivos</Button>
          <Alert tone="info">Nunca compartilhe sua senha. Cada pessoa da equipe deve ter o próprio acesso (Equipe e permissões).</Alert>
        </Card>
      </div>
    </>
  );
}
