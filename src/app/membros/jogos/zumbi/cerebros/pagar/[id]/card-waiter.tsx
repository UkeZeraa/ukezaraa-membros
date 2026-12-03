"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Pergunta ao servidor a cada 4 s se o cartão foi aprovado (o webhook pode atrasar). */
export function CardWaiter({ paymentId }: { paymentId: string }) {
  const router = useRouter();
  const [tentativas, setTentativas] = useState(0);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const res = await fetch(`/api/pix/${paymentId}`, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as { status: string };
          if (json.status !== "pending") {
            stop = true;
            router.refresh();
            return;
          }
        }
      } catch {
        // tenta de novo
      }
      if (!stop) {
        setTentativas((t) => t + 1);
        timer = setTimeout(tick, 4000);
      }
    }
    timer = setTimeout(tick, 1500);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [paymentId, router]);

  return (
    <p role="status" aria-live="polite" className="mt-6 text-nevoa">
      {tentativas < 30
        ? "Esperando a confirmação do Mercado Pago…"
        : "Ainda não chegou. Se você fechou o pagamento sem terminar, volte aos pacotes e gere outro. Se pagou, os Cérebros entram sozinhos em alguns minutos."}
    </p>
  );
}
