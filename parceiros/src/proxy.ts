import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Executa antes das páginas: renova a sessão (cookies) e bloqueia áreas logadas
 * para quem não entrou. As permissões REAIS são verificadas no banco (RLS).
 */
const PROTECTED = ["/painel", "/admin", "/entregador", "/cadastro/loja"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // getClaims valida a assinatura do token localmente (chaves públicas do projeto) e só
  // renova a sessão quando necessário — sem ida ao Supabase em toda navegação.
  const { data, error } = await supabase.auth.getClaims();
  const authed = Boolean(data?.claims?.sub);
  // Falha temporária (rede, limite de requisições, 5xx) não expulsa o usuário:
  // a proteção real está no banco (RLS) e nos layouts das áreas logadas.
  const status = (error as { status?: number } | null)?.status ?? 0;
  const transient = Boolean(error) && (status === 0 || status === 429 || status >= 500) && !/session|jwt|token/i.test(error?.message ?? "");
  const path = request.nextUrl.pathname;
  if (!authed && !transient && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
    const to = request.nextUrl.clone();
    to.pathname = "/entrar";
    to.searchParams.set("next", path);
    return NextResponse.redirect(to);
  }
  return response;
}

export const config = {
  matcher: ["/painel/:path*", "/admin/:path*", "/entregador/:path*", "/cadastro/loja/:path*", "/entrar"],
};
