export const metadata = { title: "Conta bloqueada", robots: { index: false } };

export default function Page() {
  return (
    <div className="max-w-xl pt-10">
      <h1 className="text-5xl">Sua conta está bloqueada.</h1>
      <p className="mt-4 text-nevoa">
        Contas que quebram as regras do Conselho (spam, contas falsas, ataques ou ofensas) ficam sem acesso. Se achar que foi
        engano, mande uma mensagem para @ukezaraa no Instagram.
      </p>
      <form action="/sair" method="post" className="mt-8">
        <button type="submit" className="btn btn-ghost">Sair da conta</button>
      </form>
    </div>
  );
}
