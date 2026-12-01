"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock3, ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { Stepper } from "@/components/stepper";
import { Alert, Button, Card, buttonClass } from "@/components/ui";
import { AreasEditor, BankForm, CompanyForm, DocumentsForm, OperationForm, type StoreRow } from "@/components/store-forms";
import { useAccess } from "@/hooks/use-access";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/utils";
import { STORE_STATUS } from "@/lib/labels";

export default function OnboardingPage() {
  const { user, access, loading, refresh } = useAccess();
  const router = useRouter();
  const toast = useToast();
  const [store, setStore] = React.useState<StoreRow | null>(null);
  const [step, setStep] = React.useState(1);
  const [maxReached, setMaxReached] = React.useState(1);
  const [areaCount, setAreaCount] = React.useState(0);
  const [terms, setTerms] = React.useState(false);
  const [privacy, setPrivacy] = React.useState(false);
  const [missing, setMissing] = React.useState<string[]>([]);
  const [submitting, setSubmitting] = React.useState(false);

  const owned = access?.stores.find((s) => s.role === "LOJISTA_OWNER");
  const loadStore = React.useCallback(async (id: string) => {
    const { data } = await supabase().from("stores").select("*").eq("id", id).single();
    if (data) setStore(data as StoreRow);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { if (owned) loadStore(owned.store_id); }, [owned, loadStore]);

  const go = (n: number) => { setStep(n); setMaxReached((m) => Math.max(m, n)); window.scrollTo({ top: 0, behavior: "smooth" }); };

  async function submit() {
    if (!store) return;
    setSubmitting(true); setMissing([]);
    const { data, error } = await supabase().rpc("submit_store", { p_store: store.id, p_accept_terms: terms, p_accept_privacy: privacy });
    setSubmitting(false);
    if (error) return toast.error("Não foi possível enviar", errorMessage(error));
    const r = data as { ok: boolean; missing?: string[] };
    if (!r.ok) { setMissing(r.missing ?? []); return; }
    toast.success("Cadastro enviado!", "Nossa equipe vai analisar e você será avisado.");
    await refresh({ silent: true });
    await loadStore(store.id);
  }

  if (loading) return <AuthShell title="Carregando…"><div className="skeleton h-40" /></AuthShell>;
  if (!user) { router.replace("/entrar?next=/cadastro/loja"); return null; }

  if (store && !["onboarding", "changes_requested"].includes(store.status)) {
    const st = STORE_STATUS[store.status];
    return (
      <AuthShell title={store.status === "pending_approval" ? "Cadastro em análise" : st?.label ?? "Cadastro"}>
        <Card className="space-y-4 p-6">
          {store.status === "pending_approval" ? <Clock3 className="size-10 text-warning" /> : <CheckCircle2 className="size-10 text-success" />}
          <p className="text-muted">{store.status === "pending_approval"
            ? "Recebemos o cadastro da sua loja. A equipe FlyBaterias vai conferir os dados e documentos. Você será notificado pelo painel. Enquanto isso, já pode montar seu catálogo."
            : store.status_reason ?? "Acesse seu painel para continuar."}</p>
          <Link href="/painel" className={buttonClass("primary", "lg", "w-full")}>Ir para o painel</Link>
        </Card>
      </AuthShell>
    );
  }

  return (
    <AuthShell wide title="Cadastro da loja" subtitle="Seu progresso é salvo a cada etapa. Você pode parar e continuar depois.">
      <div className="space-y-6">
        <Stepper current={step} onStep={go} maxReached={store ? maxReached : 1} />
        {store?.status === "changes_requested" && <Alert tone="warning" title="Correções solicitadas pela FlyBaterias">{store.status_reason}</Alert>}
        <Card className="p-5 sm:p-6">
          {step === 1 && <><h2 className="mb-4 text-lg font-bold">Dados da empresa</h2><CompanyForm store={store} submitLabel="Salvar e continuar" onSaved={async (id) => { await refresh({ silent: true }); await loadStore(id); go(2); }} /></>}
          {step === 2 && store && <><h2 className="mb-4 text-lg font-bold">Capacidade operacional</h2><OperationForm store={store} submitLabel="Salvar e continuar" onSaved={async () => { await loadStore(store.id); go(3); }} /></>}
          {step === 3 && store && <>
            <h2 className="mb-1 text-lg font-bold">Área de atendimento</h2>
            <p className="mb-4 text-sm text-muted">Onde sua loja entrega e instala. Você poderá ajustar quando quiser.</p>
            <AreasEditor store={store} onChange={setAreaCount} />
            <div className="mt-6 flex justify-end"><Button size="lg" disabled={!areaCount} onClick={() => go(4)}>Continuar <ArrowRight className="size-4" /></Button></div>
          </>}
          {step === 4 && store && <><h2 className="mb-4 text-lg font-bold">Dados financeiros para repasse</h2><BankForm storeId={store.id} submitLabel="Salvar e continuar" onSaved={() => go(5)} /></>}
          {step === 5 && store && <div className="space-y-6">
            <div><h2 className="mb-1 text-lg font-bold">Documentação e análise</h2><p className="text-sm text-muted">Envie os documentos e confirme os termos para a FlyBaterias analisar sua loja.</p></div>
            <DocumentsForm storeId={store.id} />
            <div className="space-y-3 rounded-xl border border-line p-4">
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                <span>Li e aceito os <Link href="/termos-de-parceria" target="_blank" className="font-semibold text-primary underline">Termos de Parceria</Link>.</span></label>
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
                <span>Li e aceito a <Link href="/privacidade" target="_blank" className="font-semibold text-primary underline">Política de Privacidade</Link>.</span></label>
              <p className="flex items-start gap-2 text-xs text-muted"><ShieldCheck className="size-4 shrink-0" /> Confirmo que as informações enviadas são verdadeiras. Após o envio, a loja fica <strong>aguardando aprovação</strong> e não recebe pedidos até ser aprovada.</p>
            </div>
            {missing.length > 0 && <Alert tone="warning" title="Falta pouco! Complete:">{missing.join(", ")}.</Alert>}
            <div className="flex justify-end"><Button size="lg" variant="volt" disabled={!terms || !privacy} loading={submitting} onClick={submit}>Enviar cadastro para análise</Button></div>
          </div>}
        </Card>
        {step > 1 && <Button variant="ghost" onClick={() => go(step - 1)}><ArrowLeft className="size-4" /> Etapa anterior</Button>}
      </div>
    </AuthShell>
  );
}
