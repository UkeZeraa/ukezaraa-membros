"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
  if (existing) {
    return new Promise((resolve) => existing.addEventListener("load", () => resolve(), { once: true }));
  }
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("turnstile"));
    document.head.appendChild(s);
  });
}

/**
 * Verificação anti-robô do Cloudflare. Coloca o token num campo escondido
 * "captcha" do formulário. Mude `resetKey` para pedir um token novo.
 */
export function Turnstile({ resetKey }: { resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  // O token fica preso ao resetKey em que foi gerado; um resetKey novo invalida o anterior.
  const [tok, setTok] = useState<{ key: unknown; value: string }>({ key: resetKey, value: "" });
  const token = tok.key === resetKey ? tok.value : "";
  const keyRef = useRef(resetKey);
  const [failed, setFailed] = useState(false);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          theme: "dark",
          language: "pt-br",
          callback: (t: string) => setTok({ key: keyRef.current, value: t }),
          "expired-callback": () => setTok({ key: keyRef.current, value: "" }),
          "error-callback": () => setFailed(true),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    keyRef.current = resetKey;
    if (resetKey === undefined) return;
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, [resetKey]);

  if (!siteKey) {
    // Ambiente de desenvolvimento sem chave: o servidor aceita só fora de produção.
    return <input type="hidden" name="captcha" value="dev" />;
  }

  return (
    <div>
      <div ref={box} className="min-h-[65px]" />
      <input type="hidden" name="captcha" value={token} />
      {failed && (
        <p className="mt-2 text-sm text-fome">
          A verificação anti-robô não carregou. Desative bloqueadores de anúncio para este site e recarregue a página.
        </p>
      )}
    </div>
  );
}
