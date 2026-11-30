"use client";
import * as React from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { Alert, Button, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/utils";

export default function ForgotPage() {
  const [email, setEmail] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setError(null);
    const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${env.appUrl}/auth/callback?next=/redefinir-senha` });
    setLoading(false);
    if (error) setError(errorMessage(error)); else setSent(true);
  }
  return (
    <AuthShell title="Recuperar senha" subtitle="Enviaremos um link seguro para você criar uma nova senha.">
      {sent ? (
        <Alert tone="success" title="Verifique seu e-mail">Se existir uma conta com {email}, você receberá o link em instantes. Confira também o spam.</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label="E-mail" htmlFor="email"><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button type="submit" size="lg" className="w-full" loading={loading}>Enviar link</Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm"><Link href="/entrar" className="font-semibold text-primary hover:underline">Voltar para o login</Link></p>
    </AuthShell>
  );
}
