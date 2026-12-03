import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/config";

const PROTECTED_PREFIXES = ["/membros", "/admin", "/apoiar/pix", "/bem-vindo"];

function buildCsp(nonce: string) {
  const isDev = process.env.NODE_ENV === "development";
  const supabase = supabaseUrl();
  // Chat e jogos usam o Realtime do Supabase (WebSocket).
  const realtime = supabase.replace(/^http/, "ws");
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com https://accounts.google.com${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://accounts.google.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    `connect-src 'self' ${supabase} ${realtime} https://challenges.cloudflare.com https://accounts.google.com`,
    "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com https://drive.google.com https://www.instagram.com https://accounts.google.com",
    "media-src 'self' https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://www.mercadopago.com.br",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

function applySecurityHeaders(response: NextResponse, csp: string) {
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  // "allow-popups": a janela "Fazer login com o Google" precisa conversar com o site.
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Barreira contra CSRF: todo POST que não seja webhook precisa vir do próprio site.
  if (request.method !== "GET" && request.method !== "HEAD" && !pathname.startsWith("/api/webhooks/")) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    let originHost = "";
    try {
      originHost = origin ? new URL(origin).host : "";
    } catch {
      originHost = "";
    }
    if (!originHost || !host || originHost !== host) {
      return new NextResponse("Origem não permitida", { status: 403 });
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  // Sem Supabase configurado: em vez de erro 500, mostra a página que diz o que falta.
  if (!isSupabaseConfigured()) {
    if (pathname.startsWith("/api/")) {
      return applySecurityHeaders(NextResponse.json({ error: "site em configuração" }, { status: 503 }), csp);
    }
    if (pathname !== "/configurar") {
      const url = request.nextUrl.clone();
      url.pathname = "/configurar";
      url.search = "";
      return applySecurityHeaders(NextResponse.rewrite(url, { request: { headers: requestHeaders } }), csp);
    }
    return applySecurityHeaders(response, csp);
  }

  // Renova a sessão do Supabase a cada navegação.
  const supabase = createServerClient(
    supabaseUrl(),
    supabaseAnonKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          const refreshedHeaders = new Headers(request.headers);
          refreshedHeaders.set("x-nonce", nonce);
          refreshedHeaders.set("Content-Security-Policy", csp);
          response = NextResponse.next({ request: { headers: refreshedHeaders } });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  let isLoggedIn = false;
  try {
    const { data } = await supabase.auth.getClaims();
    isLoggedIn = Boolean(data?.claims?.sub);
  } catch {
    isLoggedIn = false;
  }

  if (!isLoggedIn && PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return applySecurityHeaders(NextResponse.redirect(url), csp);
  }

  return applySecurityHeaders(response, csp);
}

export const config = {
  matcher: [
    {
      // /zumbi/ é o jogo (arquivos estáticos com CSP própria no next.config.ts)
      source: "/((?!_next/static|_next/image|favicon.ico|zumbi/|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
