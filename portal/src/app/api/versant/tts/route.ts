import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { OpenAIError, speech } from "@/lib/openai";

export const maxDuration = 60;

// ナレーター・会話の2人の声
const VOICES: Record<string, string> = { narrator: "alloy", a: "nova", b: "onyx" };

/** 問題文の読み上げ音声（mp3） */
export async function POST(request: NextRequest) {
  const denied = await requireApiUser();
  if (denied) return denied;
  const { text, voice } = (await request.json().catch(() => ({}))) as { text?: string; voice?: string };
  if (!text || text.length > 2000) return NextResponse.json({ error: "text が不正です" }, { status: 400 });
  try {
    const audio = await speech(text, VOICES[voice ?? "narrator"] ?? VOICES.narrator);
    return new NextResponse(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" } });
  } catch (e) {
    const status = e instanceof OpenAIError ? e.status : 500;
    return NextResponse.json({ error: e instanceof Error ? e.message : "音声を作れませんでした" }, { status });
  }
}
