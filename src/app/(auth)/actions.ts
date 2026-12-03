"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { audit, clientIp, isDisposableEmail, publicOrigin, rateLimit, safeNextPath, verifyTurnstile } from "@/lib/security";
import type { ActionState } from "@/components/form-bits";

const COMMON_PASSWORDS = new Set([
  "1234567890", "12345678910", "123456789a", "qwertyuiop", "senha12345", "senha123456",
  "password123", "1q2w3e4r5t", "abcdefghij", "aaaaaaaaaa", "0123456789", "iloveyou123",
]);

const email = z.string().trim().toLowerCase().email("Digite um e-mail válido.").max(254);
const password = z
  .string()
  .min(10, "A senha precisa de pelo menos 10 caracteres.")
  .max(72, "A senha pode ter no máximo 72 caracteres.")
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), "Essa senha é muito comum. Escolha outra.");

const signUpSchema = z.object({
  email,
  password,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.]{3,24}$/, "Use de 3 a 24 caracteres: letras, números, ponto ou _."),
  instagram: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/^@/, ""))
    .refine((v) => v === "" || /^[a-z0-9_.]{1,30}$/.test(v), "Esse @ do Instagram não parece válido."),
  terms: z.literal("on", { error: "Aceite os termos para criar a conta." }),
  age: z.literal("on", { error: "Confirme a idade ou a autorização do responsável." }),
});

type CaptchaResult = { ok: true; token?: string } | { ok: false };

/** No modo "supabase" o próprio Supabase confere o token; no modo "server", conferimos aqui. */
async function checkCaptcha(formData: FormData, ip: string): Promise<CaptchaResult> {
  const token = String(formData.get("captcha") ?? "");
  if (env.captchaMode === "supabase") {
    return token ? { ok: true, token } : { ok: false };
  }
  return (await verifyTurnstile(token, ip)) ? { ok: true } : { ok: false };
}

function isBot(formData: FormData) {
  return String(formData.get("website") ?? "") !== "";
}

const TOO_MANY = "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";
const CAPTCHA_FAIL = "Não conseguimos confirmar que você não é um robô. Refaça a verificação e envie de novo.";

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const nonce = Date.now();
  const ip = await clientIp();

  if (isBot(formData)) {
    await audit("signup.honeypot", { meta: { ip } });
    return { ok: true, message: "Pronto! Enviamos um link de confirmação para o seu e-mail.", nonce };
  }

  const [ipOk, globalOk] = await Promise.all([
    rateLimit(`signup:ip:${ip}`, 4, 60 * 60),
    rateLimit("signup:global", 300, 60 * 60),
  ]);
  if (!ipOk || !globalOk) return { error: TOO_MANY, nonce };

  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confira os campos.", nonce };
  const data = parsed.data;

  if (isDisposableEmail(data.email)) {
    return { error: "E-mails temporários não são aceitos. Use um e-mail que você acessa sempre.", nonce };
  }
  if (data.password.toLowerCase().includes(data.username)) {
    return { error: "A senha não pode conter o seu nome de usuário.", nonce };
  }

  const captcha = await checkCaptcha(formData, ip);
  if (!captcha.ok) return { error: CAPTCHA_FAIL, nonce };

  const { data: taken } = await createServiceClient()
    .from("mc_profiles")
    .select("id")
    .eq("username", data.username)
    .maybeSingle();
  if (taken) return { error: "Esse nome de usuário já está em uso. Escolha outro.", nonce };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      emailRedirectTo: `${await publicOrigin()}/auth/confirmar?next=/membros`,
      captchaToken: captcha.token,
      data: { username: data.username, instagram: data.instagram, display_name: data.username },
    },
  });

  if (error) {
    await audit("signup.error", { meta: { ip, code: error.code ?? error.message } });
    if (error.code === "captcha_failed") return { error: CAPTCHA_FAIL, nonce };
    if (error.code === "weak_password") return { error: "Essa senha é fraca demais. Misture letras, números e símbolos.", nonce };
    if (error.code === "over_email_send_rate_limit") return { error: TOO_MANY, nonce };
    return { error: "Não foi possível criar a conta agora. Tente de novo em instantes.", nonce };
  }

  await audit("signup.ok", { meta: { ip, username: data.username } });
  return { ok: true, message: "Pronto! Enviamos um link de confirmação para o seu e-mail. Abra o link para ativar a conta.", nonce };
}

const signInSchema = z.object({ email, password: z.string().min(1).max(72) });

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const nonce = Date.now();
  const ip = await clientIp();
  if (isBot(formData)) return { error: "E-mail ou senha incorretos.", nonce };

  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Digite e-mail e senha.", nonce };

  const [ipOk, emailOk] = await Promise.all([
    rateLimit(`login:ip:${ip}`, 10, 10 * 60),
    rateLimit(`login:email:${parsed.data.email}`, 6, 15 * 60),
  ]);
  if (!ipOk || !emailOk) return { error: TOO_MANY, nonce };

  const captcha = await checkCaptcha(formData, ip);
  if (!captcha.ok) return { error: CAPTCHA_FAIL, nonce };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { captchaToken: captcha.token },
  });

  if (error) {
    await audit("login.fail", { meta: { ip, code: error.code ?? "unknown" } });
    if (error.code === "email_not_confirmed") {
      return { error: "Confirme seu e-mail antes de entrar. Procure o link na caixa de entrada e no spam.", nonce };
    }
    if (error.code === "captcha_failed") return { error: CAPTCHA_FAIL, nonce };
    return { error: "E-mail ou senha incorretos.", nonce };
  }

  redirect(safeNextPath(formData.get("next")));
}

export async function requestResetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const nonce = Date.now();
  const ip = await clientIp();
  const generic = { ok: true, message: "Se esse e-mail tiver conta, enviamos um link para criar uma senha nova.", nonce };
  if (isBot(formData)) return generic;

  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Digite um e-mail válido.", nonce };

  if (!(await rateLimit(`reset:ip:${ip}`, 4, 60 * 60))) return { error: TOO_MANY, nonce };
  if (!(await rateLimit(`reset:email:${parsed.data}`, 2, 60 * 60))) return generic;

  const captcha = await checkCaptcha(formData, ip);
  if (!captcha.ok) return { error: CAPTCHA_FAIL, nonce };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await publicOrigin()}/auth/confirmar?next=/nova-senha`,
    captchaToken: captcha.token,
  });
  await audit("reset.requested", { meta: { ip } });
  return generic;
}

export async function updatePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const nonce = Date.now();
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: "O link expirou. Peça um novo em “Esqueci a senha”.", nonce };

  const parsed = password.safeParse(formData.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, nonce };
  if (formData.get("password") !== formData.get("confirm")) return { error: "As duas senhas precisam ser iguais.", nonce };

  if (!(await rateLimit(`pwchange:${userData.user.id}`, 5, 60 * 60))) return { error: TOO_MANY, nonce };

  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: "Não foi possível trocar a senha. Tente uma senha diferente.", nonce };

  await audit("password.changed", { actor: userData.user.id });
  redirect("/membros?senha=ok");
}
