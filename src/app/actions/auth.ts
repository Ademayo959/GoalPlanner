"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/session";
import { db, must } from "@/lib/supabase";

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

const hash = (s: string) => createHash("sha256").update(s).digest();

export type LoginState = { error?: string };

export async function login(prev: LoginState, formData: FormData): Promise<LoginState> {
  try {
    return await checkPin(formData);
  } catch (err) {
    unstable_rethrow(err); // let the success redirect through
    console.error(err);
    return { error: "Couldn't reach the database. Check your connection and try again." };
  }
}

async function checkPin(formData: FormData): Promise<LoginState> {
  const pin = String(formData.get("pin") ?? "");
  const expected = process.env.APP_PIN;
  if (!expected || !/^\d{4}$/.test(expected)) {
    return { error: "APP_PIN is not set up on the server." };
  }

  const state = must(
    await db().from("auth_state").select("failed_count, locked_until").eq("id", 1).single<{
      failed_count: number;
      locked_until: string | null;
    }>(),
  )!;
  if (state.locked_until && new Date(state.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(state.locked_until).getTime() - Date.now()) / 60000);
    return { error: `Too many wrong attempts. Try again in ${mins} min.` };
  }

  if (!/^\d{4}$/.test(pin) || !timingSafeEqual(hash(pin), hash(expected))) {
    const fails = state.failed_count + 1;
    const locked = fails >= MAX_FAILS;
    must(
      await db()
        .from("auth_state")
        .update({
          failed_count: locked ? 0 : fails,
          locked_until: locked ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null,
        })
        .eq("id", 1),
    );
    return {
      error: locked
        ? `Too many wrong attempts. Locked for ${LOCK_MINUTES} min.`
        : `Wrong PIN. ${MAX_FAILS - fails} attempt${MAX_FAILS - fails === 1 ? "" : "s"} left.`,
    };
  }

  must(await db().from("auth_state").update({ failed_count: 0, locked_until: null }).eq("id", 1));
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  redirect("/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
