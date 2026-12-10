# UkeZaraa Hub → site: o que o Hub precisa mandar

O site não busca nada sozinho no Instagram. **O Hub manda** os vídeos publicados (com as métricas e os votos A/B
dos comentários) e o site responde com **a votação do site e o peso dela** em cada episódio.

## 1. Combinar o segredo

1. Gere um segredo: `openssl rand -hex 32`
2. Vercel (site) → Environment Variables → `HUB_SYNC_SECRET` = esse valor → Redeploy.
3. No Hub, guarde o mesmo valor (variável `SITE_SYNC_SECRET`, por exemplo) e o endereço `https://SEU-DOMINIO/api/webhooks/hub`.

Toda chamada leva o cabeçalho `Authorization: Bearer <segredo>`. Sem ele: `401`.

## 2. Quando o Hub chama

| Momento | O que mandar |
|---|---|
| Logo depois de publicar no Instagram (destino com `ok`) | o vídeo, com `link` e, se a legenda pede A ou B, a `enquete` |
| A cada 1 a 3 horas nos primeiros 3 dias | o mesmo vídeo de novo, com `metricas` e os `votos` da enquete atualizados |
| Uma vez por dia depois disso | só as `metricas` (os votos do Instagram param de contar quando a votação fecha) |

Pode mandar vários vídeos de uma vez (até 200). Mandar o mesmo vídeo de novo **atualiza**, não duplica: a chave é `id` + `rede`.
Só mande vídeos que foram publicados de verdade (destinos com erro ou pendentes ficam de fora).

## 3. `POST /api/webhooks/hub`

```json
{
  "videos": [
    {
      "id": "4238903a-0b11-4eea-a05f-f1212b82d829",
      "rede": "instagram",
      "link": "https://www.instagram.com/reel/Dguzlz7uYxZ/",
      "titulo": "O Irmão de Armadura · Parte 31 | Renasci como Aranha",
      "legenda": "\"SAI DAÍ!\" 😱 As presas da sua mãe desceram...",
      "capa": "https://URL-PUBLICA-DA-CAPA.jpg",
      "publicado_em": "2026-12-09T14:30:00Z",
      "historia": "renasci-como-aranha",
      "parte": 31,
      "metricas": {
        "visualizacoes": 12000,
        "curtidas": 900,
        "comentarios": 340,
        "compartilhamentos": 55,
        "salvos": 80,
        "alcance": 9800,
        "atualizado_em": "2026-12-09T18:00:00Z"
      },
      "enquete": {
        "pergunta": "Voltar pro irmão ou correr pro castelo?",
        "opcoes": [
          { "chave": "A", "texto": "Voltar pro irmão", "votos": 120 },
          { "chave": "B", "texto": "Correr pro castelo", "votos": 80 }
        ]
      }
    }
  ]
}
```

| Campo | Obrigatório | Observação |
|---|---|---|
| `id` | sim | id do post na agenda do Hub (o mesmo nas várias redes) |
| `rede` | sim | `instagram`, `tiktok` ou `youtube` |
| `link` | sim | link público do post (https) |
| `publicado_em` | sim | data ISO com fuso |
| `titulo`, `legenda` | não | se faltar `parte`, o site procura "Parte 31" no título ou na legenda |
| `capa` | não | imagem **que não expira** (a do Storage do Hub). Links do CDN do Instagram vencem em poucos dias |
| `historia` | não | id da história no site (ex.: `renasci-como-aranha`). Se não vier, você liga no painel `/admin/hub` |
| `parte` | não | número do capítulo. Liga o episódio ao capítulo do leitor |
| `metricas` | não | qualquer subconjunto. Campo ausente = não muda; `null` = apaga |
| `enquete` | não | só no Instagram, sempre 2 opções (`A` e `B`). `votos` = quantos comentários escolheram cada letra |

### Como contar os votos A/B dos comentários
Um voto por perfil (o último comentário dele vale). Conta como A o comentário que é só "A", começa com "A " / "A)" / "A," ou
traz o texto da opção A; mesmo para B. Ignore comentários do próprio perfil. É a mesma conta que o `hub_ver_votacao` já faz.

### O que o site faz com isso
- Guarda o vídeo e mostra em `/episodios` e na página do episódio (com o Reels incorporado e os números).
- Se tiver `enquete` e ainda não houver votação para o vídeo, **cria a votação no site**:
  - é o vídeo do Instagram mais novo com enquete e saiu há menos de 72 h → a votação **abre** (e a anterior fecha com vencedor);
  - vídeo antigo → entra no histórico já **encerrada**, com o resultado dos votos que vieram.
- Enquanto a votação está aberta, cada envio atualiza os votos do Instagram. Depois de fechada, não muda mais.

### Resposta
```json
{
  "ok": true,
  "recebidos": 1,
  "novos": 1,
  "votacoes_criadas": 1,
  "erros": [],
  "videos": [
    {
      "id": "4238903a-0b11-4eea-a05f-f1212b82d829",
      "rede": "instagram",
      "site_id": "…",
      "pagina": "https://SEU-DOMINIO/episodios/…",
      "votacao": {
        "votacao_id": "…",
        "status": "aberta",
        "pergunta": "Voltar pro irmão ou correr pro castelo?",
        "peso_site": 50,
        "peso_site_efetivo": 50,
        "membros": 37,
        "lider": "A",
        "vencedor": null,
        "opcoes": [
          { "chave": "A", "texto": "Voltar pro irmão", "votos_site": 25, "pontos_site": 41, "votos_instagram": 120, "pct_site": 72, "pct_instagram": 60, "pct_final": 66 },
          { "chave": "B", "texto": "Correr pro castelo", "votos_site": 12, "pontos_site": 16, "votos_instagram": 80, "pct_site": 28, "pct_instagram": 40, "pct_final": 34 }
        ]
      }
    }
  ]
}
```

- `pct_final` é o que decide a história. Use `lider` (votação aberta) ou `vencedor` (encerrada) para escrever o próximo
  episódio ("A maioria escolheu…").
- `pagina` é o link para colocar na legenda ou no comentário fixado ("vote também no site: …").
- Vídeo com problema não derruba o lote: ele aparece em `erros` com o motivo, e o resto é salvo.

## 4. `GET /api/webhooks/hub?limite=20`

Mesmo cabeçalho. Devolve as decisões das últimas votações ligadas a vídeos (`decisoes: [{ id, rede, link, votacao }]`),
para o Hub mostrar a votação do site sem mandar nada.

## 5. A regra do peso

```
final = peso_site × (% no site) + (100 − peso_site) × (% no Instagram)
```

- O peso começa em **50%** e é ajustável por votação no painel (`/admin/hub` ou `/admin/votacoes`).
- No site, cada voto já vem com peso (apoiador e nível alto pesam mais). No Instagram, um comentário = um voto.
- Se um lado ainda não tem nenhum voto, o outro decide sozinho (`peso_site_efetivo` mostra isso: 100 ou 0).

## 6. Testar com curl

```bash
curl -sS -X POST "https://SEU-DOMINIO/api/webhooks/hub" \
  -H "Authorization: Bearer $HUB_SYNC_SECRET" -H "Content-Type: application/json" \
  -d '{"videos":[{"id":"teste-1","rede":"instagram","link":"https://www.instagram.com/reel/Dguzlz7uYxZ/","publicado_em":"2026-12-09T14:30:00Z","titulo":"Parte 31","enquete":{"pergunta":"A ou B?","opcoes":[{"chave":"A","texto":"Irmão","votos":3},{"chave":"B","texto":"Castelo","votos":1}]}}]}'
```

Depois apague o teste em `/admin/hub` (marque "Esconder do site") ou pelo SQL Editor.
