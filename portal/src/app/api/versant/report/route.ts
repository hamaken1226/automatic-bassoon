import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { chatJson, OpenAIError } from "@/lib/openai";

export const maxDuration = 60;

export type Report = {
  summary: string;
  speaking: string[];
  listening: string[];
  manner: string[];
  nextFocus: string;
};

const str = { type: "string" };
const strs = { type: "array", items: str };

/** テスト全体のフィードバック（スコアレポートの「レベルアップに向けたアドバイス」に相当） */
export async function POST(request: NextRequest) {
  const denied = await requireApiUser();
  if (denied) return denied;
  const input = (await request.json().catch(() => null)) as { scores?: unknown; parts?: unknown; metrics?: unknown; samples?: unknown } | null;
  if (!input) return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  try {
    const report = await chatJson<Report>({
      name: "report",
      schema: {
        type: "object",
        additionalProperties: false,
        properties: { summary: str, speaking: strs, listening: strs, manner: strs, nextFocus: str },
        required: ["summary", "speaking", "listening", "manner", "nextFocus"],
      },
      system:
        "You are a Versant by Pearson English Speaking and Listening Test coach for a Japanese learner. " +
        "Speaking = accurate grammar and expression in constrained and open answers. Listening = understanding everyday and workplace speech. " +
        "Manner of speaking = pronunciation easy to understand and fluent speech without unnatural pauses. Write everything in natural Japanese.",
      temperature: 0.4,
      user:
        `Mock test results (GSE 10-90 estimates, part scores 0-1, speech metrics) and sample answers:\n${JSON.stringify(input).slice(0, 12000)}\n\n` +
        "Write: summary (2-3 sentences on the current level and the clearest strengths/weaknesses), " +
        "2-3 concrete improvement tips each for speaking, listening and manner (practice methods like shadowing, specific patterns seen in the answers), " +
        "and nextFocus (one sentence: what to focus on in the next practice).",
    });
    return NextResponse.json(report);
  } catch (e) {
    const status = e instanceof OpenAIError ? e.status : 500;
    return NextResponse.json({ error: e instanceof Error ? e.message : "フィードバックを作れませんでした" }, { status });
  }
}
