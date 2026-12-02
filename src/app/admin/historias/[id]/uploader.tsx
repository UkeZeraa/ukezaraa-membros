"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { browserClient, type PublicSupabase } from "@/lib/supabase/browser";
import { prepareUploads, registerUploads } from "../../story-actions";

export function Uploader({ sb, chapterId, effects }: { sb: PublicSupabase; chapterId: string; effects: { value: string; label: string }[] }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [effect, setEffect] = useState("surgir");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (files.length === 0 || busy) return;
    setBusy(true);
    setStatus("Preparando…");
    const prep = await prepareUploads(chapterId, files.map((f) => ({ name: f.name, type: f.type, size: f.size })));
    if (prep.error || !prep.targets) {
      setStatus(prep.error ?? "Erro ao preparar.");
      setBusy(false);
      return;
    }
    const storage = browserClient(sb).storage.from("quadros");
    const done: { path: string; kind: "imagem" | "video" }[] = [];
    for (let i = 0; i < prep.targets.length; i++) {
      const t = prep.targets[i];
      setStatus(`Enviando ${i + 1} de ${prep.targets.length}: ${t.name}`);
      const { error } = await storage.uploadToSignedUrl(t.path, t.token, files[i], { contentType: files[i].type });
      if (error) {
        setStatus(`Falhou em "${t.name}". Os anteriores foram salvos.`);
        break;
      }
      done.push({ path: t.path, kind: t.kind });
    }
    if (done.length > 0) {
      const reg = await registerUploads(chapterId, done, effect);
      setStatus(reg.error ?? `${done.length} quadro(s) adicionados.`);
      setFiles([]);
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <div className="mt-4 space-y-3">
      <label className="block cursor-pointer border border-dashed border-nevoa/60 p-6 text-center hover:border-osso">
        <span className="font-mono text-xs uppercase tracking-[0.12em] text-nevoa">Toque para escolher arquivos</span>
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
          className="sr-only"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
        />
        {files.length > 0 && <span className="mt-2 block">{files.length} arquivo(s): {files.map((f) => f.name).join(", ").slice(0, 160)}</span>}
      </label>
      <label className="block">
        <span className="label">Efeito para estes quadros</span>
        <select value={effect} onChange={(e) => setEffect(e.target.value)} className="field">
          {effects.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        </select>
      </label>
      <button type="button" onClick={send} disabled={busy || files.length === 0} className="btn btn-primary">
        {busy ? "Enviando…" : "Enviar"}
      </button>
      {status && <p role="status" className="text-sm text-nevoa">{status}</p>}
    </div>
  );
}
