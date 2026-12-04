// Mudança de casa: o jogo saiu do GitHub Pages e foi para o site do Conselho.
// O progresso de um navegador fica preso ao endereço do site, então o jogo antigo
// mostra um botão que leva o save junto no próprio link (depois do #, que não vai
// para servidor nenhum). O jogo novo lê, pergunta se for preciso e guarda.

/** Endereço do jogo no site do Conselho. */
export const SITE_JOGO = 'https://conselho.ukezaraa.com/zumbi/index.html';
const MARCA = '#levar=';

export function casaAntiga() { return /(^|\.)github\.io$/.test(location.hostname); }

// ------------------------------------------------ empacotar (comprime se o navegador souber)
function paraB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function deB64(txt) {
  const bin = atob(txt.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function passar(bytes, stream) {
  const s = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function empacotar(save) {
  const bytes = new TextEncoder().encode(JSON.stringify(save));
  if (typeof CompressionStream === 'function') {
    try { return 'z1.' + paraB64(await passar(bytes, new CompressionStream('deflate-raw'))); } catch (e) { /* segue sem comprimir */ }
  }
  return 'j1.' + paraB64(bytes);
}

export async function desempacotar(txt) {
  const [tipo, dados] = [txt.slice(0, 3), txt.slice(3)];
  let bytes = deB64(dados);
  if (tipo === 'z1.') bytes = await passar(bytes, new DecompressionStream('deflate-raw'));
  else if (tipo !== 'j1.') return null;
  const s = JSON.parse(new TextDecoder().decode(bytes));
  return s && typeof s === 'object' && !Array.isArray(s) && Array.isArray(s.inv) ? s : null;
}

/** No site novo: lê o progresso que veio no link e limpa o link (para não importar de novo ao recarregar). */
export async function receberProgresso() {
  if (!location.hash.startsWith(MARCA)) return null;
  const txt = decodeURIComponent(location.hash.slice(MARCA.length));
  history.replaceState(null, '', location.pathname + location.search);
  try { return await desempacotar(txt); } catch (e) { return null; }
}

// ------------------------------------------------ jogo antigo: faixa com o botão
export function avisoMudanca(pegarSave) {
  if (!casaAntiga()) return;
  const faixa = document.createElement('div');
  faixa.className = 'faixaMudanca';
  faixa.innerHTML = `<span>🏠 <b>O Apocalipse Z mudou de casa!</b> Agora ele fica no site do Conselho, com ranking, Cérebros e progresso salvo na conta.</span>
    <button class="btn mini verde">Levar meu progresso →</button>`;
  const lobby = document.getElementById('lobby');
  lobby.insertBefore(faixa, lobby.querySelector('header').nextSibling);
  faixa.querySelector('button').addEventListener('click', async e => {
    e.target.disabled = true; e.target.textContent = 'Levando…';
    const pacote = await empacotar(pegarSave());
    location.href = SITE_JOGO + MARCA + pacote;
  });
}

// ------------------------------------------------ site novo: pergunta qual usar
const fmt = n => '$' + Math.floor(n || 0).toLocaleString('pt-BR');
export function escolherTrazido(trazido, local) {
  return new Promise(resolve => {
    const d = document.createElement('div');
    d.className = 'overlay on nuvemModal';
    const card = (v, titulo, chave, dica) => `<button class="nuvemOp" data-escolha="${chave}"><b>${titulo}</b>
      <span>Nível <b>${v.nivel}</b> · ${fmt(v.grana)} · ${v.armas} armas</span><span>${v.raids} raids · ${v.extracoes} extrações</span>
      <small>${dica}</small></button>`;
    d.innerHTML = `<div class="nuvemCaixa">
      <h2>Seu progresso chegou! 🏠</h2>
      <p class="sub">Você já tinha jogado aqui também. Qual progresso quer usar? O outro será substituído.</p>
      <div class="nuvemOps">
        ${card(trazido, 'O que eu trouxe', 'trazido', 'Do jogo antigo (GitHub).')}
        ${card(local, 'O que já estava aqui', 'local', 'Deste site, neste aparelho.')}
      </div></div>`;
    document.body.appendChild(d);
    d.querySelectorAll('[data-escolha]').forEach(b => b.addEventListener('click', () => { d.remove(); resolve(b.dataset.escolha === 'trazido'); }));
  });
}
