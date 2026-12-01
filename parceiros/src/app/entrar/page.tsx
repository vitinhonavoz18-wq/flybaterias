"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { Alert, Button, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/utils";
import { homeFor } from "@/lib/home";
import { useAccess, type Access } from "@/hooks/use-access";
import { isConfigured } from "@/lib/env";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useAccess();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null);
    const sb = supabase();
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) { setError(errorMessage(error)); setLoading(false); return; }
    const { data } = await sb.rpc("my_access");
    await refresh(); // garante que o painel já encontre a sessão carregada
    const next = params.get("next");
    router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(data as Access));
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!isConfigured() && <Alert tone="warning" title="Ambiente sem banco configurado">Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.</Alert>}
      {params.get("confirmado") && <Alert tone="success">E-mail confirmado! Entre para continuar.</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Field label="E-mail" htmlFor="email"><Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Senha" htmlFor="password"><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      <div className="flex justify-end"><Link href="/recuperar-senha" className="text-sm font-medium text-primary hover:underline">Esqueci minha senha</Link></div>
      <Button type="submit" size="lg" className="w-full" loading={loading}>Entrar</Button>
      <p className="text-center text-sm text-muted">Ainda não é parceiro? <Link href="/cadastro" className="font-semibold text-primary hover:underline">Cadastrar minha loja</Link></p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell title="Acessar painel" subtitle="Entre com o e-mail e a senha da sua conta.">
      <React.Suspense><LoginForm /></React.Suspense>
    </AuthShell>
  );
}
