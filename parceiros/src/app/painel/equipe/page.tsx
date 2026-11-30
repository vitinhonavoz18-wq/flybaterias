"use client";
import * as React from "react";
import { Copy, UserPlus, Users } from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, PageHeader, Select, Switch, Table } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore, useAccess, can } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { ROLE_LABEL } from "@/lib/labels";
import { dateTime } from "@/lib/format";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/utils";

const PERMS: Record<string, string> = {
  LOJISTA_OWNER: "Acesso total, inclusive dados bancários.",
  LOJISTA_GERENTE: "Pedidos, catálogo, preços, estoque, equipe e financeiro. Sem dados bancários.",
  LOJISTA_ATENDENTE: "Recebe, aceita e atualiza pedidos.",
  ENTREGADOR: "Somente pedidos atribuídos a ele, sem valores.",
};

export default function Team() {
  const { store } = useStore();
  const { user } = useAccess();
  const id = store!.store_id;
  const toast = useToast();
  const members = useData(async () => must(await supabase().from("store_members").select("*, profiles(full_name, email)").eq("store_id", id).order("created_at")) as any[], [id]);
  const invites = useData(async () => must(await supabase().from("store_invitations").select("*").eq("store_id", id).eq("status", "pending").order("created_at", { ascending: false })) as any[], [id]);
  const [open, setOpen] = React.useState(false);
  const [email, setEmail] = React.useState(""); const [role, setRole] = React.useState("LOJISTA_ATENDENTE");
  const [link, setLink] = React.useState<string | null>(null);

  async function invite() {
    const { data, error } = await supabase().rpc("create_invitation", { p_store: id, p_email: email.trim(), p_role: role });
    if (error) return toast.error("Não foi possível convidar", errorMessage(error));
    setLink(`${env.appUrl}/convite/${data}`); invites.reload();
  }
  async function setActive(m: any, active: boolean) {
    const { error } = await supabase().from("store_members").update({ active }).eq("store_id", id).eq("user_id", m.user_id);
    if (error) return toast.error("Erro", errorMessage(error));
    members.reload();
  }
  async function changeRole(m: any, r: string) {
    const { error } = await supabase().from("store_members").update({ role: r }).eq("store_id", id).eq("user_id", m.user_id);
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Permissão atualizada"); members.reload();
  }
  async function revoke(i: any) { await supabase().from("store_invitations").update({ status: "revoked" }).eq("id", i.id); invites.reload(); }

  return (
    <>
      <PageHeader title="Equipe e permissões" description="Cada pessoa tem login próprio e só vê o que a função permite." actions={<Button onClick={() => { setOpen(true); setLink(null); setEmail(""); }}><UserPlus className="size-4" /> Convidar pessoa</Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Object.entries(PERMS).map(([r, t]) => <Card key={r} className="p-4"><p className="text-sm font-bold">{ROLE_LABEL[r]}</p><p className="mt-1 text-xs text-muted">{t}</p></Card>)}</div>
      <Card className="mb-6">
        <CardHeader title="Membros" />
        <Table>
          <thead><tr><th>Pessoa</th><th>Função</th><th>Desde</th><th>Ativo</th></tr></thead>
          <tbody>{members.data?.map((m) => {
            const editable = m.role !== "LOJISTA_OWNER" && m.user_id !== user?.id && (can.owner(store!.role) || m.role !== "LOJISTA_GERENTE");
            return (
              <tr key={m.user_id}><td><p className="font-semibold">{m.profiles?.full_name || "—"}</p><p className="text-xs text-muted">{m.profiles?.email}</p></td>
                <td>{editable ? <Select value={m.role} onChange={(e) => changeRole(m, e.target.value)} className="h-9 w-44">{["LOJISTA_GERENTE", "LOJISTA_ATENDENTE", "ENTREGADOR"].filter((r) => can.owner(store!.role) || r !== "LOJISTA_GERENTE").map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select> : <Badge tone="brand">{ROLE_LABEL[m.role]}</Badge>}</td>
                <td>{dateTime(m.created_at)}</td>
                <td>{editable ? <Switch checked={m.active} onCheckedChange={(c) => setActive(m, c)} label="Ativo" /> : <Badge tone="success">Ativo</Badge>}</td></tr>
            );
          })}</tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Convites pendentes" />
        {!invites.data?.length ? <EmptyState icon={Users} title="Nenhum convite pendente" /> : (
          <Table><thead><tr><th>E-mail</th><th>Função</th><th>Expira</th><th></th></tr></thead>
            <tbody>{invites.data.map((i) => <tr key={i.id}><td>{i.email}</td><td>{ROLE_LABEL[i.role]}</td><td>{dateTime(i.expires_at)}</td><td className="text-right"><Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(`${env.appUrl}/convite/${i.token}`); toast.success("Link copiado"); }}><Copy className="size-4" /></Button><Button size="sm" variant="ghost" className="text-danger" onClick={() => revoke(i)}>Revogar</Button></td></tr>)}</tbody>
          </Table>
        )}
      </Card>
      <Modal open={open} onOpenChange={setOpen} title="Convidar pessoa" footer={!link && <Button onClick={invite} disabled={!email.includes("@")}>Gerar convite</Button>}>
        {link ? (
          <div className="space-y-3 text-sm"><p>Envie o link abaixo. A pessoa deve criar a conta com <strong>{email}</strong>.</p>
            <div className="flex gap-2"><Input readOnly value={link} /><Button variant="secondary" onClick={() => { navigator.clipboard.writeText(link); toast.success("Link copiado"); }}><Copy className="size-4" /></Button></div>
            <a className="font-semibold text-primary" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(`Convite para a equipe ${store!.name} na FlyBaterias: ${link}`)}`}>Enviar pelo WhatsApp</a></div>
        ) : (
          <div className="space-y-4">
            <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Função" hint={PERMS[role]}><Select value={role} onChange={(e) => setRole(e.target.value)}>{["LOJISTA_GERENTE", "LOJISTA_ATENDENTE", "ENTREGADOR"].filter((r) => can.owner(store!.role) || r !== "LOJISTA_GERENTE").map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
          </div>
        )}
      </Modal>
    </>
  );
}
