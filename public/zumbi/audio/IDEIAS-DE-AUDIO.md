# Ideias de áudio — Apocalipse Z

Lista do que vale a pena conseguir. **Tudo é opcional**: se o arquivo não existir, o jogo usa o som
sintetizado de sempre. Formatos: `.mp3` ou `.ogg`, mono para efeitos e estéreo para música,
volume normalizado (cerca de -14 LUFS), sem silêncio no começo.

Fontes boas e gratuitas (confira a licença de cada arquivo): freesound.org (CC0 / CC-BY), Sonniss GDC Game Audio
Bundle (livre para jogos), pixabay.com/sound-effects, OpenGameArt. Para vozes, o gerador do Fish Audio já
existe (`tools/gerar-audio-fish.mjs`, veja `LEIA-ME.md`).

## Como colocar no jogo

1. Coloque os arquivos em `zumbi/audio/efeitos/` e `zumbi/audio/musica/`.
2. Liste-os no `zumbi/audio/manifest.json` (pode ter várias variações por efeito, o jogo sorteia):

```json
{
  "categorias": {},
  "falas": {},
  "efeitos": {
    "tiro_fuzil": ["efeitos/fuzil1.mp3", "efeitos/fuzil2.mp3", "efeitos/fuzil3.mp3"],
    "explosao": ["efeitos/explosao1.mp3", "efeitos/explosao2.mp3"]
  },
  "musica": {
    "lobby": "musica/lobby.mp3",
    "raid": "musica/raid.mp3",
    "chefe": "musica/chefe.mp3",
    "vitoria": "musica/vitoria.mp3",
    "derrota": "musica/derrota.mp3"
  }
}
```

Ou só me mande os arquivos com o nome da chave (ex.: `tiro_fuzil_1.mp3`) que eu monto o manifest.

## 1. Armas (chave em `efeitos`) — prioridade ALTA

| Chave | O que procurar | Variações |
|---|---|---|
| `tiro_pistola` | tiro seco de 9mm, curto | 3 |
| `tiro_submetralhadora` | disparo rápido e "estalado" | 3 |
| `tiro_fuzil` | tiro de AK/M4 com cauda de eco em rua | 3 |
| `tiro_escopeta` | estrondo grave de 12 + "pump" | 2 |
| `tiro_sniper` | estalo forte com eco longo | 2 |
| `tiro_metralhadora` | rajada grave | 3 |
| `tiro_lancachamas` | sopro/chiado de chama (bem curto, toca em loop) | 2 |
| `tiro_lancagranadas` | "thump" oco | 2 |
| `tiro_besta` | "twang" de corda + flecha | 2 |
| `recarga` | carregador saindo/entrando + ferrolho | 2 |
| `seco` | "click" de arma vazia | 1 |
| `troca` | arma sendo sacada (pano + metal) | 2 |
| `faca` / `facaHit` | facão cortando o ar / acertando carne | 2 / 3 |

## 2. Impacto e feedback

| Chave | O que procurar |
|---|---|
| `hit` | "tic" de acerto (hitmarker), agudo e curto |
| `abate` | som satisfatório de abate (thunk + leve sino) |
| `explosao` / `explosaoDist` | explosão perto / explosão distante abafada |
| `vidro` | vidro quebrando |
| `quebra` | madeira/caixa quebrando |
| `gelo` | **novo** — congelar (cristal estalando, granada criogênica) |
| `pegar` | pegar item/dinheiro (moedas) |
| `raro` | drop raro (sino mágico + brilho) — toca quando vem Épico ou melhor |
| `cura` | kit médico (velcro + injeção) |
| `dano` | jogador levando dano (soco abafado) |
| `pulo` / `passo` | pulo e passos em asfalto (4 variações de passo) |
| `esquiva` | rolamento/esquiva (tecido rápido) |

## 3. Zumbis e chefes

As vozes dos zumbis vêm das `categorias` (Fish Audio), mas também dá para usar gravações:

| Categoria / chave | Ideia |
|---|---|
| `zumbi_gemido`, `zumbi_ataque`, `zumbi_morte` | gemidos, rosnados e mortes (6 / 3 / 3 variações) |
| `corredor_grito`, `gritador` | grito agudo de corredor / grito ensurdecedor |
| `urubu` | **novo** — grasnado de urubu distorcido (Urubu Infectado) + `investida` para o rasante (asas batendo) |
| `chefe_acougueiro` | risada grossa + `facaHit` metálico para o **cutelo arremessado** |
| `chefe_abominacao`, `chefe_colosso`, `chefe_rainha` | rugidos de cada chefe |
| `pisao` | pisada pesada do Colosso / do Bruto |
| `cuspe` | cusparada ácida |
| `esguicho` | inchado explodindo |

## 4. Gadgets (novos)

| Chave | Ideia |
|---|---|
| `torreta` | torreta sendo montada + tiro leve |
| `apito` | isca sonora (apito eletrônico chamando os zumbis) |
| `bip` | mina armada / drone ligando |
| `jato` | **drone de combate** voando (zumbido de hélice) |
| `escudo` / `armadura` | escudo ativando / armadura quebrando |

## 5. Eventos raros (novos)

| Evento | Som | Fala (já existe o texto em `FALAS`) |
|---|---|---|
| Chuva de Dinheiro | moedas caindo + "cha-ching" (`evento`) | `raro_chuvaGrana` |
| Apoio Aéreo | rotor de helicóptero passando + metralhadora (`aviao`) | `raro_helicoptero` |
| Adrenalina | batimento acelerado + respiração | `raro_adrenalina` |
| Mercador Fantasma | sininho de loja + risada distante | `raro_mercador` |
| Eclipse | grave longo, "drone" sombrio | `raro_eclipse` |
| Mutação | ossos estalando, carne se esticando | `raro_mutacao` |
| Revoada | bando de asas + grasnados | `raro_revoada` |
| Terremoto | estrondo grave + chão rachando | `raro_terremoto` |

## 6. Ambiente e mundo

`sirene`, `latido` (cães ao longe), `trem`, `radioEstatica`, `vapor`, `gota` (laboratório), `rangido` (madeira),
`sussurro` (ninho), `alarme`, `porta`, `bau`, `ligar` (gerador ligando), `clique` (botões do menu), `tick`
(contagem). Um loop de vento/chuva por zona também ajuda muito.

## 7. Música (`musica`) — prioridade ALTA

| Chave | Clima | Duração |
|---|---|---|
| `lobby` | base/acampamento: tensa mas calma, synth + violão | loop de 1–2 min |
| `raid` | percussão baixa, crescendo, sem melodia chamativa | loop de 2–3 min |
| `chefe` | tambores pesados, guitarra distorcida | loop de 1–2 min |
| `vitoria` | fanfarra curta de extração (toca na câmera do fim) | 6–10 s |
| `derrota` | acorde triste que some | 4–6 s |

## 8. Falas de rádio e personagem (Fish Audio ou dublagem)

Já com texto pronto em `js/audio.js` (`FALAS`): início de cada zona, ondas, extração, eventos, chefes, sem munição,
granada, e as novas `cutelo` ("Cutelo! Abaixa!") e `reliquia` ("Isso é... uma relíquia?!").
Ideias para gravar depois: narrador do **ranking** ("Novo recorde de poder!"), **subida de nível** ("Nível acima!"),
**compra na loja** ("Ótima escolha, sobrevivente"), e um bordão engraçado para cada relíquia (pato, melancia, coroa).
