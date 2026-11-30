import type { Access } from "@/hooks/use-access";

/** Para onde levar a pessoa depois do login, conforme o papel dela. */
export function homeFor(access: Access | null): string {
  if (!access) return "/cadastro/loja";
  if (access.staff_role) return "/admin";
  const store = access.stores.find((s) => s.role !== "ENTREGADOR");
  if (store) return ["onboarding", "changes_requested"].includes(store.status) && store.role === "LOJISTA_OWNER" ? "/cadastro/loja" : "/painel";
  if (access.driver || access.stores.some((s) => s.role === "ENTREGADOR")) return "/entregador";
  return "/cadastro/loja";
}
