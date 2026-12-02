import type { Metadata } from "next";

export const metadata: Metadata = { title: "Termos e privacidade" };

export default function Page() {
  return (
    <article className="max-w-[68ch] space-y-6 pt-6">
      <h1 className="text-5xl font-extrabold">Termos e privacidade</h1>
      <p className="text-nevoa">Versão de dezembro de 2026. Leia com calma. Ao criar a conta você concorda com estas regras.</p>

      <h2 className="pt-4 text-2xl font-bold">O que é o Conselho</h2>
      <p>
        O Conselho UkeZaraa é a área de membros do canal UkeZaraa. Aqui você acompanha novidades, vota nos rumos das histórias,
        manda ideias e, se quiser, apoia o canal com Pix em troca de vantagens.
      </p>

      <h2 className="pt-4 text-2xl font-bold">Idade</h2>
      <p>
        Qualquer pessoa pode criar conta, mas menores de 18 anos precisam que um responsável saiba e autorize a participação,
        principalmente antes de fazer qualquer pagamento.
      </p>

      <h2 className="pt-4 text-2xl font-bold">Planos de apoio</h2>
      <p>
        Os planos são pagos por Pix através do Mercado Pago e valem pelo número de dias informado. Não existe cobrança automática.
        As vantagens são digitais e podem mudar com aviso no diário. Estornos e contestações encerram o plano pago com aquele Pix.
      </p>

      <h2 className="pt-4 text-2xl font-bold">Ideias e roteiros enviados</h2>
      <p>
        Ao enviar uma ideia, você declara que ela é sua e autoriza o UkeZaraa a usá-la, adaptá-la e publicá-la nos vídeos e
        materiais do canal, sem pagamento. Em troca, quando a ideia for usada, seu @ aparece como criador no episódio e no mural
        de criadores. Enviar uma ideia não garante que ela será usada, e ideias parecidas podem surgir de outras pessoas.
      </p>

      <h2 className="pt-4 text-2xl font-bold">Regras de convivência</h2>
      <p>
        Não é permitido criar várias contas para votar mais, usar robôs, tentar invadir o site, ofender outras pessoas ou enviar
        conteúdo impróprio. Contas que fizerem isso são bloqueadas e podem perder o plano sem reembolso.
      </p>

      <h2 className="pt-4 text-2xl font-bold">Chat, jogos e influência</h2>
      <p>
        No chat valem as mesmas regras: sem ofensa, preconceito, spam, golpe ou links. Mensagens com 3 denúncias somem
        automaticamente e a moderação pode remover mensagens e silenciar contas. Nunca passe senha, Pix ou dados pessoais no chat:
        a equipe do UkeZaraa nunca pede isso. Os pontos de influência dos jogos e da participação servem só dentro do Conselho, não
        têm valor em dinheiro e podem ser retirados de quem trapacear, usar robôs ou várias contas.
      </p>

      <h2 className="pt-4 text-2xl font-bold">Seus dados</h2>
      <p>
        Guardamos só o necessário: e-mail, nome de usuário, @ do Instagram (se você informar), seus votos, ideias, mensagens do
        chat, resultados dos jogos e o histórico de pagamentos. Dados bancários ficam com o Mercado Pago e nunca passam pelo site. Registramos o IP em ações sensíveis para
        proteger contra ataques. Você pode pedir a exclusão da conta e dos dados pelo Instagram @ukezaraa, conforme a LGPD.
      </p>
    </article>
  );
}
