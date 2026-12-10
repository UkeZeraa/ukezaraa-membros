import { NextResponse, type NextRequest } from "next/server";
import { checkHubAuth, recentDecisions, syncSchema, syncVideos } from "@/lib/hub";
import { audit, rateLimit } from "@/lib/security";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * UkeZaraa Hub ⇄ site.
 *
 * POST: o Hub manda os vídeos publicados (com métricas e votos A/B dos comentários).
 *       A resposta traz, para cada vídeo com enquete, a votação do site e o peso dela.
 * GET:  só lê as decisões mais recentes (para o Hub mostrar o voto do site).
 *
 * Autenticação: "Authorization: Bearer HUB_SYNC_SECRET". Contrato em HUB-INTEGRACAO.md.
 */

const MAX_BODY = 1_500_000;

async function guard(request: NextRequest) {
  if (!(await rateLimit("webhook:hub", 120, 60))) {
    return NextResponse.json({ ok: false, erro: "muitas requisições, espere um minuto" }, { status: 429 });
  }
  if (!checkHubAuth(request.headers.get("authorization"))) {
    await audit("webhook.hub.bad_auth");
    return NextResponse.json({ ok: false, erro: "não autorizado" }, { status: 401 });
  }
  return null;
}

export async function POST(request: NextRequest) {
  const blocked = await guard(request);
  if (blocked) return blocked;

  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ ok: false, erro: "corpo grande demais (máx. 200 vídeos)" }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, erro: "JSON inválido" }, { status: 400 });
  }
  const parsed = syncSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, erro: 'esperado { "videos": [...] } com até 200 itens' }, { status: 400 });
  }

  try {
    const result = await syncVideos(createServiceClient(), parsed.data.videos);
    await audit("webhook.hub.sync", { meta: { recebidos: result.recebidos, novos: result.novos, erros: result.erros.length } });
    return NextResponse.json(result);
  } catch (e) {
    await audit("webhook.hub.error", { meta: { message: e instanceof Error ? e.message.slice(0, 200) : "erro" } });
    return NextResponse.json({ ok: false, erro: "erro ao salvar, tente de novo" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const blocked = await guard(request);
  if (blocked) return blocked;
  const limit = Number(request.nextUrl.searchParams.get("limite") ?? 20);
  const decisoes = await recentDecisions(createServiceClient(), Number.isFinite(limit) ? limit : 20);
  return NextResponse.json({ ok: true, decisoes });
}
