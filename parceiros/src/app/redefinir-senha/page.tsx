"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Alert, Button, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/utils";

export default function ResetPage() {
  const router = useRouter();
  const [pw, setPw] = React.useState(""); const [pw2, setPw2] = React.useState("");
  const [error, setError] = React.useState<string | null>(null); const [loading, setLoading] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8 || !/\d/.test(pw) || !/[A-Za-z]/.test(pw)) return setError("Use ao menos 8 caracteres, com letras e números.");
    if (pw !== pw2) return setError("As senhas não conferem.");
    setLoading(true);
    const { error } = await supabase().auth.updateUser({ password: pw });
    setLoading(false);
    if (error) setError(errorMessage(error)); else router.replace("/entrar?confirmado=1");
  }
  return (
    <AuthShell title="Criar nova senha">
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Nova senha" htmlFor="pw" hint="Mínimo de 8 caracteres, com letras e números."><Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Field label="Confirmar senha" htmlFor="pw2"><Input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
        <Button type="submit" size="lg" className="w-full" loading={loading}>Salvar senha</Button>
      </form>
    </AuthShell>
  );
}
