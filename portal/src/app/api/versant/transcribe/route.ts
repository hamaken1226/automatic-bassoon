import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { OpenAIError, transcribe } from "@/lib/openai";

export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024;

/** 回答の録音を文字起こしする（録音は保存しない） */
export async function POST(request: NextRequest) {
  const denied = await requireApiUser();
  if (denied) return denied;
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob)) return NextResponse.json({ error: "audio がありません" }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: "録音が大きすぎます" }, { status: 413 });
  if (audio.size < 200) return NextResponse.json({ text: "", words: [] });
  const name = audio instanceof File && audio.name ? audio.name : "answer.webm";
  try {
    return NextResponse.json(await transcribe(audio, name));
  } catch (e) {
    const status = e instanceof OpenAIError ? e.status : 500;
    return NextResponse.json({ error: e instanceof Error ? e.message : "文字起こしできませんでした" }, { status });
  }
}
