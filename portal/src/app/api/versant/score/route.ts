import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { chatJson, OpenAIError } from "@/lib/openai";
import type { PartId } from "@/lib/versant/format";
import type { ItemScore, TestItem } from "@/lib/versant/items";
import { normalizeWords, repeatAccuracy } from "@/lib/versant/scoring";

export const maxDuration = 60;

type Input = { part: PartId; items: { item: TestItem; transcript: string; noResponse: boolean }[] };

const str = { type: "string" };
const num = { type: "number" };
const obj = (properties: Record<string, object>) => ({ type: "object", additionalProperties: false, properties, required: Object.keys(properties) });

const SYSTEM =
  "You are an examiner for the Versant by Pearson English Speaking and Listening Test. " +
  "The answers are automatic transcriptions of a Japanese learner's speech, so ignore punctuation and capitalization. " +
  "Write all comments, corrections explanations in natural Japanese. Be specific and encouraging but honest.";

/** 復唱: お手本と違った語（抜け・言い間違い） */
function missedWords(expected: string, said: string): string[] {
  const saidSet = new Set(normalizeWords(said));
  return normalizeWords(expected).filter((w) => !saidSet.has(w));
}

async function score(input: Input): Promise<ItemScore[]> {
  const { part, items } = input;
  if (part === "B") {
    return items.map(({ item, transcript, noResponse }) => {
      const acc = noResponse ? 0 : repeatAccuracy(item.expected.sentence ?? "", transcript);
      const missed = missedWords(item.expected.sentence ?? "", transcript);
      return {
        score: Math.round(acc * 1000) / 1000,
        comment: noResponse ? "時間内に話し始められませんでした" : acc === 1 ? "完璧に復唱できています" : missed.length ? "聞き取れていない・言えていない語があります" : "語順や余分な語があります",
        missed,
      };
    });
  }

  const list = items
    .map(({ item, transcript, noResponse }, i) => {
      const p = item.prompt;
      const promptText = p.lines
        ? `Conversation: ${p.lines.map((l) => `${l.speaker}: ${l.text}`).join(" / ")}\nQuestion: ${p.question}`
        : p.passage && p.question
          ? `Story: ${p.passage}\nQuestion: ${p.question}`
          : p.passage
            ? `Passage: ${p.passage}\nKey points: ${(item.expected.keyPoints ?? []).join("; ")}`
            : `Question: ${p.question}`;
      const answers = item.expected.answers?.length ? `\nAcceptable answers: ${item.expected.answers.join(" | ")}` : "";
      return `#${i + 1}\n${promptText}${answers}\nLearner said: ${noResponse ? "(no response)" : JSON.stringify(transcript)}`;
    })
    .join("\n\n");

  const rubric: Record<string, string> = {
    S: "This is an unscored 30-second speech sample. Give score 0.5 for any reasonable attempt, and feedback on content and grammar.",
    A: "Score 1 if the answer is correct (meaning matches an acceptable answer, extra words are fine), 0.5 if partly correct, 0 if wrong or no response.",
    C: "Score 1 if the answer correctly answers the question about the conversation, 0.5 if partly, 0 if wrong or no response.",
    D: "Score 1 if the answer correctly answers the question about the story, 0.5 if partly, 0 if wrong or no response.",
    E: "Score 0-1 for the retelling: coverage of key points (50%), grammar (25%), vocabulary and use of own words (25%). Give an improved retelling as model_answer (about 60 words).",
    F: "Score 0-1 for the opinion: clear opinion with 1-2 supporting reasons and detail (50%), grammar (25%), vocabulary (25%). Give a model answer (about 80 words, natural spoken English).",
  };

  const r = await chatJson<{ results: { score: number; comment: string; correction: string; model_answer: string }[] }>({
    name: "scores",
    schema: obj({ results: { type: "array", items: obj({ score: num, comment: str, correction: str, model_answer: str }) } }),
    system: SYSTEM,
    temperature: 0.2,
    user:
      `${rubric[part]}\nFor each item give: score, a short Japanese comment, correction (a more natural English version of what the learner said, ` +
      `or empty string if none needed), and model_answer (a good English answer; for short-answer items just the answer).\n\n${list}\n\nReturn exactly ${items.length} results in order.`,
  });
  return items.map((_, i) => {
    const x = r.results[i];
    if (!x) return { score: 0, comment: "採点できませんでした" };
    const s = Math.min(1, Math.max(0, Number(x.score) || 0));
    return {
      score: part === "S" ? null : Math.round(s * 1000) / 1000,
      comment: x.comment,
      correction: x.correction || undefined,
      modelAnswer: x.model_answer || undefined,
    };
  });
}

/** 1パート分の採点（復唱はアプリで計算、それ以外は OpenAI で判定） */
export async function POST(request: NextRequest) {
  const denied = await requireApiUser();
  if (denied) return denied;
  const input = (await request.json().catch(() => null)) as Input | null;
  if (!input?.part || !Array.isArray(input.items)) return NextResponse.json({ error: "入力が不正です" }, { status: 400 });
  try {
    return NextResponse.json({ scores: await score(input) });
  } catch (e) {
    const status = e instanceof OpenAIError ? e.status : 500;
    return NextResponse.json({ error: e instanceof Error ? e.message : "採点できませんでした" }, { status });
  }
}
