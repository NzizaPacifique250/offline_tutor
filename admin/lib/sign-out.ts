"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { apiRequest, SESSION_COOKIE } from "@/lib/api/client";

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await apiRequest("/auth/logout", token, "POST");
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
