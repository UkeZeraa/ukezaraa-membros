import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/config";

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  instagram: string | null;
  role: "member" | "admin";
  banned: boolean;
  onboarded: boolean;
  ban_reason: string | null;
  created_at: string;
};

export type Membership = {
  plan_id: string;
  tier: number;
  expires_at: string;
};

export type Viewer = {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  profile: Profile;
  membership: Membership | null;
  tier: number;
};

/** Quem está navegando, ou null. Uma leitura por requisição. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return null;

  const [{ data: profile }, { data: membership }] = await Promise.all([
    supabase.from("mc_profiles").select("*").eq("id", user.id).maybeSingle<Profile>(),
    supabase.from("mc_memberships").select("plan_id, tier, expires_at").eq("user_id", user.id).maybeSingle<Membership>(),
  ]);
  if (!profile) return null;

  const active = membership && new Date(membership.expires_at) > new Date() ? membership : null;

  return {
    id: user.id,
    email: user.email ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    profile,
    membership: active,
    tier: active?.tier ?? 0,
  };
});

export async function requireViewer(next = "/membros"): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/entrar?next=${encodeURIComponent(next)}`);
  if (viewer.profile.banned) redirect("/bloqueado");
  return viewer;
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireViewer("/admin");
  if (viewer.profile.role !== "admin") redirect("/membros");
  return viewer;
}
