import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient, apiRequest } from "@/lib/api/client";
import type { Profile } from "@/lib/types";

// One API client per request, shared by the layout and its pages.
export const getClient = cache(createClient);

// The API checks the opaque session token against its session table on each
// request. Every data query is scoped again by role and class membership.
export const getSession = cache(async () => {
  const api = await getClient();
  if (!api.token) return { api, user: null, profile: null, error: null };
  const { data: profile, error } = await apiRequest("/auth/profile", api.token);
  if (error || !profile) return { api, user: null, profile: null, error };
  const user = { id: profile.userId as string, email: profile.email as string };
  return {
    api,
    user,
    profile: {
      id: profile.userId, email: profile.email, role: profile.role,
      requested_role: profile.requestedRole, full_name: profile.fullName,
      learner_code: profile.learnerCode, created_at: profile.createdAt,
    } as Profile,
    error: null,
  };
});

// Every portal page calls this: layouts do not re-run on client navigation.
export async function requireStaff() {
  const session = await getSession();
  if (!session.user) redirect("/login");
  if (!session.profile || session.profile.role === "student") redirect("/no-access");
  return { ...session, user: session.user, profile: session.profile };
}

export async function requireAdmin() {
  const session = await requireStaff();
  if (session.profile.role !== "admin") redirect("/");
  return session;
}
