import "server-only";
import { NextResponse } from "next/server";
import { isAllowedEmail } from "./auth";
import { getSupabaseEnv } from "./supabase/env";
import { createClient } from "./supabase/server";

/** API（Route Handler）用: ログイン中の本人でなければ 401 の応答を返す */
export async function requireApiUser(): Promise<NextResponse | null> {
  if (!getSupabaseEnv()) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAllowedEmail(user.email)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return null;
}
