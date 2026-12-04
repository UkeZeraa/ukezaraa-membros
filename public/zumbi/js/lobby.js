// Base / lobby: personalizar equipamento, arsenal, loja e escolher a raid.
import * as THREE from 'three';
import {
  TIERS, PERKS, TIPOS, CAMOS, COLETES, CONSUMIVEIS, CAIXAS, ZONAS, ZUMBIS, MODIFICADORES, PERICIAS, BOSS_PESOS,
  SLOTS_MOD, MODS, MOD_POR_ID, EVENTOS, modCabe, slotLiberado, maestria, killsParaNivel,
  stats, barras, rolarTier, novaArma, carregar, normalizarSave, salvar, resetar, armaPorUid, fmt,
  xpProximo, gerarMissao, zonaLiberada, CONQUISTAS, CARTAS, desafioDiario, hojeStr, pontosDiario,
  COSMETICOS, COS_POR_ID, SLOTS_COS, RARIDADE_COS, MOEDA, cosLiberado, poderDe, resumoPerfil, GADGETS,
} from './dados.js';
import { criarArma, criarZumbi, criarSobrevivente } from './modelos.js';
import { online, conectar, enviarPerfil, comecarRaid, terminarRaid, ranking as buscarRanking, comprarCosmetico, esc } from './online.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { iniciarAudio, som, setSom, tocarMusica } from './audio.js';
import { sincronizar, salvarNaNuvem, salvarAgora, recomecarNuvem, quandoTrocarSave, estadoNuvem, novato, vitrineLocal, marcarMudado } from './nuvem.js';
import { iniciarRaid } from './raid.js';
import { abrirRecarga } from './recarga.js';
import { receberProgresso, avisoMudanca, escolherTrazido } from './mudanca.js';

const $ = id => document.getElementById(id);
const mobile = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (mobile) document.body.classList.add('mobile');

let save = carregar();
setSom(save.opcoes.som);
const MAX_INV = 40;

let aba = 'raid';
let slotFoco = 'primaria';
let armaFoco = null;        // uid em destaque na vitrine
let filtroTier = -1;
let zonaSel = -1;          // -1: escolhe sozinho a melhor zona para o nível
let raidAtual = null;
let modo = 'raid';
let raidDiaria = null;      // desafio diário em andamento
let modSlotFoco = null;     // slot de acessório aberto na tela de equipamento
const modsSel = new Set();
while (save.missoes.length < 3) save.missoes.push(gerarMissao(save));

// ---------------- miniaturas e vitrine 3D ----------------
const thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
thumbR.setSize(240, 120);
thumbR.outputColorSpace = THREE.SRGBColorSpace;
thumbR.toneMapping = THREE.ACESFilmicToneMapping;
const thumbCena = new THREE.Scene();
{ const pm = new THREE.PMREMGenerator(thumbR); thumbCena.environment = pm.fromScene(new RoomEnvironment(thumbR), 0.04).texture; pm.dispose(); }
thumbCena.add(new THREE.AmbientLight(0xffffff, 0.9));
const tl = new THREE.DirectionalLight(0xffffff, 2.5); tl.position.set(1, 2, 2); thumbCena.add(tl);
const thumbCam = new THREE.PerspectiveCamera(30, 2, 0.1, 20);
const thumbCache = new Map();

function enquadrar(obj, cam, margem = 1.1) {
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  obj.position.sub(c);
  const raio = Math.max(s.x / cam.aspect, s.y, s.z / cam.aspect) * 0.5;
  const dist = raio / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * margem;
  return dist;
}

function miniatura(arma) {
  const k = `${arma.tipo}|${arma.tier}|${arma.camo}|${JSON.stringify(arma.mods || {})}|${maestria(arma).nivel}`;
  if (thumbCache.has(k)) return thumbCache.get(k);
  const m = criarArma(arma);
  const piv = new THREE.Group(); piv.add(m);
  m.rotation.y = Math.PI / 2;
  thumbCena.add(piv);
  piv.updateMatrixWorld(true);
  const d = enquadrar(m, thumbCam, 1.0);
  thumbCam.position.set(0, 0.02, d); thumbCam.lookAt(0, 0, 0);
  thumbR.setClearColor(0x000000, 0);
  thumbR.render(thumbCena, thumbCam);
  const url = thumbR.domElement.toDataURL();
  thumbCena.remove(piv);
  m.traverse(o => { if (o.material) o.material.dispose(); });
  thumbCache.set(k, url);
  return url;
}

const prevCanvas = $('preview');
const prevR = new THREE.WebGLRenderer({ canvas: prevCanvas, antialias: true, alpha: true });
prevR.setPixelRatio(Math.min(devicePixelRatio, 2));
prevR.outputColorSpace = THREE.SRGBColorSpace;
prevR.toneMapping = THREE.ACESFilmicToneMapping;
prevR.toneMappingExposure = 1.1;
const prevCena = new THREE.Scene();
{ const pm = new THREE.PMREMGenerator(prevR); prevCena.environment = pm.fromScene(new RoomEnvironment(prevR), 0.04).texture; pm.dispose(); }
prevCena.add(new THREE.AmbientLight(0xffffff, 0.6));
const pl = new THREE.DirectionalLight(0xffffff, 2.5); pl.position.set(2, 3, 2); prevCena.add(pl);
const pl2 = new THREE.DirectionalLight(0xff9070, 1.0); pl2.position.set(-2, 0, -2); prevCena.add(pl2);
const prevLuzTier = new THREE.PointLight(0xffffff, 3, 3, 1); prevLuzTier.position.set(0, -0.4, 0.5); prevCena.add(prevLuzTier);
const prevCam = new THREE.PerspectiveCamera(30, 2, 0.1, 20);
const prevPiv = new THREE.Group(); prevCena.add(prevPiv);
let prevModelo = null, prevArrasto = null, prevGiro = 0.6, prevAuto = true;

function mostrarPreview(arma) {
  if (prevModelo) { prevPiv.remove(prevModelo); prevModelo.traverse(o => o.material && o.material.dispose()); prevModelo = null; }
  if (!arma) return;
  prevModelo = criarArma(arma);
  prevPiv.add(prevModelo);
  prevPiv.rotation.set(0, 0, 0);
  prevPiv.updateMatrixWorld(true);
  prevCam.aspect = 1.6;
  const d = enquadrar(prevModelo, prevCam, 0.9);
  prevCam.userData.dist = d;
  prevLuzTier.color.set(TIERS[arma.tier].cor);
  prevLuzTier.intensity = 1 + arma.tier * 0.8;
}
prevCanvas.addEventListener('pointerdown', e => { prevArrasto = e.clientX; prevAuto = false; prevCanvas.setPointerCapture(e.pointerId); });
prevCanvas.addEventListener('pointermove', e => { if (prevArrasto !== null) { prevGiro += (e.clientX - prevArrasto) * 0.01; prevArrasto = e.clientX; } });
prevCanvas.addEventListener('pointerup', () => { prevArrasto = null; setTimeout(() => prevAuto = true, 2500); });

function loopPreview(t) {
  requestAnimationFrame(loopPreview);
  if (raidAtual || aba !== 'equip' || !prevModelo) return;
  const w = prevCanvas.clientWidth, h = prevCanvas.clientHeight;
  if (!w || !h) return;
  if (prevCanvas.width !== Math.floor(w * prevR.getPixelRatio()) || prevCanvas.height !== Math.floor(h * prevR.getPixelRatio())) prevR.setSize(w, h, false);
  prevCam.aspect = w / h; prevCam.updateProjectionMatrix();
  const d = (prevCam.userData.dist || 1) * Math.max(1, 1.6 / prevCam.aspect);
  prevCam.position.set(0, d * 0.18, d); prevCam.lookAt(0, 0, 0);
  if (prevAuto) prevGiro += 0.008;
  prevPiv.rotation.y = prevGiro + Math.PI / 2;
  prevModelo.userData.animar?.(t / 1000);
  prevR.render(prevCena, prevCam);
}
requestAnimationFrame(loopPreview);

// ---------------- palco do personagem (tela Jogar, Visual e fim de raid) ----------------
function criarPalco(canvas, { chao = true, fundo = null } = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: !fundo });
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.15;
  const cena = new THREE.Scene();
  if (fundo) { cena.background = new THREE.Color(fundo); cena.fog = new THREE.Fog(fundo, 6, 22); }
  { const pm = new THREE.PMREMGenerator(R); cena.environment = pm.fromScene(new RoomEnvironment(R), 0.04).texture; pm.dispose(); }
  cena.add(new THREE.HemisphereLight(0xffe8d8, 0x2a1a14, 0.9));
  const sol = new THREE.DirectionalLight(0xfff0e0, 2.4); sol.position.set(2, 4, 3); cena.add(sol);
  const contra = new THREE.DirectionalLight(0xff6040, 1.6); contra.position.set(-3, 2, -3); cena.add(contra);
  if (chao) {
    const disco = new THREE.Mesh(new THREE.CircleGeometry(1.4, 40), new THREE.MeshStandardMaterial({ color: 0x1a1414, roughness: 0.9 }));
    disco.rotation.x = -Math.PI / 2; cena.add(disco);
    const aro = new THREE.Mesh(new THREE.RingGeometry(1.32, 1.42, 48), new THREE.MeshBasicMaterial({ color: 0xd8331f, toneMapped: false }));
    aro.rotation.x = -Math.PI / 2; aro.position.y = 0.005; cena.add(aro);
  }
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  const piv = new THREE.Group(); cena.add(piv);
  let boneco = null, chave = '', giro = 0.5, auto = true, arrasto = null;
  canvas.addEventListener('pointerdown', e => { arrasto = e.clientX; auto = false; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (arrasto !== null) { giro += (e.clientX - arrasto) * 0.012; arrasto = e.clientX; } });
  canvas.addEventListener('pointerup', () => { arrasto = null; setTimeout(() => auto = true, 3000); });
  const p = {
    cena, cam, R, piv, extra: new THREE.Group(), girar: true,
    setVisual(v, arma) {
      const k = JSON.stringify(v) + (arma ? arma.uid + arma.camo + arma.tier : '');
      if (k === chave) return;
      chave = k;
      if (boneco) { piv.remove(boneco); boneco.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose?.(); }); }
      boneco = criarSobrevivente(v);
      if (arma) {
        const m = criarArma(arma); m.scale.setScalar(1.15);
        m.position.set(0.05, -0.55, -0.22); m.rotation.set(-1.2, 0, 0);
        boneco.userData.bracos[1].add(m);
        boneco.userData.bracos[1].rotation.x = 0.9; boneco.userData.bracos[0].rotation.x = 0.75; boneco.userData.bracos[0].rotation.z = 0.45;
      }
      piv.add(boneco);
    },
    get boneco() { return boneco; },
    quadro(t, camFn) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const pr = R.getPixelRatio();
      if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) R.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      if (camFn) camFn(cam, t);
      else { const d = Math.max(4.6, 3.6 / Math.min(1, cam.aspect)); cam.position.set(0, 1.35, d); cam.lookAt(0, 0.95, 0); }
      if (p.girar) { if (auto) giro += 0.006; piv.rotation.y = giro; }
      if (boneco) {
        const ud = boneco.userData;
        ud.corpo.position.y = Math.sin(t * 1.6) * 0.012;                // respirando
        ud.cab.rotation.y = Math.sin(t * 0.7) * 0.25;
      }
      R.render(cena, cam);
    },
  };
  cena.add(p.extra);
  return p;
}
const palcoJogar = criarPalco($('bonecoJogar'));
const palcoVisual = criarPalco($('bonecoVisual'));
let cosPrevia = null;   // item que está sendo visto (ainda não equipado)
function armaDoBoneco() { return armaPorUid(save, save.equip.primaria) || armaPorUid(save, save.equip.secundaria); }
function visualAtual() {
  // nunca mostra item que a pessoa não tem (exceto na prévia da aba Visual)
  const v = { ...save.visual };
  for (const sl of SLOTS_COS) if (v[sl.id] && !temCos(COS_POR_ID[v[sl.id]])) v[sl.id] = sl.id === 'roupa' ? 'sobrevivente' : null;
  return v;
}
function temCos(c) { return !!c && (cosLiberado(save, c) || online.cosmeticos.includes(c.id)); }
(function loopPalcos(t) {
  requestAnimationFrame(loopPalcos);
  if (raidAtual) return;
  const s = t / 1000;
  if (aba === 'raid') { palcoJogar.setVisual(visualAtual(), armaDoBoneco()); palcoJogar.quadro(s); }
  if (aba === 'visual') { palcoVisual.setVisual(cosPrevia ? { ...visualAtual(), [cosPrevia.slot]: cosPrevia.id } : visualAtual(), null); palcoVisual.quadro(s); }
})(0);

// ---------------- helpers de UI ----------------
function tagTier(t) { return `<span class="tag" style="background:${TIERS[t].cor}">${TIERS[t].nome}</span>`; }
function equipadaEm(uid) {
  if (save.equip.primaria === uid) return 'primaria';
  if (save.equip.secundaria === uid) return 'secundaria';
  return null;
}
function gravar() {
  salvar(save);
  salvarNaNuvem();
  atualizarTopo();
}
function atualizarTopo() {
  $('grana').textContent = fmt(save.grana);
  $('cerebros').textContent = online.logado ? online.cerebros.toLocaleString('pt-BR') : online.disponivel ? 'Entrar' : '–';
  $('carteiraCerebros').style.display = online.disponivel ? '' : 'none';
  $('conta').innerHTML = online.logado ? `@${esc(online.username || 'conta')} <span class="nuvem ${estadoNuvem.status}" title="${TXT_NUVEM[estadoNuvem.status] || ''}">${ICONE_NUVEM[estadoNuvem.status] || ''}</span>` : '';
}
const ICONE_NUVEM = { sincronizado: '☁ salvo', salvando: '☁ salvando…', erro: '☁ offline', conflito: '☁ ?' };
const TXT_NUVEM = {
  sincronizado: 'Progresso salvo na sua conta: dá para continuar em outro aparelho.',
  salvando: 'Salvando o progresso na sua conta…',
  erro: 'Sem conexão com o servidor: o progresso está salvo neste aparelho e sobe quando a internet voltar.',
  conflito: 'Há dois progressos diferentes: escolha qual manter.',
};

// pergunta qual progresso manter quando o aparelho e a conta têm progressos diferentes
function perguntarProgresso(local, conta, outraConta) {
  return new Promise(resolve => {
    const d = document.createElement('div');
    d.className = 'overlay on nuvemModal';
    const quem = online.username ? '@' + esc(online.username) : 'sua conta';
    const card = (v, titulo, chave, dica) => `<button class="nuvemOp" data-escolha="${chave}"><b>${titulo}</b>
      ${v ? `<span>Nível <b>${v.nivel}</b> · ${fmt(v.grana)} · ${v.armas} armas</span><span>${v.raids} raids · ${v.extracoes} extrações</span>` : '<span>Personagem novo, nível 1</span>'}
      <small>${dica}</small></button>`;
    d.innerHTML = `<div class="nuvemCaixa">
      <h2>Qual progresso você quer usar?</h2>
      <p class="sub">${outraConta ? 'O progresso deste aparelho foi feito em <b>outra conta</b>.' : 'Você jogou em outro aparelho e também neste.'} O que você não escolher será substituído.</p>
      <div class="nuvemOps">
        ${conta === null && outraConta ? card(null, `Começar do zero em ${quem}`, 'conta', 'O progresso deste aparelho continua na outra conta.')
          : card(conta, `Salvo em ${quem}`, 'conta', 'O que está guardado no servidor.')}
        ${card(local, outraConta ? `Levar este progresso para ${quem}` : 'Neste aparelho', 'aparelho', 'O que está salvo neste navegador.')}
      </div></div>`;
    document.body.appendChild(d);
    d.querySelectorAll('[data-escolha]').forEach(b => b.addEventListener('click', () => {
      const e = b.dataset.escolha;
      if (e === 'aparelho' && conta && conta.nivel > local.nivel && !confirm(`O progresso da conta tem nível ${conta.nivel} e o deste aparelho ${local.nivel}. Substituir mesmo o da conta?`)) return;
      d.remove(); resolve(e);
    }));
  });
}
function ordenarInv() { save.inv.sort((a, b) => b.tier - a.tier || a.tipo.localeCompare(b.tipo)); }

function cartaArma(a, extras = '') {
  const t = TIERS[a.tier];
  return `<div class="carta t${a.tier} ${a.tier === 5 ? 'mitico' : ''}" style="--cor:${t.cor}" data-uid="${a.uid}">
    ${equipadaEm(a.uid) ? '<span class="eqTag">EQUIPADA</span>' : ''}
    <img src="${miniatura(a)}" alt="">
    <div class="t">${t.nome} · ${TIPOS[a.tipo].nome} · <span style="color:#ffd86a">Nv ${maestria(a).nivel}</span>${Object.keys(a.mods || {}).length ? ' · 🔧' + Object.keys(a.mods).length : ''}</div>
    <div class="n">${a.nome}</div>${extras}</div>`;
}

// ---------------- abas ----------------
document.querySelectorAll('#abas button').forEach(b => b.addEventListener('click', () => { iniciarAudio(); tocarMusica('lobby'); som.clique(); trocarAba(b.dataset.aba); }));
function trocarAba(id) {
  aba = id;
  document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('on', b.dataset.aba === id));
  document.querySelectorAll('.aba').forEach(s => s.classList.toggle('on', s.id === 'aba-' + id));
  render();
}
function render() {
  gravar();
  if (aba === 'equip') renderEquip();
  if (aba === 'arsenal') renderArsenal();
  if (aba === 'loja') renderLoja();
  if (aba === 'raid') renderRaid();
  if (aba === 'pericias') renderPericias();
  if (aba === 'missoes') renderMissoes();
  if (aba === 'bestiario') renderBestiario();
  if (aba === 'visual') renderVisual();
  if (aba === 'ranking') renderRanking();
  const prontas = save.missoes.filter(m => m.progresso >= m.qtd).length;
  document.querySelector('[data-aba="missoes"]').textContent = 'Missões' + (prontas ? ` (${prontas}!)` : '');
  document.querySelector('[data-aba="pericias"]').textContent = 'Perícias' + (save.pontos ? ` (+${save.pontos})` : '');
}

// ---------------- EQUIPAMENTO ----------------
function renderEquip() {
  const prim = armaPorUid(save, save.equip.primaria), sec = armaPorUid(save, save.equip.secundaria);
  const colete = COLETES.find(c => c.id === save.colete);
  const slotArma = (id, rot, a) => `<div class="slot ${slotFoco === id ? 'foco' : ''}" data-slot="${id}" style="border-left:4px solid ${a ? TIERS[a.tier].cor : '#444'}">
      <div class="rot">${rot}</div>
      <div class="nome" style="color:${a ? TIERS[a.tier].cor : '#777'}">${a ? a.nome : 'Vazio'}</div>
      <div class="sub">${a ? TIERS[a.tier].nome + ' · ' + TIPOS[a.tipo].nome : 'Toque para escolher'}</div>
      ${a ? `<img src="${miniatura(a)}">` : ''}</div>`;
  const qtd = (id) => {
    const c = CONSUMIVEIS[id];
    return `<div class="slot" data-slot="${id}"><div class="rot">${c.nome}s (${fmt(c.preco)} cada)</div>
      <div class="qtd"><b style="font-size:18px">${save[id]}</b>/${c.max}
      <button data-comprar="${id}">+</button></div></div>`;
  };
  $('slots').innerHTML =
    slotArma('primaria', 'Arma primária', prim) +
    slotArma('secundaria', 'Arma secundária', sec) +
    `<div class="slot ${slotFoco === 'colete' ? 'foco' : ''}" data-slot="colete"><div class="rot">Colete</div>
      <div class="nome">${colete.nome}</div><div class="sub">${colete.armadura ? '+' + colete.armadura + ' de armadura' : 'Sem proteção'}</div></div>` +
    qtd('granadas') + qtd('kits') + qtd('torretas') + GADGETS.map(qtd).join('');

  $('slots').querySelectorAll('[data-slot]').forEach(el => el.addEventListener('click', e => {
    if (e.target.dataset.comprar) return;
    const s = el.dataset.slot;
    if (CONSUMIVEIS[s]) return;
    slotFoco = s; som.clique();
    if (s === 'primaria') armaFoco = save.equip.primaria;
    if (s === 'secundaria') armaFoco = save.equip.secundaria;
    renderEquip();
  }));
  $('slots').querySelectorAll('[data-comprar]').forEach(b => b.addEventListener('click', () => comprarConsumivel(b.dataset.comprar)));

  // lista de escolha
  const lista = $('escolhaLista');
  if (slotFoco === 'colete') {
    $('escolhaTitulo').textContent = 'Coletes';
    lista.innerHTML = COLETES.map(c => {
      const tem = save.coletes.includes(c.id);
      return `<div class="item ${save.colete === c.id ? 'on' : ''}" data-colete="${c.id}" style="--cor:${tem ? '#5ab0ff' : '#555'}">
        <div><div class="n">${c.nome}</div><div class="t">${c.armadura} armadura ${tem ? '' : '· ' + fmt(c.preco)}</div></div>
        ${save.colete === c.id ? '<span class="eq">EQUIPADO</span>' : tem ? '' : '<span class="eq" style="color:#fd6">COMPRAR</span>'}</div>`;
    }).join('');
    lista.querySelectorAll('[data-colete]').forEach(el => el.addEventListener('click', () => {
      const c = COLETES.find(x => x.id === el.dataset.colete);
      if (!save.coletes.includes(c.id)) {
        if (save.grana < c.preco) return aviso('Grana insuficiente');
        save.grana -= c.preco; save.coletes.push(c.id); som.pegar();
      }
      save.colete = c.id; som.clique();
      renderEquip();
    }));
    $('vitrineInfo').innerHTML = `<h2>${COLETES.find(c => c.id === save.colete).nome}</h2>
      <p style="color:var(--fraco);font-size:13px">A armadura absorve 60% do dano recebido até acabar.</p>`;
    mostrarPreview(null);
    return;
  }
  const slot = slotFoco;
  if (modSlotFoco && armaPorUid(save, armaFoco)) { renderListaMods(armaPorUid(save, armaFoco)); vitrine(armaPorUid(save, armaFoco), slot); return; }
  $('escolhaTitulo').textContent = slot === 'primaria' ? 'Armas primárias' : 'Armas secundárias';
  const compat = save.inv.filter(a => TIPOS[a.tipo].slot === slot);
  lista.innerHTML = compat.length ? compat.map(a => `<div class="item ${armaFoco === a.uid ? 'on' : ''}" data-uid="${a.uid}" style="--cor:${TIERS[a.tier].cor}">
      <img src="${miniatura(a)}"><div><div class="t">${TIERS[a.tier].nome} · ${TIPOS[a.tipo].nome}</div><div class="n">${a.nome}</div></div>
      ${save.equip[slot] === a.uid ? '<span class="eq">EQUIPADA</span>' : ''}</div>`).join('')
    : '<p style="color:var(--fraco);font-size:13px">Nenhuma arma deste tipo. Abra caixas na Loja ou ache nas raids!</p>';
  lista.querySelectorAll('[data-uid]').forEach(el => el.addEventListener('click', () => {
    armaFoco = el.dataset.uid; som.clique(); renderEquip();
  }));

  if (!armaFoco || !armaPorUid(save, armaFoco) || TIPOS[armaPorUid(save, armaFoco).tipo].slot !== slot) armaFoco = save.equip[slot] || (compat[0] && compat[0].uid);
  vitrine(armaPorUid(save, armaFoco), slot);
}

function vitrine(a, slot) {
  const info = $('vitrineInfo');
  if (!a) { info.innerHTML = ''; mostrarPreview(null); return; }
  mostrarPreview(a);
  const st = stats(a), br = barras(a), t = TIERS[a.tier], ms = maestria(a);
  const valores = {
    Dano: Math.round(st.dano) + (st.projeteis > 1 ? '×' + st.projeteis : ''),
    'Dano/seg': Math.round(st.dano * st.projeteis * st.rpm / 60),
    Cadência: Math.round(st.rpm) + ' rpm',
    Precisão: Math.round((1 - st.disp / 0.1) * 100) + '%',
    Alcance: Math.round(st.alcance) + ' m',
    Pente: st.pente,
    Recarga: st.recarga.toFixed(1) + ' s',
  };
  const equipada = save.equip[slot] === a.uid;
  info.innerHTML = `${tagTier(a.tier)} <span style="color:var(--fraco);font-size:12px">${TIPOS[a.tipo].nome} · ${st.auto ? 'Automática' : 'Semi-automática'}</span>
    <h2 style="color:${t.cor}">${a.nome}</h2>
    <div class="perks">${PERKS[a.tier].map(p => `<span>★ ${p}</span>`).join('') || '<span>Sem vantagens</span>'}</div>
    <div class="maestria"><div><b>Maestria Nv ${ms.nivel}</b> <span>${ms.titulo}</span><small>${ms.nivel >= 10 ? 'MÁXIMA' : `${ms.kills}/${ms.fim} abates`}</small></div>
      <div class="b"><i style="width:${ms.prog * 100}%"></i></div>
      <small>+${(ms.nivel - 1) * 2}% dano · +${ms.nivel - 1}% cadência · recarga −${((ms.nivel - 1) * 1.5).toFixed(1)}%</small></div>
    <div class="barras">${Object.keys(br).map(k => `<span>${k}</span><div class="b"><i style="width:${br[k] * 100}%;background:linear-gradient(90deg,#666,${t.cor})"></i></div><span class="v">${valores[k]}</span>`).join('')}</div>
    <div class="modSlots">${SLOTS_MOD.map(sl => {
      const lib = slotLiberado(a, sl.id), id = a.mods && a.mods[sl.id], m = id && MOD_POR_ID[id];
      return `<button class="modSlot ${lib ? '' : 'bloq'} ${modSlotFoco === sl.id ? 'foco' : ''}" data-mslot="${sl.id}" ${m ? `style="--cor:${TIERS[m.tier].cor}"` : ''}>
        <i>${sl.icone}</i><span>${sl.nome}</span><b>${lib ? (m ? m.nome : 'Vazio') : (TIPOS[a.tipo].slotsMod && !TIPOS[a.tipo].slotsMod.includes(sl.id)) ? '— não usa' : '🔒 Maestria ' + sl.nivel}</b></button>`;
    }).join('')}</div>
    <div class="camoSel">${CAMOS.map(c => `<button title="${c.nome}${save.camos.includes(c.id) ? '' : ' (compre na Loja)'}" data-camo="${c.id}" class="${a.camo === c.id ? 'on' : ''} ${save.camos.includes(c.id) ? '' : 'bloq'}" style="background:${c.cor}"></button>`).join('')}</div>
    <div style="margin-top:12px;display:flex;gap:8px">
      <button class="btn verde" id="btnEquipar" ${equipada ? 'disabled' : ''}>${equipada ? 'Equipada' : 'Equipar'}</button>
    </div>`;
  info.querySelectorAll('[data-mslot]').forEach(b => b.addEventListener('click', () => {
    const sl = b.dataset.mslot;
    if (TIPOS[a.tipo].slotsMod && !TIPOS[a.tipo].slotsMod.includes(sl)) return aviso(`${TIPOS[a.tipo].nome} não usa este acessório`);
    if (!slotLiberado(a, sl)) return aviso(`Slot liberado na Maestria ${SLOTS_MOD.find(x => x.id === sl).nivel} (mate zumbis com esta arma)`);
    modSlotFoco = modSlotFoco === sl ? null : sl; som.clique(); renderEquip();
  }));
  info.querySelectorAll('[data-camo]').forEach(b => b.addEventListener('click', () => {
    if (!save.camos.includes(b.dataset.camo)) return aviso('Compre esta camuflagem na Loja');
    a.camo = b.dataset.camo; som.clique(); renderEquip();
  }));
  $('btnEquipar').addEventListener('click', () => { save.equip[slot] = a.uid; som.pegar(); renderEquip(); });
}

const ROT_STAT = { dano: 'Dano', rpm: 'Cadência', pente: 'Pente', recarga: 'Recarga', disp: 'Dispersão', alcance: 'Alcance', recuo: 'Recuo', zoom: 'Zoom' };
function deltaMod(a, slotId, modId) {
  const antes = stats(a), depois = stats(a, { [slotId]: modId });
  const linhas = [];
  for (const k of ['dano', 'rpm', 'pente', 'alcance', 'recuo', 'disp', 'recarga']) {
    if (!antes[k]) continue;
    const d = (depois[k] / antes[k] - 1) * 100;
    if (Math.abs(d) < 0.5) continue;
    const bom = (k === 'recarga' || k === 'disp' || k === 'recuo') ? d < 0 : d > 0;
    linhas.push(`<span class="${bom ? 'bom' : 'ruim'}">${d > 0 ? '+' : ''}${Math.round(d)}% ${ROT_STAT[k]}</span>`);
  }
  if (depois.zoom !== antes.zoom) linhas.push(`<span class="bom">+${(depois.zoom - antes.zoom).toFixed(1)}× Zoom</span>`);
  for (const [k, nome] of [['fogo', 'Incendiária'], ['explosivo', 'Explosiva'], ['eletrico', 'Elétrica'], ['silencioso', 'Silenciosa'], ['termico', 'Térmica']]) if (depois[k] && !antes[k]) linhas.push(`<span class="bom">${nome}</span>`);
  if (depois.perfura > antes.perfura) linhas.push('<span class="bom">+Perfura</span>');
  if (depois.vampiro > antes.vampiro) linhas.push('<span class="bom">+Roubo de vida</span>');
  return linhas.join('');
}
function instalarMod(a, slotId, modId) {
  const antigo = a.mods && a.mods[slotId];
  if (antigo) save.mods[antigo] = (save.mods[antigo] || 0) + 1;
  a.mods = { ...(a.mods || {}) };
  if (modId) { save.mods[modId]--; if (save.mods[modId] <= 0) delete save.mods[modId]; a.mods[slotId] = modId; }
  else delete a.mods[slotId];
}
function renderListaMods(a) {
  const sl = SLOTS_MOD.find(x => x.id === modSlotFoco);
  $('escolhaTitulo').textContent = `Acessórios · ${sl.nome}`;
  const lista = $('escolhaLista');
  const atual = a.mods && a.mods[sl.id];
  const dono = MODS.filter(m => m.slot === sl.id && modCabe(m, a));
  const linha = m => {
    const tem = save.mods[m.id] || 0, inst = atual === m.id;
    return `<div class="item modItem ${inst ? 'on' : ''}" data-mod="${m.id}" style="--cor:${TIERS[m.tier].cor}">
      <div style="flex:1"><div class="t">${TIERS[m.tier].nome}${tem ? ` · você tem ×${tem}` : ''}</div><div class="n">${m.nome}</div>
      <div class="desc">${m.desc}</div><div class="delta">${deltaMod(a, sl.id, m.id)}</div></div>
      ${inst ? '<span class="eq">INSTALADO</span>' : tem ? '<span class="eq" style="color:#7dff8e">INSTALAR</span>' : m.preco ? `<span class="eq" style="color:#fd6">COMPRAR ${fmt(m.preco)}</span>` : '<span class="eq" style="color:#888">SÓ EM BAÚS</span>'}</div>`;
  };
  lista.innerHTML = `<button class="btn mini" id="btnVoltarArmas">← Voltar às armas</button>` +
    (atual ? `<div class="item modItem" data-remover="1" style="--cor:#a33"><div><div class="n">Remover ${MOD_POR_ID[atual].nome}</div><div class="desc">Volta para o inventário</div></div></div>` : '') +
    (dono.length ? dono.map(linha).join('') : '<p style="color:var(--fraco);font-size:13px">Nenhum acessório compatível.</p>');
  $('btnVoltarArmas').addEventListener('click', () => { modSlotFoco = null; som.clique(); renderEquip(); });
  lista.querySelectorAll('[data-mod]').forEach(el => el.addEventListener('click', () => {
    const m = MOD_POR_ID[el.dataset.mod];
    if (atual === m.id) return;
    if (!(save.mods[m.id] > 0)) {
      if (!m.preco) return aviso('Este acessório só aparece em baús, elites e chefes');
      if (save.grana < m.preco) return aviso('Grana insuficiente');
      save.grana -= m.preco; save.mods[m.id] = (save.mods[m.id] || 0) + 1;
    }
    instalarMod(a, sl.id, m.id); som.pegar(); renderEquip();
  }));
  lista.querySelectorAll('[data-remover]').forEach(el => el.addEventListener('click', () => { instalarMod(a, sl.id, null); som.clique(); renderEquip(); }));
}

function comprarConsumivel(id) {
  const c = CONSUMIVEIS[id];
  if ((save[id] || 0) >= c.max) return aviso('Limite atingido');
  if (save.grana < c.preco) return aviso('Grana insuficiente');
  save.grana -= c.preco; save[id] = (save[id] || 0) + 1; som.pegar();
  render();
}

// ---------------- ARSENAL ----------------
function renderArsenal() {
  ordenarInv();
  $('filtros').innerHTML = `<button data-f="-1" class="${filtroTier === -1 ? 'on' : ''}">Todas (${save.inv.length}/${MAX_INV})</button>` +
    TIERS.map((t, i) => `<button data-f="${i}" class="${filtroTier === i ? 'on' : ''}" style="color:${t.cor}">${t.nome} (${save.inv.filter(a => a.tier === i).length})</button>`).join('');
  $('filtros').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { filtroTier = +b.dataset.f; som.clique(); renderArsenal(); }));
  const lista = save.inv.filter(a => filtroTier < 0 || a.tier === filtroTier);
  $('arsenalGrade').innerHTML = lista.map(a => cartaArma(a, `<div class="acoes">
      <button class="btn mini" data-ver="${a.uid}">Ver</button>
      <button class="btn mini perigo" data-vender="${a.uid}" ${equipadaEm(a.uid) ? 'disabled' : ''}>Desmontar ${fmt(TIERS[a.tier].venda)}</button></div>`)).join('');
  $('arsenalGrade').querySelectorAll('[data-ver]').forEach(b => b.addEventListener('click', () => {
    const a = armaPorUid(save, b.dataset.ver);
    slotFoco = TIPOS[a.tipo].slot; armaFoco = a.uid; trocarAba('equip');
  }));
  $('arsenalGrade').querySelectorAll('[data-vender]').forEach(b => b.addEventListener('click', () => {
    const a = armaPorUid(save, b.dataset.vender);
    if (a.tier >= 3 && !confirm(`Desmontar ${a.nome} (${TIERS[a.tier].nome})?`)) return;
    save.inv = save.inv.filter(x => x.uid !== a.uid);
    save.grana += TIERS[a.tier].venda; som.pegar();
    renderArsenal();
  }));
}

// ---------------- LOJA ----------------
function renderLoja() {
  $('caixas').innerHTML = CAIXAS.map(c => {
    const tot = c.pesos.reduce((a, b) => a + b, 0);
    return `<div class="loja"><div class="caixaIcone ${c.id}">📦</div><h4>${c.nome}</h4>
      <div class="chances">${c.pesos.map((p, i) => p ? `<i style="width:${p / tot * 100}%;background:${TIERS[i].cor}"></i>` : '').join('')}</div>
      <div class="chancesTxt">${c.pesos.map((p, i) => p ? `<b style="color:${TIERS[i].cor}">${TIERS[i].nome}</b> ${(p / tot * 100).toFixed(p / tot < 0.01 ? 1 : 0)}%` : '').filter(Boolean).join(' · ')}</div>
      <button class="btn" data-caixa="${c.id}">Abrir · <span class="preco">${fmt(c.preco)}</span></button></div>`;
  }).join('');
  $('caixas').querySelectorAll('[data-caixa]').forEach(b => b.addEventListener('click', () => abrirCaixa(CAIXAS.find(c => c.id === b.dataset.caixa))));

  const slotsIc = Object.fromEntries(SLOTS_MOD.map(s => [s.id, s]));
  $('oficina').innerHTML = MODS.map(m => {
    const tem = save.mods[m.id] || 0;
    return `<div class="loja mod" style="--cor:${TIERS[m.tier].cor}"><div class="t" style="color:${TIERS[m.tier].cor}">${slotsIc[m.slot].icone} ${slotsIc[m.slot].nome} · ${TIERS[m.tier].nome}</div><h4>${m.nome}</h4>
      <div style="font-size:12px;color:var(--fraco);min-height:48px">${m.desc}</div>
      ${m.preco ? `<button class="btn mini" data-mcomprar="${m.id}">Comprar · <span class="preco">${fmt(m.preco)}</span></button>` : '<small style="color:#888">Só em baús, elites e chefes</small>'}
      ${tem ? `<small style="display:block;color:#7dff8e;margin-top:4px">No inventário: ×${tem}</small>` : ''}</div>`;
  }).join('');
  $('oficina').querySelectorAll('[data-mcomprar]').forEach(b => b.addEventListener('click', () => {
    const m = MOD_POR_ID[b.dataset.mcomprar];
    if (save.grana < m.preco) return aviso('Grana insuficiente');
    save.grana -= m.preco; save.mods[m.id] = (save.mods[m.id] || 0) + 1; som.pegar(); render();
  }));
  $('suprimentos').innerHTML = Object.entries(CONSUMIVEIS).map(([id, c]) => `<div class="loja"><h4>${c.icone} ${c.nome}</h4>
    <div style="font-size:12px;color:var(--fraco)">${c.desc} Você tem ${save[id] || 0}/${c.max}.</div>
    <button class="btn" data-sup="${id}" ${save[id] >= c.max ? 'disabled' : ''}>Comprar · <span class="preco">${fmt(c.preco)}</span></button></div>`).join('');
  $('suprimentos').querySelectorAll('[data-sup]').forEach(b => b.addEventListener('click', () => comprarConsumivel(b.dataset.sup)));

  $('coletes').innerHTML = COLETES.filter(c => c.preco).map(c => {
    const tem = save.coletes.includes(c.id);
    return `<div class="loja"><h4>🦺 ${c.nome}</h4><div style="font-size:12px;color:var(--fraco)">+${c.armadura} de armadura</div>
      <button class="btn" data-colete="${c.id}" ${tem ? 'disabled' : ''}>${tem ? 'Comprado' : 'Comprar · <span class="preco">' + fmt(c.preco) + '</span>'}</button></div>`;
  }).join('');
  $('coletes').querySelectorAll('[data-colete]').forEach(b => b.addEventListener('click', () => {
    const c = COLETES.find(x => x.id === b.dataset.colete);
    if (save.grana < c.preco) return aviso('Grana insuficiente');
    save.grana -= c.preco; save.coletes.push(c.id); save.colete = c.id; som.pegar(); render();
  }));

  $('camos').innerHTML = CAMOS.filter(c => c.preco).map(c => {
    const tem = save.camos.includes(c.id);
    return `<div class="loja" style="width:160px"><div style="height:40px;border-radius:4px;background:${c.cor};border:1px solid #555"></div><h4>${c.nome}</h4>
      <button class="btn mini" data-camo="${c.id}" ${tem ? 'disabled' : ''}>${tem ? 'Comprada' : fmt(c.preco)}</button></div>`;
  }).join('');
  $('camos').querySelectorAll('[data-camo]').forEach(b => b.addEventListener('click', () => {
    const c = CAMOS.find(x => x.id === b.dataset.camo);
    if (save.grana < c.preco) return aviso('Grana insuficiente');
    save.grana -= c.preco; save.camos.push(c.id); som.pegar(); render();
  }));
}

function abrirCaixa(caixa) {
  iniciarAudio();
  if (save.grana < caixa.preco) return aviso('Grana insuficiente');
  if (save.inv.length >= MAX_INV) return aviso('Arsenal cheio! Desmonte algumas armas.');
  save.grana -= caixa.preco;
  const tier = rolarTier(caixa.pesos);
  const premio = novaArma(null, tier);
  save.inv.push(premio);
  gravar();

  const fita = $('roletaFita');
  const itens = [];
  const VENC = 42;
  for (let i = 0; i < 50; i++) itens.push(i === VENC ? premio : novaArma(null, rolarTier(caixa.pesos)));
  fita.innerHTML = itens.map(a => cartaArma(a)).join('');
  fita.querySelectorAll('.eqTag').forEach(e => e.remove());
  fita.style.transition = 'none';
  fita.style.transform = 'translateX(0)';
  $('roletaPremio').innerHTML = '';
  $('roletaOk').style.display = 'none';
  $('roleta').classList.add('on');
  const janela = fita.parentElement.clientWidth, larg = 110;
  const alvo = VENC * larg + larg / 2 - janela / 2 + (Math.random() * 70 - 35);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    fita.style.transition = 'transform 5s cubic-bezier(.12,.75,.15,1)';
    fita.style.transform = `translateX(${-alvo}px)`;
  }));
  let ultimoIdx = -1;
  const t0 = performance.now();
  (function tick() {
    const m = new DOMMatrix(getComputedStyle(fita).transform);
    const idx = Math.floor((-m.m41 + janela / 2) / larg);
    if (idx !== ultimoIdx) { ultimoIdx = idx; som.tick(); }
    if (performance.now() - t0 < 5100) requestAnimationFrame(tick);
    else {
      $('roletaPremio').innerHTML = cartaArma(premio) + `<div style="margin-top:8px">${PERKS[premio.tier].map(p => '★ ' + p).join(' &nbsp; ') || ''}</div>`;
      $('roletaOk').style.display = 'block';
      if (premio.tier >= 3) som.raro(); else som.pegar();
    }
  })();
}
$('roletaOk').addEventListener('click', () => { $('roleta').classList.remove('on'); render(); });

// ---------------- JOGAR (tela inicial) ----------------
function zonaRecomendada() {
  let melhor = 0;
  ZONAS.forEach((z, i) => { if (zonaLiberada(save, z) && save.nivel >= z.nivelRec) melhor = i; });
  return melhor;
}
function renderRaid() {
  if (zonaSel < 0 || !zonaLiberada(save, ZONAS[zonaSel])) zonaSel = zonaRecomendada();
  const pod = poderDe(save);
  const prox = xpProximo(save.nivel);
  $('jogadorInfo').innerHTML = `<div class="jiNome">${online.logado ? '@' + esc(online.username) : 'Sobrevivente'}</div>
    <div class="jiLinha"><span>Nível <b>${save.nivel}</b></span><span>Poder <b class="poder">⚡ ${pod.toLocaleString('pt-BR')}</b></span></div>
    <div class="xpBarra"><i style="width:${Math.min(100, save.xp / prox * 100)}%"></i></div>
    ${online.disponivel && !online.logado ? `<a class="btn mini" href="${esc(online.entrarUrl)}">Entrar para aparecer no ranking</a>` : ''}`;

  $('modos').innerHTML = [
    ['raid', '🚁 Raid', 'Ondas, chefe e extração'],
    ['sobrevivencia', '♾ Sobrevivência', `Recorde: onda ${save.stats.melhorSobrevivencia || 0}`],
    ['diario', '📅 Desafio do dia', save.diario && save.diario.data === hojeStr() ? `Recorde: ${save.diario.melhor} pts` : 'Igual para todos hoje'],
  ].map(([id, nome, d]) => `<button data-modo="${id}" class="${modo === id ? 'on' : ''}">${nome}<small>${d}</small></button>`).join('');
  $('modos').querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => { modo = b.dataset.modo; som.clique(); renderRaid(); }));

  const s0 = save.stats;
  $('estatisticas').innerHTML = `Raids: ${s0.raids} · Extrações: ${s0.extracoes} · Mortes: ${s0.mortes} · Zumbis abatidos: ${s0.abates} · Headshots: ${s0.headshots || 0}`;

  if (modo === 'diario') {
    const d = desafioDiario(), z = ZONAS[d.zonaIdx], feito = save.diario && save.diario.data === d.data;
    $('zonaDica').textContent = '';
    $('zonas').innerHTML = `<div class="diarioBox">
      <b>Desafio de ${d.data.split('-').reverse().join('/')}</b> · <b>${z.nome}</b> · ${d.mods.map(id => MODIFICADORES.find(m => m.id === id).nome).join(' + ')}<br>
      Armas fornecidas: <b>${d.armas.map(a => `${TIPOS[a.tipo].nome} ${TIERS[a.tier].nome}`).join(' + ')}</b>. Seus itens não são gastos e o loot extraído é seu.<br>
      ${feito ? `Recorde de hoje: <b>${save.diario.melhor} pts</b>${save.diario.premio ? ' · prêmio já recebido ✔' : ''}` : 'Primeira extração do dia: <b>+$1.500 e 1 acessório</b>.'}</div>`;
    $('resumoLoadout').innerHTML = '<span class="sub">Equipamento fornecido pelo desafio.</span>';
    $('resumoRecompensa').textContent = '';
    $('mods').innerHTML = '';
    return;
  }
  const rec = zonaRecomendada();
  $('zonaDica').textContent = zonaSel === rec ? '' : `recomendada para você: ${ZONAS[rec].nome}`;
  $('zonas').innerHTML = ZONAS.map((z, i) => {
    const lib = zonaLiberada(save, z), luz = '#' + z.luz.toString(16).padStart(6, '0'), cor = '#' + z.neblina.toString(16).padStart(6, '0');
    const req = z.requer && ZONAS.find(o => o.id === z.requer);
    const dificil = save.nivel < z.nivelRec;
    return `<button class="zonaMini ${zonaSel === i ? 'on' : ''} ${lib ? '' : 'bloq'}" data-z="${i}" style="--luz:${luz};--neb:${cor}">
      <span class="zNome">${lib ? '' : '🔒 '}${z.nome}</span>
      <span class="zDif">${'☠'.repeat(Math.max(1, Math.round(z.dif * 1.5)))}</span>
      <span class="zSub">${lib ? `${z.ondas} ondas · ×${z.recompensa}` : `extraia de ${req.nome}`}</span>
      ${i === rec ? '<span class="zSelo">RECOMENDADA</span>' : dificil && lib ? `<span class="zSelo aviso">nível ${z.nivelRec}+</span>` : ''}</button>`;
  }).join('');
  $('zonas').querySelectorAll('[data-z]').forEach(el => el.addEventListener('click', () => {
    if (!zonaLiberada(save, ZONAS[+el.dataset.z])) return aviso('Zona bloqueada: extraia da zona anterior para liberar');
    zonaSel = +el.dataset.z; som.clique(); renderRaid();
  }));

  const z = ZONAS[zonaSel];
  const bonus = MODIFICADORES.filter(m => modsSel.has(m.id)).reduce((a, m) => a + m.bonus, 0);
  $('mods').innerHTML = MODIFICADORES.map(m => `<div class="mod ${modsSel.has(m.id) ? 'on' : ''}" data-mod="${m.id}">
    <b>${m.icone} ${m.nome}</b> <span class="bon">+${Math.round(m.bonus * 100)}%</span><br>${m.desc}</div>`).join('');
  $('mods').querySelectorAll('[data-mod]').forEach(el => el.addEventListener('click', () => {
    const id = el.dataset.mod;
    if (modsSel.has(id)) modsSel.delete(id); else modsSel.add(id);
    som.clique(); renderRaid();
  }));
  $('resumoRecompensa').innerHTML = `<b>${z.nome}</b>: ${z.descricao}<br>Chefe: <b style="color:#ff7090">${z.chefes.map(c => ZUMBIS[c].nome).join(' + ')}</b> · Recompensa ×${(z.recompensa * (1 + bonus)).toFixed(2)}${modsSel.size ? ` (com ${modsSel.size} modificador${modsSel.size > 1 ? 'es' : ''})` : ''}`;

  const prim = armaPorUid(save, save.equip.primaria), sec = armaPorUid(save, save.equip.secundaria);
  const col = COLETES.find(c => c.id === save.colete);
  $('resumoLoadout').innerHTML = [prim, sec].filter(Boolean).map(a => `<div class="item" style="--cor:${TIERS[a.tier].cor};cursor:default"><img src="${miniatura(a)}"><div><div class="t">${TIERS[a.tier].nome}</div><div class="n">${a.nome}</div></div></div>`).join('') +
    `<div class="item" style="--cor:#5ab0ff;cursor:default"><div><div class="t">${col.nome}</div><div class="n">💣${save.granadas} ✚${save.kits} ⚙${save.torretas || 0} ${GADGETS.map(g => CONSUMIVEIS[g].icone + (save[g] || 0)).join(' ')}</div></div></div>`;
}
document.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => { som.clique(); trocarAba(b.dataset.ir); }));

// ---------------- VISUAL (cosméticos) ----------------
let cosSlot = 'roupa';
function precoCos(c) {
  if (c.gratis) return 'Grátis';
  if (c.chefe) return `Relíquia: só cai do chefe ${ZUMBIS[c.chefe] ? ZUMBIS[c.chefe].nome : c.chefe} (muito rara)`;
  if (c.nivel && !c.preco) return `Libera no nível ${c.nivel}`;
  return `${MOEDA.icone} ${c.preco} ${MOEDA.nome}`;
}
function renderVisual() {
  const v = visualAtual();
  $('cosSlots').innerHTML = `<div class="saldoCos">${MOEDA.icone} <b>${online.logado ? online.cerebros.toLocaleString('pt-BR') : '–'}</b> ${MOEDA.nome}
      ${online.disponivel ? (online.logado ? `<button class="btn mini verde" id="btnRecarga">+ Recarregar</button>` : `<a class="btn mini" href="${esc(online.entrarUrl)}">Entrar para comprar</a>`)
        : '<small>Jogue pelo site do Conselho para comprar com Pix ou cartão.</small>'}</div>` +
    SLOTS_COS.map(sl => {
      const c = COS_POR_ID[v[sl.id]];
      const rar = c ? RARIDADE_COS[c.rar] : null;
      return `<div class="slot ${cosSlot === sl.id ? 'foco' : ''}" data-cslot="${sl.id}" style="border-left:4px solid ${rar ? rar.cor : '#444'}">
        <div class="rot">${sl.icone} ${sl.nome}</div><div class="nome" style="color:${rar ? rar.cor : '#777'}">${c ? c.nome : 'Nada'}</div></div>`;
    }).join('') + `<p class="sub" style="margin-top:6px">Os itens são só visuais e vão aparecer para os outros no multiplayer. As <b style="color:${RARIDADE_COS[6].cor}">Relíquias</b> caem dos chefes, muito raramente.</p>`;
  const br = $('btnRecarga');
  if (br) br.addEventListener('click', () => { som.clique(); recarregar(); });
  $('cosSlots').querySelectorAll('[data-cslot]').forEach(el => el.addEventListener('click', () => { cosSlot = el.dataset.cslot; cosPrevia = null; som.clique(); renderVisual(); }));
  const lista = COSMETICOS.filter(c => c.slot === cosSlot).sort((a, b) => (temCos(b) - temCos(a)) || a.rar - b.rar);
  $('cosTitulo').textContent = SLOTS_COS.find(x => x.id === cosSlot).nome;
  const nada = cosSlot !== 'roupa' ? `<div class="item ${!v[cosSlot] ? 'on' : ''}" data-cos="" style="--cor:#555"><div><div class="n">Nada</div><div class="t">tirar</div></div></div>` : '';
  $('cosLista').innerHTML = nada + lista.map(c => {
    const rar = RARIDADE_COS[c.rar], tem = temCos(c), eq = v[cosSlot] === c.id;
    return `<div class="item ${eq ? 'on' : ''} ${tem ? '' : 'trancado'} ${c.rar === 6 ? 'reliquia' : ''}" data-cos="${c.id}" style="--cor:${rar.cor}">
      <div style="flex:1"><div class="t">${rar.nome}</div><div class="n">${c.nome}</div><div class="desc">${tem ? (eq ? 'Equipado' : 'Seu') : precoCos(c)}</div></div>
      ${eq ? '<span class="eq">USANDO</span>' : tem ? '<span class="eq" style="color:#7dff8e">USAR</span>' : c.preco ? `<span class="eq" style="color:#ffb0e0">${MOEDA.icone}${c.preco}</span>` : '<span class="eq" style="color:#888">🔒</span>'}</div>`;
  }).join('');
  $('cosLista').querySelectorAll('[data-cos]').forEach(el => el.addEventListener('click', () => {
    const id = el.dataset.cos;
    som.clique();
    if (!id) { save.visual[cosSlot] = null; cosPrevia = null; gravar(); enviarPerfilDepois(); return renderVisual(); }
    const c = COS_POR_ID[id];
    if (temCos(c)) { save.visual[cosSlot] = id; cosPrevia = null; gravar(); enviarPerfilDepois(); return renderVisual(); }
    cosPrevia = c; renderVisual();
  }));
  // detalhes do item em prévia (ou do equipado)
  const foco = cosPrevia || COS_POR_ID[v[cosSlot]];
  if (!foco) { $('cosInfo').innerHTML = '<p class="sub">Escolha um item na lista para ver no personagem.</p>'; return; }
  const rar = RARIDADE_COS[foco.rar], tem = temCos(foco);
  $('cosInfo').innerHTML = `<span class="tag" style="background:${rar.cor}">${rar.nome}</span>
    <h2 style="color:${rar.cor}">${foco.nome}</h2><p class="sub">${foco.desc}</p>
    <p style="margin-top:6px">${tem ? '✔ Você tem este item.' : precoCos(foco)}</p>
    ${!tem && foco.preco ? `<button class="btn verde" id="btnComprarCos">Comprar por ${MOEDA.icone} ${foco.preco}</button>` : ''}
    ${cosPrevia && !tem ? '<p class="sub">Você está vendo uma prévia.</p>' : ''}`;
  const bc = $('btnComprarCos');
  if (bc) bc.addEventListener('click', async () => {
    if (!online.disponivel) return aviso(`Abra o jogo pelo site do Conselho para comprar com ${MOEDA.nome}`);
    if (!online.logado) { location.href = online.entrarUrl; return; }
    if (online.cerebros < foco.preco) { aviso(`Faltam ${foco.preco - online.cerebros} ${MOEDA.nome}`); setTimeout(recarregar, 400); return; }
    if (!confirm(`Comprar ${foco.nome} por ${foco.preco} ${MOEDA.nome}?`)) return;
    bc.disabled = true;
    const res = await comprarCosmetico(foco.id);
    if (res && res.ok) { save.visual[foco.slot] = foco.id; cosPrevia = null; som.raro(); aviso(`${foco.nome} é seu!`, true); gravar(); enviarPerfilDepois(); }
    else aviso(res && res.erro ? res.erro : 'Não deu para comprar agora. Tente de novo.');
    renderVisual();
  });
}

// ---------------- RANKING ----------------
let rankCache = {}, rankT = {}, rankPeriodo = 'geral', rankOrdem = 'pontos';
const ORDENS_SEMANA = [['pontos', '🏆 Pontos'], ['abates', '🧟 Abates'], ['chefes', '💀 Chefes'], ['onda', '♾ Maior onda']];
function faltaTexto(iso) {
  const ms = new Date(iso).getTime() - Date.now();
  if (!(ms > 0)) return '';
  const d = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000) % 24;
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor(ms / 60000) % 60}min`;
}
async function renderRanking() {
  const pod = poderDe(save);
  $('rankTopo').innerHTML = `<div class="rankEu"><div><small>SEU PODER</small><b>⚡ ${pod.toLocaleString('pt-BR')}</b></div>
    <div class="sub">Poder = nível + suas 2 melhores armas (raridade e maestria) + extrações, chefes, abates, recorde na Sobrevivência e conquistas.
    No ranking vale o que o servidor conferiu nas suas raids. A temporada semanal zera toda segunda: qualquer um pode ganhar.</div></div>
    <div class="rankAbas">
      <button data-rp="geral" class="${rankPeriodo === 'geral' ? 'on' : ''}">Geral</button>
      <button data-rp="semana" class="${rankPeriodo === 'semana' ? 'on' : ''}">📅 Esta semana</button>
      ${rankPeriodo === 'semana' ? '<span class="sep"></span>' + ORDENS_SEMANA.map(([k, n]) => `<button data-ro="${k}" class="${rankOrdem === k ? 'on' : ''}">${n}</button>`).join('') : ''}
      <span class="fim" id="rankFim"></span>
    </div>`;
  $('rankTopo').querySelectorAll('[data-rp]').forEach(b => b.addEventListener('click', () => { som.clique(); rankPeriodo = b.dataset.rp; renderRanking(); }));
  $('rankTopo').querySelectorAll('[data-ro]').forEach(b => b.addEventListener('click', () => { som.clique(); rankOrdem = b.dataset.ro; renderRanking(); }));
  if (!online.disponivel) { $('rankLista').innerHTML = '<p class="sub">O ranking global aparece quando você joga pelo site do Conselho (com login).</p>'; return; }
  const chave = rankPeriodo === 'semana' ? 'semana:' + rankOrdem : 'geral';
  if (!rankCache[chave] || performance.now() - (rankT[chave] || 0) > 30000) {
    $('rankLista').innerHTML = '<p class="sub">Carregando ranking...</p>';
    const r = await buscarRanking(rankPeriodo, rankOrdem);
    rankT[chave] = performance.now();
    rankCache[chave] = r && Array.isArray(r.itens) ? r : { itens: [] };
  }
  if (aba !== 'ranking' || chave !== (rankPeriodo === 'semana' ? 'semana:' + rankOrdem : 'geral')) return;
  const dados = rankCache[chave], it = dados.itens, eu = dados.eu;
  const souEu = x => online.username && x.username === online.username ? 'eu' : '';
  const medalha = p => p <= 3 ? ['🥇', '🥈', '🥉'][p - 1] : p;
  if (rankPeriodo === 'semana') {
    if (dados.fim && $('rankFim')) $('rankFim').textContent = `Termina em ${faltaTexto(dados.fim)}`;
    const valor = x => rankOrdem === 'abates' ? `🧟 ${Number(x.abates).toLocaleString('pt-BR')}` : rankOrdem === 'chefes' ? `💀 ${x.chefes}` : rankOrdem === 'onda' ? `♾ onda ${x.melhorOnda}` : `🏆 ${Number(x.pontos).toLocaleString('pt-BR')}`;
    $('rankLista').innerHTML = (eu ? `<p class="sub">Esta semana você está em <b>${eu.pos}º</b> (${valor(eu)}).</p>` : online.logado ? '<p class="sub">Termine uma raid esta semana para entrar na temporada.</p>' : `<p class="sub"><a href="${esc(online.entrarUrl)}">Entre</a> para disputar a temporada.</p>`) +
      (it.length ? `<ol class="rank">${it.map(x => `<li class="${souEu(x)}">
        <span class="pos">${medalha(x.pos)}</span>
        <span class="quem"><b>@${esc(x.username)}</b><small>${Number(x.raids) || 0} raids · ${Number(x.abates) || 0} abates · ${Number(x.extracoes) || 0} extrações · ${Number(x.chefes) || 0} chefes · Sobrevivência onda ${Number(x.melhorOnda) || 0}</small></span>
        <span class="pod">${valor(x)}</span></li>`).join('')}</ol>` : '<p class="sub">Ninguém jogou esta semana ainda. A temporada é sua!</p>');
    return;
  }
  $('rankLista').innerHTML = (eu && eu.pos ? `<p class="sub">Você está em <b>${eu.pos}º</b> com <b>⚡ ${Number(eu.poder).toLocaleString('pt-BR')}</b>.</p>` : online.logado ? '<p class="sub">Termine uma raid para entrar no ranking.</p>' : `<p class="sub"><a href="${esc(online.entrarUrl)}">Entre</a> para aparecer no ranking.</p>`) +
    (it.length ? `<ol class="rank">${it.map(x => `<li class="${souEu(x)}">
      <span class="pos">${medalha(x.pos)}</span>
      <span class="quem"><b>@${esc(x.username)}</b><small>Nível ${Number(x.nivel) || 1} · ${Number(x.extracoes) || 0} extrações · ${Number(x.chefes) || 0} chefes · melhor onda ${Number(x.melhorOnda) || 0}</small></span>
      <span class="pod">⚡ ${Number(x.poder).toLocaleString('pt-BR')}</span></li>`).join('')}</ol>` : '<p class="sub">Ninguém no ranking ainda. Seja o primeiro!</p>');
}
let tPerfil = 0;
function enviarPerfilDepois() {
  clearTimeout(tPerfil);
  tPerfil = setTimeout(() => enviarPerfil(resumoPerfil(save)), 1500);
}

// ---------------- PERÍCIAS ----------------
function renderPericias() {
  const prox = xpProximo(save.nivel);
  $('nivelBox').innerHTML = `<div class="nv">Nível ${save.nivel}</div>
    <div class="xpBarra"><i style="width:${Math.min(100, save.xp / prox * 100)}%"></i></div>
    <div style="font-size:12px;color:var(--fraco)">${save.xp} / ${prox} XP · Ganhe XP eliminando zumbis, extraindo e completando missões.
    Cada nível dá 1 ponto de perícia.</div>
    <div style="margin-top:6px;font-weight:800;color:#b080ff">Pontos disponíveis: ${save.pontos}</div>
    <button class="btn mini" id="btnResetPer" style="margin-top:6px">Redistribuir pontos (${fmt(500)})</button>`;
  $('periciasGrade').innerHTML = PERICIAS.map(p => {
    const n = save.pericias[p.id] || 0;
    return `<div class="pericia"><div class="ic">${p.icone}</div><div class="info"><b>${p.nome}</b><small>${p.desc}</small>
      <div class="pontinhos">${Array.from({ length: p.max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div></div>
      <button class="btn mini" data-per="${p.id}" ${save.pontos <= 0 || n >= p.max ? 'disabled' : ''}>+</button></div>`;
  }).join('');
  $('periciasGrade').querySelectorAll('[data-per]').forEach(b => b.addEventListener('click', () => {
    if (save.pontos <= 0) return;
    save.pericias[b.dataset.per] = (save.pericias[b.dataset.per] || 0) + 1;
    save.pontos--; som.pegar(); render();
  }));
  $('btnResetPer').addEventListener('click', () => {
    const gastos = Object.values(save.pericias).reduce((a, b) => a + b, 0);
    if (!gastos) return aviso('Nenhum ponto gasto');
    if (save.grana < 500) return aviso('Grana insuficiente');
    save.grana -= 500; save.pontos += gastos; save.pericias = {}; som.clique(); render();
  });
}
function ganharXp(qtd) {
  save.xp += qtd;
  let subiu = 0;
  while (save.xp >= xpProximo(save.nivel)) { save.xp -= xpProximo(save.nivel); save.nivel++; save.pontos++; subiu++; }
  return subiu;
}

// ---------------- MISSÕES ----------------
function checarConquistas(r) {
  save.conquistas ||= {};
  const novas = [];
  for (const c of CONQUISTAS) {
    if (save.conquistas[c.id]) continue;
    let ok = false;
    try { ok = c.teste(save, r); } catch (e) { ok = false; }
    if (!ok) continue;
    save.conquistas[c.id] = Date.now();
    save.grana += c.grana;
    ganharXp(c.xp);
    novas.push(c);
  }
  return novas;
}
function renderConquistas() {
  save.conquistas ||= {};
  const feitas = CONQUISTAS.filter(c => save.conquistas[c.id]).length;
  $('conqResumo').textContent = `${feitas} de ${CONQUISTAS.length} desbloqueadas · cada uma paga grana e XP uma vez.`;
  $('conquistasLista').innerHTML = CONQUISTAS.map(c => `<div class="conq ${save.conquistas[c.id] ? 'ok' : ''}"><i>${c.icone}</i><div><b>${c.nome}</b><span>${c.desc}<br>${fmt(c.grana)} · ${c.xp} XP${save.conquistas[c.id] ? ' · ✔' : ''}</span></div></div>`).join('');
}
function renderMissoes() {
  renderConquistas();
  $('missoesLista').innerHTML = save.missoes.map(m => {
    const pronta = m.progresso >= m.qtd;
    return `<div class="missao ${pronta ? 'pronta' : ''}"><h4>${m.desc}</h4>
      <div class="xpBarra"><i style="width:${Math.min(100, m.progresso / m.qtd * 100)}%;background:linear-gradient(90deg,#2a8a3a,#7dff8e)"></i></div>
      <div style="font-size:12px">${Math.min(m.progresso, m.qtd)} / ${m.qtd}</div>
      <div class="rec">Recompensa: ${fmt(m.grana)} · ${m.xp} XP${m.arma ? ' · Arma Épica ou melhor' : ''}</div>
      <div style="display:flex;gap:6px">
        <button class="btn mini verde" data-resgatar="${m.id}" ${pronta ? '' : 'disabled'}>Resgatar</button>
        <button class="btn mini" data-trocar="${m.id}" title="Trocar por outro contrato">Trocar (${fmt(100)})</button></div></div>`;
  }).join('');
  $('missoesLista').querySelectorAll('[data-resgatar]').forEach(b => b.addEventListener('click', () => {
    const i = save.missoes.findIndex(m => m.id === b.dataset.resgatar);
    const m = save.missoes[i];
    save.grana += m.grana;
    const subiu = ganharXp(m.xp);
    let txt = `+${fmt(m.grana)} e ${m.xp} XP`;
    if (m.arma) {
      const a = novaArma(null, rolarTier(BOSS_PESOS));
      if (save.inv.length < MAX_INV) save.inv.push(a); else save.grana += TIERS[a.tier].venda;
      txt += ` · ${TIERS[a.tier].nome}: ${a.nome}`;
    }
    save.missoes[i] = gerarMissao(save);
    som.raro();
    aviso(txt + (subiu ? ` · SUBIU PARA O NÍVEL ${save.nivel}!` : ''), true);
    render();
  }));
  $('missoesLista').querySelectorAll('[data-trocar]').forEach(b => b.addEventListener('click', () => {
    if (save.grana < 100) return aviso('Grana insuficiente');
    save.grana -= 100;
    const i = save.missoes.findIndex(m => m.id === b.dataset.trocar);
    save.missoes[i] = gerarMissao(save);
    som.clique(); render();
  }));
}
function progressoMissoes(r) {
  for (const m of save.missoes) {
    if (m.tipo === 'matar') m.progresso += r.placar.porTipo[m.alvo] || 0;
    if (m.tipo === 'headshot') m.progresso += r.placar.headshots;
    if (m.tipo === 'facao') m.progresso += r.placar.facao;
    if (m.tipo === 'elite') m.progresso += r.placar.elite;
    if (m.tipo === 'chefe') m.progresso += r.placar.chefes.filter(c => c === m.alvo).length;
    if (m.tipo === 'extrair' && r.extraido && r.zonaId === m.alvo) m.progresso += 1;
    if (m.tipo === 'sobreviver' && r.modo === 'sobrevivencia') m.progresso = Math.max(m.progresso, r.onda);
  }
}

// ---------------- BESTIÁRIO ----------------
const fotoCache = new Map();
function fotoZumbi(tipo) {
  if (fotoCache.has(tipo)) return fotoCache.get(tipo);
  const m = criarZumbi(tipo);
  m.rotation.y = Math.PI + 0.5;
  thumbCena.add(m);
  m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m);
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  m.position.sub(c);
  thumbR.setSize(140, 180);
  const cam = new THREE.PerspectiveCamera(30, 140 / 180, 0.1, 50);
  const dist = Math.max(sz.y, sz.x / cam.aspect) * 0.5 / Math.tan(THREE.MathUtils.degToRad(15)) * 1.1;
  cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0);
  thumbR.setClearColor(0, 0);
  thumbR.render(thumbCena, cam);
  const url = thumbR.domElement.toDataURL();
  thumbR.setSize(240, 120);
  thumbCena.remove(m);
  m.traverse(o => { if (o.material) o.material.dispose(); });
  fotoCache.set(tipo, url);
  return url;
}
function renderBestiario() {
  const porTipo = save.stats.porTipo || {};
  const carta = ([tipo, d]) => {
    const n = porTipo[tipo] || 0;
    const visto = n > 0;
    return `<div class="bicho ${visto ? '' : 'oculto'}"><img src="${fotoZumbi(tipo)}">
      <div><h4>${visto ? d.nome : '???'}</h4>
      <p>${visto ? d.desc : 'Elimine um para descobrir.'}</p>
      ${visto ? `<p class="dica">💡 ${d.dica}</p>` : ''}
      <div class="num">Vida base ${d.hp}${d.armadura ? ` · Armadura ${d.armadura}` : ''}${d.escudo ? ` · Escudo ${d.escudo}` : ''} · Abatidos: <b>${n}</b></div></div></div>`;
  };
  const lista = Object.entries(ZUMBIS);
  $('bestZumbis').innerHTML = lista.filter(([, d]) => !d.boss).map(carta).join('');
  $('bestChefes').innerHTML = lista.filter(([, d]) => d.boss).map(carta).join('');
}

let raidToken = null;
$('btnIniciar').addEventListener('click', () => {
  iniciarAudio();
  let prim = armaPorUid(save, save.equip.primaria), sec = armaPorUid(save, save.equip.secundaria);
  if (zonaSel < 0) zonaSel = zonaRecomendada();
  let zona = ZONAS[zonaSel], modoRaid = modo, modsRaid = [...modsSel], loadout;
  raidDiaria = null;
  if (modo === 'diario') {
    const d = desafioDiario();
    raidDiaria = d; zona = ZONAS[d.zonaIdx]; modoRaid = 'raid'; modsRaid = d.mods;
    loadout = { armas: d.armas.map(a => novaArma(a.tipo, a.tier)), armadura: 60, granadas: 2, kits: 2, torretas: 1, molotovs: 1, minas: 1, iscas: 1, crios: 1, drones: 0, pericias: save.pericias };
  } else {
    if (!prim && !sec) return aviso('Equipe pelo menos uma arma!');
    const col = COLETES.find(c => c.id === save.colete);
    loadout = { armas: [prim, sec], armadura: col.armadura, granadas: save.granadas, kits: save.kits, torretas: save.torretas || 0, pericias: save.pericias };
    for (const g of GADGETS) loadout[g] = save[g] || 0;
    // consumíveis vão para a raid
    save.granadas = 0; save.kits = 0; save.torretas = 0;
    for (const g of GADGETS) save[g] = 0;
  }
  save.stats.raids++;
  gravar();
  raidToken = null;
  comecarRaid({ zona: zona.id, modo: raidDiaria ? 'diario' : modoRaid }).then(t => { raidToken = t; });
  $('lobby').style.display = 'none';
  $('raid').classList.add('on');
  if (mobile && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  }
  raidAtual = iniciarRaid({ canvas: $('jogo'), zona, loadout, opcoes: save.opcoes, mobile, onFim: fimRaid, modo: modoRaid, mods: modsRaid });
});

function fimRaid(r) {
  raidAtual = null;
  const diaria = raidDiaria; raidDiaria = null;
  const antes = { nivel: save.nivel, xp: save.xp, grana: save.grana, inv: save.inv.length };
  let txtDiario = '';
  if (!diaria) {
    save.granadas = Math.min(CONSUMIVEIS.granadas.max, r.granadas);
    save.kits = Math.min(CONSUMIVEIS.kits.max, r.kits);
    save.torretas = Math.min(CONSUMIVEIS.torretas.max, r.torretas);
    for (const g of GADGETS) save[g] = Math.min(CONSUMIVEIS[g].max, r[g] || 0);
  } else {
    const pts = pontosDiario(r);
    const ant = save.diario && save.diario.data === diaria.data ? save.diario : { data: diaria.data, melhor: 0, premio: false };
    const recorde = pts > ant.melhor;
    let premio = '';
    if (r.extraido && !ant.premio) { ant.premio = true; save.grana += 1500; const lista = MODS.filter(m => m.tier >= 2); const m = lista[Math.floor(Math.random() * lista.length)]; save.mods[m.id] = (save.mods[m.id] || 0) + 1; premio = ` · Prêmio do dia: <b style="color:#7dff8e">+$1.500 e ${m.nome}</b>`; }
    ant.melhor = Math.max(ant.melhor, pts);
    save.diario = ant;
    txtDiario = `<b style="color:#ffd86a">Desafio diário: ${pts} pontos${recorde ? ' — NOVO RECORDE DO DIA!' : ` (recorde: ${ant.melhor})`}</b>${premio}<br>`;
  }
  save.grana += r.ganho;
  if (r.objetivo && r.objetivo.completo && r.extraido) save.stats.cofres = (save.stats.cofres || 0) + 1;
  save.stats.gadgetKills = (save.stats.gadgetKills || 0) + (r.placar.gadgetKills || 0);
  save.stats.abates += r.abates;
  save.stats.headshots = (save.stats.headshots || 0) + r.placar.headshots;
  save.stats.porTipo = save.stats.porTipo || {};
  for (const [t, n] of Object.entries(r.placar.porTipo)) save.stats.porTipo[t] = (save.stats.porTipo[t] || 0) + n;
  save.stats.melhorOnda = Math.max(save.stats.melhorOnda, r.onda);
  if (r.modo === 'sobrevivencia') save.stats.melhorSobrevivencia = Math.max(save.stats.melhorSobrevivencia || 0, r.onda);
  if (r.extraido) save.stats.extracoes++; else save.stats.mortes++;
  let zonaNova = null;
  if (r.extraido && r.modo === 'raid' && !diaria && !save.zonasExtraidas.includes(r.zonaId)) {
    save.zonasExtraidas.push(r.zonaId);
    zonaNova = ZONAS.find(z => z.requer === r.zonaId);
  }
  const xpGanho = r.extraido ? r.xp : Math.round(r.xp * 0.5);
  const subiu = ganharXp(xpGanho);
  progressoMissoes(r);
  const prontas = save.missoes.filter(m => m.progresso >= m.qtd).length;
  // maestria das armas usadas e acessórios encontrados
  const subidas = [];
  for (const k of r.kills || []) {
    const w = armaPorUid(save, k.uid);
    if (!w || !k.kills) continue;
    const nAntes = maestria(w).nivel;
    w.kills = (w.kills || 0) + k.kills;
    const depois = maestria(w).nivel;
    if (depois > nAntes) subidas.push({ nome: w.nome, nivel: depois, slot: SLOTS_MOD.find(s => s.nivel > nAntes && s.nivel <= depois) });
  }
  for (const id of r.acessorios || []) save.mods[id] = (save.mods[id] || 0) + 1;
  let vendidas = 0;
  for (const a of r.armas) {
    if (save.inv.length < MAX_INV) save.inv.push(a);
    else { save.grana += TIERS[a.tier].venda; vendidas++; }
  }
  const conqNovas = checarConquistas(r);
  gravar();
  $('raid').classList.remove('on');
  $('lobby').style.display = '';
  const info = `${r.placar.chefes.length ? `Chefes derrotados: <b style="color:#ff7090">${r.placar.chefes.map(c => ZUMBIS[c].nome).join(', ')}</b><br>` : ''}
    ${zonaNova ? `<b style="color:#40ff80">🔓 NOVA ZONA LIBERADA: ${zonaNova.nome}!</b><br>` : ''}
    ${subiu ? `<b style="color:#ffd020">⬆ SUBIU PARA O NÍVEL ${save.nivel}! (+${subiu} ponto${subiu > 1 ? 's' : ''} de perícia)</b><br>` : ''}
    ${prontas ? `<b style="color:#7dff8e">✔ ${prontas} missão(ões) pronta(s) para resgatar!</b><br>` : ''}
    ${conqNovas.map(c => `<b style="color:#ffd86a">🏆 Conquista: ${c.nome} (+${fmt(c.grana)}, +${c.xp} XP)</b><br>`).join('')}${txtDiario}
    ${(r.raros || []).length ? `Eventos raros: <b>${r.raros.length}</b><br>` : ''}
    ${(r.cartas || []).length ? `Melhorias usadas: <b>${r.cartas.map(id => CARTAS.find(c => c.id === id).nome).join(', ')}</b><br>` : ''}
    ${r.objetivo && r.objetivo.total ? `Objetivo (${r.objetivo.nome}): <b style="color:${r.objetivo.completo ? '#7dff8e' : '#ffd86a'}">${r.objetivo.feitos}/${r.objetivo.total}${r.objetivo.completo ? ' · cofre liberado!' : ''}</b><br>` : ''}
    ${subidas.map(x => `<b style="color:#ffd86a">⬆ ${x.nome} subiu para Maestria ${x.nivel}${x.slot ? ` — slot de ${x.slot.nome} liberado!` : ''}</b><br>`).join('')}
    ${(r.acessorios || []).length ? `Acessórios: <b>${r.acessorios.map(id => MOD_POR_ID[id].nome).join(', ')}</b><br>` : (r.modsPerdidos || []).length ? `<span style="color:#ff8080">${r.modsPerdidos.length} acessório(s) perdido(s).</span><br>` : ''}
    ${vendidas ? `${vendidas} arma(s) vendida(s): arsenal cheio.<br>` : ''}
    ${!r.extraido && r.perdidas.length ? `<span style="color:#ff8080">${r.perdidas.length} arma(s) da mochila foram perdidas.</span>` : ''}`;
  mostrarFim({
    r, antes, xpGanho, info,
    resumo: `Onda <b>${r.modo === 'sobrevivencia' ? r.onda : Math.min(r.onda, r.ondas) + '/' + r.ondas}</b> · <b>${r.abates}</b> abates · <b>${r.placar.headshots}</b> headshots${r.bonus ? ` · bônus de extração ${fmt(r.bonus)}` : r.extraido ? '' : ' · morto: só 30% da grana salva'}`,
  });
  // servidor: confere a raid, atualiza o ranking e sorteia relíquias dos chefes
  const resumoServidor = {
    extraido: !!r.extraido, modo: diaria ? 'diario' : r.modo, zona: r.zonaId, onda: r.onda, abates: r.abates, headshots: r.placar.headshots,
    chefes: r.placar.chefes, tempo: r.tempo || 0, perfil: resumoPerfil(save),
  };
  const enviar = tentativas => {
    if (!online.logado) return;
    if (!raidToken && tentativas > 0) return setTimeout(() => enviar(tentativas - 1), 800);
    terminarRaid(raidToken, resumoServidor).then(res => {
      raidToken = null;
      if (!res) return;
      rankCache = {};
      if (Array.isArray(res.reliquias) && res.reliquias.length) mostrarReliquias(res.reliquias);
      if (res.poder != null) fimPoder(res);
      gravar();
    });
  };
  enviar(6);
  salvarAgora();   // progresso da raid vai para a conta na hora
}

// ---------------- tela de fim de raid ----------------
let palcoFim = null, fimAnim = null;
function mostrarFim({ r, antes, xpGanho, info, resumo }) {
  const el = $('resultado');
  el.className = 'on' + (r.extraido ? ' vivo' : ' morto');
  $('resTitulo').textContent = r.extraido ? 'EXTRAÍDO!' : 'VOCÊ MORREU';
  $('resResumo').innerHTML = resumo;
  $('resInfo').innerHTML = info;
  $('resOk').textContent = 'Pular ▸';
  const ganhas = r.extraido ? r.armas : r.perdidas;
  $('resArmas').innerHTML = ganhas.map(a => cartaArma(a)).join('') || `<p class="sub">${r.extraido ? 'Nenhuma arma encontrada desta vez.' : 'Nada para perder.'}</p>`;
  $('resArmas').querySelectorAll('.carta').forEach(c => { c.classList.add('fimCarta'); if (!r.extraido) c.classList.add('perdida'); });
  $('fimInvTxt').textContent = `${antes.inv} / ${MAX_INV}`;
  // palco 3D
  if (!palcoFim) palcoFim = criarPalco($('fimCena'), { fundo: 0x120c0c });
  palcoFim.girar = false;
  palcoFim.setVisual(visualAtual(), armaDoBoneco());
  palcoFim.piv.rotation.set(0, -0.35, 0);
  const b = palcoFim.boneco;
  b.rotation.x = r.extraido ? 0 : -Math.PI / 2 + 0.15; b.position.y = r.extraido ? 0 : 0.18; b.position.z = r.extraido ? 0 : 0.6;
  // armas achadas no chão em volta do personagem
  palcoFim.extra.clear();
  const modelos = [];
  ganhas.slice(0, 8).forEach((a, i) => {
    const m = criarArma(a); m.scale.setScalar(1.6);
    const ang = -0.9 + i * (1.8 / Math.max(1, Math.min(8, ganhas.length) - 1 || 1));
    const g = new THREE.Group(); g.add(m); m.rotation.set(0, Math.PI / 2, Math.PI / 2);
    g.position.set(Math.sin(ang) * 1.05, 0.08, Math.cos(ang) * 1.05 - 0.2);
    const luz = new THREE.PointLight(TIERS[a.tier].cor, 2 + a.tier, 1.6, 1.5); luz.position.y = 0.4; g.add(luz);
    palcoFim.extra.add(g); modelos.push(g);
  });
  // números
  const prox = n => xpProximo(n);
  const xpIni = antes.xp / prox(antes.nivel);
  let nivelMostrado = antes.nivel;
  $('fimNivel').textContent = antes.nivel;
  $('fimXp').style.width = (xpIni * 100) + '%';
  $('fimXpTxt').textContent = `+${xpGanho} XP`;
  $('fimSaldo').textContent = fmt(antes.grana);
  $('fimGanho').innerHTML = r.ganho ? `<span class="mais">+${fmt(r.ganho)}</span>` : '';
  const T_XP = 1.5, D_XP = 1.6, T_SALDO = 2.3, D_SALDO = 1.4, T_ARMAS = 3.1, PASSO = 0.38;
  const fimTotal = T_ARMAS + ganhas.length * PASSO + 0.4;
  // progresso total em "níveis": do ponto de partida até o fim
  const alvoNiveis = (save.nivel - antes.nivel) + save.xp / prox(save.nivel);
  const cartas = [...$('resArmas').querySelectorAll('.fimCarta')];
  const t0 = performance.now();
  let pulou = false;
  cancelAnimationFrame(fimAnim);
  const passo = agora => {
    const t = pulou ? 99 : (agora - t0) / 1000;
    // câmera: começa no rosto e sobe abrindo o plano
    const k = Math.min(1, t / 3.2), e = 1 - Math.pow(1 - k, 3);
    palcoFim.quadro(t, cam => {
      const cx = 0.15 + e * 2.1, cy = 1.55 + e * 2.3, cz = 1.35 + e * 3.9;
      cam.position.set(cx, cy, cz); cam.lookAt(0.35 * e, 1.45 - e * 0.55, 0);
    });
    if (t > 0.9) el.classList.add('painelOn');
    // XP enchendo (passando de nível se precisar)
    const kx = Math.min(1, Math.max(0, (t - T_XP) / D_XP)), ex = kx * (2 - kx);
    const pos = xpIni + (alvoNiveis - xpIni) * ex;
    const nv = antes.nivel + Math.floor(pos);
    if (nv !== nivelMostrado) { nivelMostrado = nv; $('fimNivel').textContent = nv; $('fimNivel').classList.remove('pop'); void $('fimNivel').offsetWidth; $('fimNivel').classList.add('pop'); if (!pulou) som.raro(); }
    $('fimXp').style.width = (Math.min(0.999, pos - Math.floor(pos)) * 100) + '%';
    // saldo somando
    const ks = Math.min(1, Math.max(0, (t - T_SALDO) / D_SALDO));
    $('fimSaldo').textContent = fmt(antes.grana + r.ganho * ks * (2 - ks));
    if (ks > 0 && ks < 1 && Math.random() < 0.3 && !pulou) som.tick();
    // armas indo para o inventário
    cartas.forEach((c, i) => {
      const ti = T_ARMAS + i * PASSO;
      if (t >= ti && !c.classList.contains('dentro')) {
        c.classList.add('dentro');
        if (modelos[i]) modelos[i].visible = false;
        if (r.extraido) { $('fimInvTxt').textContent = `${Math.min(MAX_INV, antes.inv + i + 1)} / ${MAX_INV}`; if (!pulou) (ganhas[i].tier >= 3 ? som.raro : som.pegar)(); }
      }
    });
    modelos.forEach((m, i) => { if (m.visible) { m.position.y = 0.08 + Math.max(0, Math.sin(t * 2 + i)) * 0.06; m.rotation.y = t * 0.6 + i; } });
    if (t >= fimTotal) { $('resOk').textContent = 'Voltar à base'; el.classList.add('pronto'); }
    if (el.classList.contains('on')) fimAnim = requestAnimationFrame(passo);
  };
  fimAnim = requestAnimationFrame(passo);
  $('resOk').onclick = () => {
    if (!el.classList.contains('pronto')) { pulou = true; return; }
    cancelAnimationFrame(fimAnim);
    el.className = '';
    tocarMusica('lobby');
    trocarAba('raid');
  };
  if (r.extraido && r.armas.some(a => a.tier >= 3)) setTimeout(() => som.raro(), 3200);
}
function mostrarReliquias(lista) {
  const nomes = lista.map(id => COS_POR_ID[id]).filter(Boolean);
  if (!nomes.length) return;
  som.raro(); setTimeout(() => som.raro(), 400);
  $('resInfo').insertAdjacentHTML('afterbegin', nomes.map(c => `<div class="reliquiaAviso">✦ RELÍQUIA! <b>${c.nome}</b> caiu do chefe e já está na aba Visual ✦</div>`).join(''));
  aviso(`RELÍQUIA: ${nomes.map(c => c.nome).join(', ')}!`, true);
}
function fimPoder(res) {
  $('resInfo').insertAdjacentHTML('beforeend', `<div class="fimPoder">⚡ Poder no ranking: <b>${Number(res.poder).toLocaleString('pt-BR')}</b>${res.pos ? ` · <b>${res.pos}º</b> lugar` : ''}</div>`);
}

// pausa
$('btnContinuar').addEventListener('click', () => raidAtual && raidAtual.continuar());
$('btnAbandonar').addEventListener('click', () => { if (raidAtual && confirm('Abandonar a raid? Você perde o loot encontrado.')) raidAtual.abandonar(); });
$('btnSom').addEventListener('click', () => {
  save.opcoes.som = !save.opcoes.som; setSom(save.opcoes.som); gravar();
  $('btnSom').textContent = 'Som: ' + (save.opcoes.som ? 'ligado' : 'desligado');
});
$('btnSom').textContent = 'Som: ' + (save.opcoes.som ? 'ligado' : 'desligado');
// opções de controle (aparecem na aba Raid e na pausa)
function renderOpcoes() {
  const o = save.opcoes;
  const assist = o.assist ?? mobile, auto = o.autoTiro ?? mobile;
  document.querySelectorAll('[data-opcoes]').forEach(el => {
    el.innerHTML = `
      <label>Sensibilidade da câmera <input type="range" min="0.3" max="2.5" step="0.1" value="${o.sens}" data-op="sens"></label>
      <label><span>Mira assistida<br><small>a mira gruda nos zumbis</small></span><input type="checkbox" data-op="assist" ${assist ? 'checked' : ''}></label>
      <label><span>Tiro automático<br><small>atira sozinho com a mira no zumbi</small></span><input type="checkbox" data-op="autoTiro" ${auto ? 'checked' : ''}></label>
      <label><span>Qualidade gráfica<br><small>vale a partir da próxima raid</small></span><select data-op="qualidade">
        ${[['baixo', 'Baixa (celular fraco)'], ['medio', 'Média'], ['alto', 'Alta (sombras)']].map(([v, n]) => `<option value="${v}" ${(o.qualidade || (mobile ? 'medio' : 'alto')) === v ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>`;
    el.querySelectorAll('[data-op]').forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.op;
      o[k] = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : +inp.value;
      gravar();
      if (inp.type === 'checkbox') renderOpcoes();
    }));
    el.querySelectorAll('input[type=range]').forEach(inp => inp.addEventListener('change', renderOpcoes));
  });
}
renderOpcoes();
$('btnReset').addEventListener('click', () => {
  if (confirm(`Apagar todo o progresso (armas, grana, estatísticas)?${online.logado ? ' Isso apaga também o progresso salvo na sua conta.' : ''}`)) { save = resetar(); armaFoco = null; recomecarNuvem(); gravar(); render(); }
});

let avisoT = 0;
function aviso(msg, bom) {
  if (!bom) som.seco();
  let el = $('aviso');
  if (!el) {
    el = document.createElement('div'); el.id = 'aviso';
    Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '30px', transform: 'translateX(-50%)', background: '#400', border: '1px solid #f44', padding: '10px 18px', borderRadius: '4px', zIndex: 300, fontWeight: 700, transition: 'opacity .3s' });
    document.body.appendChild(el);
  }
  el.textContent = msg; el.style.opacity = 1;
  el.style.background = bom ? '#0a3a14' : '#400'; el.style.borderColor = bom ? '#4f8' : '#f44';
  clearTimeout(avisoT); avisoT = setTimeout(() => el.style.opacity = 0, 1800);
}

document.addEventListener('pointerdown', () => iniciarAudio(), { once: true });
// fundo animado da base: silhueta da cidade com janelas e brasas subindo
(function fundoBase() {
  let x = 0, svg = '';
  while (x < 1600) {
    const w = 40 + Math.random() * 90, h = 80 + Math.random() * 260;
    svg += `<rect x="${x}" y="${400 - h}" width="${w}" height="${h}" fill="#07070a"/>`;
    for (let wy = 400 - h + 12; wy < 390; wy += 18) for (let wx = x + 8; wx < x + w - 10; wx += 14) {
      const r = Math.random();
      if (r < 0.06) svg += `<rect x="${wx}" y="${wy}" width="6" height="8" fill="${r < 0.015 ? '#ff5030' : '#f0b050'}" opacity="${0.5 + Math.random() * 0.5}"/>`;
    }
    if (Math.random() < 0.25) svg += `<rect x="${x + w / 2}" y="${400 - h - 30}" width="2" height="30" fill="#07070a"/>`;
    x += w + Math.random() * 6;
  }
  $('skyline').innerHTML = `<svg viewBox="0 0 1600 400" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">${svg}</svg>`;
  const br = $('brasas');
  for (let i = 0; i < 28; i++) {
    const e = document.createElement('i');
    e.style.left = Math.random() * 100 + '%';
    e.style.animationDelay = -Math.random() * 12 + 's';
    e.style.animationDuration = 8 + Math.random() * 8 + 's';
    e.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
    br.appendChild(e);
  }
})();
// conta do Conselho: ranking, Cérebros e cosméticos
$('carteiraCerebros').addEventListener('click', () => {
  som.clique();
  if (!online.disponivel) return;
  if (online.logado) recarregar(); else location.href = online.entrarUrl;
});
function recarregar() {
  abrirRecarga({ aoCreditar: () => { atualizarTopo(); if (!raidAtual) render(); } });
}
avisoMudanca(() => save);   // jogo antigo (GitHub Pages): botão para levar o progresso ao site
// progresso trazido do jogo antigo pelo link: entra antes de falar com a conta
async function trazerProgresso() {
  const trazido = await receberProgresso();
  if (!trazido) return;
  const t = normalizarSave(trazido);
  if (!novato(save) && !(await escolherTrazido(vitrineLocal(t), vitrineLocal(save)))) return;
  save = t; armaFoco = null; salvar(save); marcarMudado(); setSom(save.opcoes.som);
  render(); trouxe = true;
  aviso('Progresso trazido! ✔', true);
}
let trouxe = false;
trazerProgresso().then(conectar).then(async () => {
  atualizarTopo(); render();
  if (trouxe && online.disponivel && !online.logado) setTimeout(() => aviso('Entre na sua conta para guardar o progresso na nuvem', true), 2200);
  if (!online.logado) return;
  // progresso na conta: baixa, compara com o deste aparelho e pergunta se for preciso
  const r = await sincronizar({ save, perguntar: perguntarProgresso, pegar: () => save, aoMudar: atualizarTopo });
  if (r && r.novo) { save = resetar(); armaFoco = null; gravar(); }
  else if (r && r !== save) { save = normalizarSave(r); armaFoco = null; salvar(save); setSom(save.opcoes.som); }
  atualizarTopo(); render();
  enviarPerfil(resumoPerfil(save));   // entra no ranking assim que abre o jogo
});
quandoTrocarSave(s => { save = normalizarSave(s); armaFoco = null; salvar(save); atualizarTopo(); if (!raidAtual) render(); });
// fechou a aba ou trocou de app no celular: manda o que faltar
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') salvarAgora(true); });
$('carregando').classList.add('saindo');
setTimeout(() => $('carregando').remove(), 600);
render();

// modo offline (PWA): registra o service worker depois que o jogo abre
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.search.includes('debug')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
