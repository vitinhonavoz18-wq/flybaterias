"use client";
import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Alert, Button, buttonClass } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useAccess } from "@/hooks/use-access";
import { errorMessage } from "@/lib/utils";

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const { user, loading, refresh } = useAccess();
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  async function accept() {
    setBusy(true); setError(null);
    const { data, error } = await supabase().rpc("accept_invitation", { p_token: token });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    await refresh();
    router.replace((data as { role: string }).role === "ENTREGADOR" ? "/entregador" : "/painel");
  }
  return (
    <AuthShell title="Convite para equipe" subtitle="Você foi convidado para fazer parte da equipe de uma loja parceira FlyBaterias.">
      {error && <Alert tone="danger" className="mb-4">{error}</Alert>}
      {loading ? null : user ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">Conectado como <strong className="text-fg">{user.email}</strong>. O convite só funciona com o mesmo e-mail para o qual foi enviado.</p>
          <Button size="lg" className="w-full" onClick={accept} loading={busy}>Aceitar convite</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted">Crie sua conta (ou entre) com o e-mail que recebeu o convite e volte a este link.</p>
          <Link href={`/cadastro?convite=${token}`} className={buttonClass("primary", "lg", "w-full")}>Criar conta</Link>
          <Link href={`/entrar?next=/convite/${token}`} className={buttonClass("secondary", "lg", "w-full")}>Já tenho conta</Link>
        </div>
      )}
    </AuthShell>
  );
}
