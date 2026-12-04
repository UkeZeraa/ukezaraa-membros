// Recarga de Cérebros sem sair do jogo: escolhe o pacote, paga com Pix (QR e
// copia e cola aqui mesmo) ou cartão (abre o Mercado Pago em outra aba) e o
// saldo atualiza sozinho quando o pagamento é aprovado.
import { online, conectar, pacotesCerebros, recarregarCerebros, statusPagamento, esc } from './online.js';
import { salvarAgora } from './nuvem.js';
import { som } from './audio.js';

const MOEDA = { nome: 'Cérebros', icone: '🧠' };
let aberta = null;

export function abrirRecarga({ aoCreditar } = {}) {
  if (aberta) return;
  if (!online.disponivel) return;
  const d = document.createElement('div');
  d.className = 'overlay on nuvemModal recarga';
  d.innerHTML = `<div class="nuvemCaixa"><button class="fecharRec" aria-label="Fechar">✕</button><div class="recCorpo"></div></div>`;
  document.body.appendChild(d);
  const corpo = d.querySelector('.recCorpo');
  let vivo = true, espera = null;
  const fechar = () => { vivo = false; clearTimeout(espera); document.removeEventListener('visibilitychange', voltou); d.remove(); aberta = null; };
  aberta = fechar;
  d.querySelector('.fecharRec').addEventListener('click', () => { som.clique(); fechar(); });
  d.addEventListener('click', e => { if (e.target === d) fechar(); });

  // ------------------------------------------------ 1. escolher o pacote
  async function listar(msgErro) {
    if (!online.logado) {
      corpo.innerHTML = `<h2>${MOEDA.icone} Recarregar ${MOEDA.nome}</h2>
        <p class="sub">Entre na sua conta do Conselho para comprar. Seu progresso fica salvo.</p>
        <a class="btn verde" href="${esc(online.entrarUrl)}">Entrar</a>`;
      return;
    }
    corpo.innerHTML = `<h2>${MOEDA.icone} Recarregar ${MOEDA.nome}</h2><p class="sub">Carregando pacotes…</p>`;
    const pacotes = await pacotesCerebros();
    if (!vivo) return;
    if (!pacotes || !pacotes.length) { corpo.innerHTML = `<h2>${MOEDA.icone} Recarregar</h2><p class="sub">Não deu para carregar os pacotes. Tente de novo.</p>`; return; }
    corpo.innerHTML = `<h2>${MOEDA.icone} Recarregar ${MOEDA.nome}</h2>
      <p class="sub">Saldo: <b>${online.cerebros.toLocaleString('pt-BR')}</b> ${MOEDA.nome}. Só visual: não dá vantagem na raid.</p>
      ${msgErro ? `<p class="recErro">${esc(msgErro)}</p>` : ''}
      <div class="recPacotes">${pacotes.map(p => `<div class="recPacote">
        <b>${esc(p.nome)}</b>
        <span class="recQtd">${MOEDA.icone} ${(p.cerebros + p.bonus).toLocaleString('pt-BR')}</span>
        ${p.bonus ? `<small>+${p.bonus} de bônus</small>` : '<small>&nbsp;</small>'}
        <span class="recPreco">${esc(p.preco)}</span>
        <div class="recBotoes">
          <button class="btn mini verde" data-pack="${esc(p.id)}" data-metodo="pix">Pix</button>
          <button class="btn mini" data-pack="${esc(p.id)}" data-metodo="card">Cartão</button>
        </div></div>`).join('')}</div>`;
    corpo.querySelectorAll('[data-pack]').forEach(b => b.addEventListener('click', () => { som.clique(); pagar(b.dataset.pack, b.dataset.metodo); }));
  }

  // ------------------------------------------------ 2. gerar a cobrança
  async function pagar(pack, metodo) {
    corpo.innerHTML = `<h2>${MOEDA.icone} Gerando a cobrança…</h2><p class="sub">Um instante.</p>`;
    salvarAgora();   // garante o progresso salvo antes de qualquer coisa
    const c = await recarregarCerebros(pack, metodo);
    if (!vivo) return;
    if (!c || c.erro || !c.id) return listar(c && c.erro ? c.erro : 'Não deu para gerar a cobrança.');
    if (c.metodo === 'pix') {
      corpo.innerHTML = `<h2>Pix de ${esc(c.valor)}</h2>
        <p class="sub">${MOEDA.icone} ${Number(c.total).toLocaleString('pt-BR')} ${MOEDA.nome} entram assim que o banco confirmar.</p>
        ${c.qr ? `<img class="recQr" alt="QR code do Pix" src="data:image/png;base64,${esc(c.qr)}">` : ''}
        <p class="sub">No celular: copie o código e cole no app do banco (Pix → Copia e cola).</p>
        <div class="recCopia"><input readonly value="${esc(c.pix || '')}"><button class="btn mini verde" id="recCopiar">Copiar</button></div>
        <p class="recStatus"><span class="recRoda"></span> Esperando o pagamento… pode deixar esta janela aberta.</p>`;
      const inp = corpo.querySelector('.recCopia input');
      corpo.querySelector('#recCopiar').addEventListener('click', async e => {
        try { await navigator.clipboard.writeText(inp.value); } catch (err) { inp.select(); document.execCommand('copy'); }
        e.target.textContent = 'Copiado ✔'; som.clique();
      });
    } else {
      corpo.innerHTML = `<h2>Cartão · ${esc(c.valor)}</h2>
        <p class="sub">O pagamento abre numa aba do Mercado Pago. O jogo continua aqui: quando terminar, é só voltar para esta aba.</p>
        <a class="btn verde" href="${esc(c.cartao)}" target="_blank" rel="noopener">Pagar com cartão</a>
        <p class="recStatus"><span class="recRoda"></span> Esperando a confirmação do cartão…</p>`;
    }
    acompanhar(c, Date.now());
  }

  // ------------------------------------------------ 3. esperar a aprovação
  let atual = null;
  async function acompanhar(c, inicio) {
    atual = c;
    clearTimeout(espera);
    if (!vivo) return;
    const st = await statusPagamento(c.id);
    if (!vivo || atual !== c) return;
    if (st === 'approved') return aprovado(c);
    if (st && st !== 'pending') {
      corpo.querySelector('.recStatus').innerHTML = st === 'expired'
        ? 'Essa cobrança expirou. <button class="btn mini" id="recDeNovo">Gerar outra</button>'
        : 'O pagamento não foi aprovado. <button class="btn mini" id="recDeNovo">Tentar de novo</button>';
      corpo.querySelector('#recDeNovo').addEventListener('click', () => listar());
      return;
    }
    if (Date.now() - inicio > 35 * 60 * 1000) {
      corpo.querySelector('.recStatus').innerHTML = 'Ainda não chegou. Se você pagou, os Cérebros entram sozinhos em alguns minutos. <button class="btn mini" id="recDeNovo">Ver pacotes</button>';
      corpo.querySelector('#recDeNovo').addEventListener('click', () => listar());
      return;
    }
    espera = setTimeout(() => acompanhar(c, inicio), 4000);
  }
  // voltou do app do banco ou da aba do cartão: confere na hora
  function voltou() { if (document.visibilityState === 'visible' && atual && vivo) acompanhar(atual, Date.now()); }
  document.addEventListener('visibilitychange', voltou);

  async function aprovado(c) {
    atual = null;
    await conectar();   // saldo novo vindo do servidor
    if (!vivo) return;
    som.raro && som.raro();
    corpo.innerHTML = `<div class="recOk"><div class="recOkIcone">${MOEDA.icone}</div>
      <h2>+${Number(c.total).toLocaleString('pt-BR')} ${MOEDA.nome}!</h2>
      <p class="sub">Pagamento confirmado. Saldo agora: <b>${online.cerebros.toLocaleString('pt-BR')}</b>.</p>
      <button class="btn verde" id="recFim">Voltar ao jogo</button></div>`;
    corpo.querySelector('#recFim').addEventListener('click', fechar);
    if (aoCreditar) aoCreditar(online.cerebros);
  }

  listar();
}
