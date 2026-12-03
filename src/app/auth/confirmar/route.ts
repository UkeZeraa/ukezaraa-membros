import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/security";

const OTP_TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

/** Destino dos links enviados por e-mail (confirmação de conta e troca de senha). */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNextPath(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let ok = false;

  let oauth = false;

  if (url.searchParams.get("error")) {
    // o Google (ou outro provedor) voltou com erro ou a pessoa cancelou
    const dest = request.nextUrl.clone();
    dest.search = "";
    dest.pathname = "/entrar";
    dest.searchParams.set("erro", "google");
    return NextResponse.redirect(dest);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
    oauth = ok;
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    ok = !error;
  }

  const dest = request.nextUrl.clone();
  dest.search = "";
  if (ok) {
    dest.pathname = type === "recovery" ? "/nova-senha" : next;
    if (oauth) {
      // primeira entrada pelo Google: escolher @ e aceitar os termos antes de tudo
      const { data: userData } = await supabase.auth.getUser();
      const { data: profile } = userData.user
        ? await supabase.from("mc_profiles").select("onboarded").eq("id", userData.user.id).maybeSingle()
        : { data: null };
      if (profile && profile.onboarded === false) {
        dest.pathname = "/bem-vindo";
        dest.searchParams.set("next", next);
      }
    }
  } else {
    dest.pathname = "/entrar";
    dest.searchParams.set("erro", "link");
  }
  return NextResponse.redirect(dest);
}
