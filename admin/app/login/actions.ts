"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { apiRequest, SESSION_COOKIE } from "@/lib/api/client";

// Errors go back to the page as short codes; the page maps them to fixed copy.
export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) redirect("/login?error=missing");

  const result = await apiRequest("/auth/login", null, "POST", { email, password });
  if (!result.ok) redirect(result.status === 401 ? "/login?error=invalid" : "/login?error=unavailable");
  (await cookies()).set(SESSION_COOKIE, result.data.refreshToken, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60,
  });
  redirect("/");
}
