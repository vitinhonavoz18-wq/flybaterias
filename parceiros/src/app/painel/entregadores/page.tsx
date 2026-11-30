"use client";
import * as React from "react";
import { Bike, Mail, Plus, Copy } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Switch, Table } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { maskPhone } from "@/lib/format";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/utils";

export default function Drivers() {
  const { store } = useStore();
  const id = store!.store_id;
  const toast = useToast();
  const list = useData(async () => must(await supabase().from("delivery_drivers").select("*").eq("store_id", id).order("name")) as any[], [id]);
  const [open, setOpen] = React.useState(false);
  const [f, setF] = React.useState({ name: "", phone: "", vehicle: "", email: "" });
  const [link, setLink] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function save() {
    if (f.name.trim().length < 2) return toast.error("Informe o nome");
    setBusy(true);
    const sb = supabase();
    const { data, error } = await sb.from("delivery_drivers").insert({ store_id: id, name: f.name.trim(), phone: f.phone || null, vehicle: f.vehicle || null }).select("id").single();
    if (error) { setBusy(false); return toast.error("Erro ao cadastrar", errorMessage(error)); }
    if (f.email.trim()) {
      const inv = await sb.rpc("create_invitation", { p_store: id, p_email: f.email.trim(), p_role: "ENTREGADOR", p_driver: data.id });
      if (inv.error) toast.error("Entregador salvo, mas o convite falhou", errorMessage(inv.error));
      else setLink(`${env.appUrl}/convite/${inv.data}`);
    } else { setOpen(false); }
    setBusy(false);
    setF({ name: "", phone: "", vehicle: "", email: "" });
    toast.success("Entregador cadastrado");
    list.reload();
  }
  async function toggle(d: any) { await supabase().from("delivery_drivers").update({ active: !d.active }).eq("id", d.id); list.reload(); }

  return (
    <>
      <PageHeader title="Entregadores" description="Cadastre a equipe de entrega. Com login, o entregador vê só os pedidos atribuídos a ele no celular." actions={<Button onClick={() => { setOpen(true); setLink(null); }}><Plus className="size-4" /> Novo entregador</Button>} />
      <Card>
        {!list.data?.length ? <EmptyState icon={Bike} title="Nenhum entregador cadastrado" /> : (
          <Table>
            <thead><tr><th>Nome</th><th>Telefone</th><th>Veículo</th><th>Acesso ao app</th><th>Ativo</th></tr></thead>
            <tbody>{list.data.map((d) => (
              <tr key={d.id}><td className="font-semibold">{d.name}</td><td>{d.phone ? maskPhone(d.phone) : "—"}</td><td>{d.vehicle ?? "—"}</td>
                <td>{d.user_id ? <Badge tone="success">Com login</Badge> : <Badge>Sem login</Badge>}</td>
                <td><Switch checked={d.active} onCheckedChange={() => toggle(d)} label="Ativo" /></td></tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Modal open={open} onOpenChange={setOpen} title="Novo entregador" footer={!link && <Button onClick={save} loading={busy}>Salvar</Button>}>
        {link ? (
          <div className="space-y-3 text-sm">
            <p>Envie este link para o entregador criar o acesso (válido por 7 dias):</p>
            <div className="flex gap-2"><Input readOnly value={link} /><Button variant="secondary" onClick={() => { navigator.clipboard.writeText(link); toast.success("Link copiado"); }}><Copy className="size-4" /></Button></div>
            <a className="inline-flex items-center gap-1.5 font-semibold text-primary" href={`https://wa.me/?text=${encodeURIComponent(`Seu acesso de entregador FlyBaterias: ${link}`)}`} target="_blank" rel="noopener">Enviar pelo WhatsApp</a>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field className="sm:col-span-2" label="Nome"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Telefone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: maskPhone(e.target.value) })} inputMode="tel" /></Field>
            <Field label="Veículo"><Input value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })} placeholder="Moto, carro…" /></Field>
            <Field className="sm:col-span-2" label={<span className="flex items-center gap-1.5"><Mail className="size-4" /> E-mail para acesso ao app (opcional)</span>} hint="Geramos um convite para ele criar a senha."><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </>
  );
}
