"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { MailCheck } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { Stepper } from "@/components/stepper";
import { Alert, Button, Field, Input } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { accountSchema, isValidCpf } from "@/lib/validation";
import { maskCpf, maskPhone, onlyDigits } from "@/lib/format";
import { env } from "@/lib/env";
import { useAccess } from "@/hooks/use-access";
import { errorMessage } from "@/lib/utils";

const schema = accountSchema.and(z.object({ cpf: z.string().optional().refine((v) => !v || isValidCpf(v), "CPF inválido") }));

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const invite = params.get("convite");
  const { refresh } = useAccess();
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { full_name: "", email: "", whatsapp: "", password: "", confirm: "", cpf: "" } });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const next = invite ? `/convite/${invite}` : "/cadastro/loja";
    const { data, error } = await supabase().auth.signUp({
      email: v.email.trim().toLowerCase(), password: v.password,
      options: { data: { full_name: v.full_name.trim(), phone: v.whatsapp, cpf: v.cpf ? onlyDigits(v.cpf) : undefined }, emailRedirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) return setError(/registered|already/i.test(error.message) ? "Este e-mail já possui conta. Faça login para continuar o cadastro." : errorMessage(error));
    if (data.session) {
      // Sem confirmação de e-mail: a conta já entra e segue direto para a próxima etapa
      await refresh();
      router.replace(next);
    } else setSentTo(v.email);
  });

  if (sentTo) return (
    <div className="card p-6 text-center">
      <MailCheck className="mx-auto size-10 text-success" />
      <h2 className="mt-3 text-lg font-bold">Confirme seu e-mail</h2>
      <p className="mt-2 text-sm text-muted">Enviamos um link para <strong className="text-fg">{sentTo}</strong>. Clique nele para continuar o cadastro da sua loja. Não encontrou? Verifique o spam.</p>
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {!invite && <Stepper current={0} />}
      {error && <Alert tone="danger">{error} {/login/.test(error) && <Link className="font-semibold underline" href="/entrar?next=/cadastro/loja">Entrar</Link>}</Alert>}
      <Field label="Nome completo do responsável" error={errors.full_name?.message}><Input {...register("full_name")} autoComplete="name" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="WhatsApp" error={errors.whatsapp?.message}><Input {...register("whatsapp", { onChange: (e) => setValue("whatsapp", maskPhone(e.target.value)) })} inputMode="tel" autoComplete="tel" placeholder="(71) 99999-9999" /></Field>
        <Field label="CPF" hint="Opcional nesta etapa" error={errors.cpf?.message}><Input {...register("cpf", { onChange: (e) => setValue("cpf", maskCpf(e.target.value)) })} inputMode="numeric" /></Field>
      </div>
      <Field label="E-mail" error={errors.email?.message}><Input type="email" {...register("email")} autoComplete="email" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Senha" error={errors.password?.message} hint="8+ caracteres, letras e números"><Input type="password" {...register("password")} autoComplete="new-password" /></Field>
        <Field label="Confirmar senha" error={errors.confirm?.message}><Input type="password" {...register("confirm")} autoComplete="new-password" /></Field>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{invite ? "Criar conta" : "Continuar"}</Button>
      <p className="text-center text-sm text-muted">Já tem conta? <Link href="/entrar" className="font-semibold text-primary hover:underline">Entrar</Link></p>
    </form>
  );
}

export default function SignupPage() {
  return (
    <AuthShell title="Cadastre sua loja" subtitle="Comece criando o acesso do responsável. Leva menos de 5 minutos.">
      <React.Suspense><SignupForm /></React.Suspense>
    </AuthShell>
  );
}
