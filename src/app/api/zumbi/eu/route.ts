import { COMPRAR_URL, ENTRAR_URL, estadoDaConta, jogadorLogado, json } from "@/lib/zumbi";
import { clientIp, rateLimit } from "@/lib/security";

/** O jogo pergunta quem está logado, o saldo de Cérebros e os cosméticos do servidor. */
export async function GET() {
  if (!(await rateLimit(`zumbi:eu:${await clientIp()}`, 60, 60))) return json({ erro: "devagar" }, 429);
  const eu = await jogadorLogado();
  if (!eu) return json({ logado: false, comprarUrl: COMPRAR_URL, entrarUrl: ENTRAR_URL });
  const conta = await estadoDaConta(eu.id);
  return json({
    logado: true,
    id: eu.id,
    username: eu.onboarded ? eu.username : null,
    nome: eu.display_name,
    ...conta,
    comprarUrl: COMPRAR_URL,
    entrarUrl: ENTRAR_URL,
  });
}
