// Progresso salvo na conta do Conselho: joga no celular e continua no PC.
// O save continua no aparelho (localStorage) e funciona offline; quando há login,
// uma cópia vai para o servidor alguns segundos depois de cada mudança.
// Cada gravação leva a "versão" que este aparelho conhece: se outro aparelho
// gravou antes, nada é apagado e o jogo pergunta qual progresso manter.
import { online, baixarSave, subirSave } from './online.js';

const META = 'zumbi-nuvem-v1';
let meta = lerMeta();
let timer = null, enviando = false, pendente = false, travado = false;
let pegarSave = null, aoConflito = null;
export const estadoNuvem = { status: 'offline', quando: null };   // offline | sincronizado | salvando | erro | conflito
let aoMudarStatus = () => {};

function lerMeta() {
  try { return JSON.parse(localStorage.getItem(META)) || {}; } catch (e) { return {}; }
}
function gravarMeta() {
  try { localStorage.setItem(META, JSON.stringify(meta)); } catch (e) { /* sem espaço */ }
}
function status(s) { estadoNuvem.status = s; if (s === 'sincronizado') estadoNuvem.quando = new Date(); aoMudarStatus(estadoNuvem); }

/** Resumo do save local no mesmo formato do servidor (para a pergunta de conflito). */
export function vitrineLocal(s) {
  return { nivel: s.nivel || 1, grana: Math.floor(s.grana || 0), armas: (s.inv || []).length, raids: (s.stats || {}).raids || 0, extracoes: (s.stats || {}).extracoes || 0 };
}
export function novato(s) { return (s.nivel || 1) <= 1 && !((s.stats || {}).raids > 0); }

/**
 * Chamada depois do login. opcoes:
 *  - save: o save local atual
 *  - perguntar(local, conta) → Promise<'conta' | 'aparelho'>
 *  - pegar() → save atual (para os envios automáticos)
 *  - aoMudar(estado) → atualiza o indicador na tela
 * Devolve o save que deve ficar valendo (o local ou o da conta).
 */
export async function sincronizar({ save, perguntar, pegar, aoMudar }) {
  pegarSave = pegar; aoConflito = perguntar;
  if (aoMudar) aoMudarStatus = aoMudar;
  if (!online.logado || !online.id) { status('offline'); return save; }
  const srv = await baixarSave();
  if (!srv) { status('erro'); return save; }
  const mesmaConta = meta.conta === online.id;

  // conta sem nada salvo: sobe o progresso deste aparelho
  if (!srv.save) {
    if (meta.conta && !mesmaConta) {
      // o save deste aparelho é de outra conta: pergunta antes de levar para esta
      const escolha = await perguntar(vitrineLocal(save), null, true);
      if (escolha === 'conta') { meta = { conta: online.id, versao: 0, sujo: true }; gravarMeta(); return { novo: true }; }
    }
    meta = { conta: online.id, versao: 0, sujo: true }; gravarMeta();
    await enviar(save);
    return save;
  }
  // em dia com a conta
  if (mesmaConta && meta.versao === srv.versao) {
    if (meta.sujo) enviar(save); else status('sincronizado');
    return save;
  }
  // outro aparelho jogou depois e este não mudou nada, ou este aparelho é novo: usa o da conta
  if ((mesmaConta && meta.versao < srv.versao && !meta.sujo) || novato(save)) {
    meta = { conta: online.id, versao: srv.versao, sujo: false }; gravarMeta();
    status('sincronizado');
    return srv.save;
  }
  // os dois mudaram: a pessoa escolhe
  const escolha = await perguntar(vitrineLocal(save), srv.resumo, !mesmaConta && !!meta.conta);
  if (escolha === 'conta') {
    meta = { conta: online.id, versao: srv.versao, sujo: false }; gravarMeta();
    status('sincronizado');
    return srv.save;
  }
  meta = { conta: online.id, versao: srv.versao, sujo: true }; gravarMeta();
  await enviar(save);
  return save;
}

/** Marca que o save mudou e envia alguns segundos depois (junta várias mudanças em um envio). */
export function salvarNaNuvem(atraso = 5000) {
  if (!online.logado || meta.conta !== online.id || travado) return;
  meta.sujo = true; gravarMeta();
  clearTimeout(timer);
  timer = setTimeout(() => pegarSave && enviar(pegarSave()), atraso);
}

/** Envia já (fim de raid, fechar a aba). */
export function salvarAgora(keepalive = false) {
  if (!online.logado || meta.conta !== online.id || !meta.sujo || travado || !pegarSave) return;
  clearTimeout(timer);
  return enviar(pegarSave(), keepalive);
}

async function enviar(save, keepalive = false) {
  if (enviando) { pendente = true; return; }
  enviando = true; status('salvando');
  const base = meta.versao || 0;
  const r = await subirSave(save, base, keepalive);
  enviando = false;
  if (r && r.ok && typeof r.versao === 'number') {
    if (meta.versao === base) { meta.versao = r.versao; meta.sujo = pendente; gravarMeta(); }
    status('sincronizado');
  } else if (r && r.conflito) {
    // outro aparelho gravou enquanto este jogava
    travado = true; status('conflito');
    const escolha = aoConflito ? await aoConflito(vitrineLocal(save), r.resumo, false) : 'aparelho';
    travado = false;
    if (escolha === 'conta') { const srv = await baixarSave(); if (srv && srv.save) { meta = { conta: online.id, versao: srv.versao, sujo: false }; gravarMeta(); status('sincronizado'); aoTrocarSave && aoTrocarSave(srv.save); } return; }
    meta.versao = r.versao; meta.sujo = true; gravarMeta();
    return enviar(save);
  } else {
    status('erro');   // sem internet: tenta de novo na próxima mudança
  }
  if (pendente) { pendente = false; enviar(pegarSave ? pegarSave() : save); }
}

let aoTrocarSave = null;
/** O jogo avisa como trocar o save em uso quando a pessoa escolhe o progresso da conta no meio do caminho. */
export function quandoTrocarSave(fn) { aoTrocarSave = fn; }

/** Progresso apagado de propósito: o próximo envio substitui o da conta. */
export function recomecarNuvem() {
  if (meta.conta === online.id) { meta.sujo = true; gravarMeta(); }
}

/** Progresso trocado por fora (veio do jogo antigo): o próximo sincronizar leva para a conta. */
export function marcarMudado() {
  meta.sujo = true; gravarMeta();
}
