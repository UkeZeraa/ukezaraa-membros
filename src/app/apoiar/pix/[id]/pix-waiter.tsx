"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function PixWaiter({ paymentId, code, expiresAt }: { paymentId: string; code: string; expiresAt: string | null }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState("pending");
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await fetch(`/api/pix/${paymentId}`, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as { status: string };
          if (!stop) setStatus(json.status);
          if (json.status !== "pending") {
            stop = true;
            router.refresh();
            return;
          }
        }
      } catch {
        // tenta de novo no próximo ciclo
      }
      if (!stop) timer = setTimeout(tick, 4000);
    }
    let timer = setTimeout(tick, 4000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [paymentId, router]);

  useEffect(() => {
    if (!expiresAt) return;
    const end = new Date(expiresAt).getTime();
    const update = () => setLeft(Math.max(0, Math.floor((end - Date.now()) / 1000)));
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  const mm = left !== null ? String(Math.floor(left / 60)).padStart(2, "0") : "--";
  const ss = left !== null ? String(left % 60).padStart(2, "0") : "--";

  return (
    <div className="mt-8 space-y-5">
      <div>
        <label htmlFor="pix-code" className="label">Pix copia e cola</label>
        <textarea id="pix-code" readOnly value={code} rows={4} className="field font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
      </div>
      <button type="button" className="btn btn-primary" onClick={copy}>
        {copied ? "Código copiado" : "Copiar código Pix"}
      </button>
      <p role="status" aria-live="polite" className="text-nevoa">
        {status === "pending"
          ? `Esperando o pagamento… o código vale por mais ${mm}:${ss}. Esta página atualiza sozinha.`
          : "Pagamento atualizado. Carregando…"}
      </p>
    </div>
  );
}
