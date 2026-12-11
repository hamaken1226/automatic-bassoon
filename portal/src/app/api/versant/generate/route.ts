import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { chatJson, OpenAIError } from "@/lib/openai";
import { partFormat, type PartId } from "@/lib/versant/format";
import type { TestItem } from "@/lib/versant/items";

export const maxDuration = 60;

const TOPICS = [
  "work and offices", "travel and airports", "shopping", "restaurants and food", "health and exercise", "weather",
  "family and friends", "education and school", "technology and smartphones", "transportation", "housing and neighbors",
  "hobbies and sports", "money and banking", "the environment", "movies and music", "customer service", "meetings and schedules",
  "holidays and events", "pets and animals", "cooking",
];

function pickTopics(n: number): string {
  return [...TOPICS].sort(() => Math.random() - 0.5).slice(0, n).join(", ");
}

const str = { type: "string" };
const strs = { type: "array", items: str };
const obj = (properties: Record<string, object>) => ({
  type: "object",
  additionalProperties: false,
  properties,
  required: Object.keys(properties),
});

const SYSTEM =
  "You write practice items for the Versant by Pearson English Speaking and Listening Test. " +
  "Use natural, everyday and workplace spoken English at a mixed B1 to C1 level. Items must be original, varied and unambiguous. " +
  "Return only what the JSON schema asks for.";

type Built = { items: TestItem[] };

async function build(part: PartId): Promise<TestItem[]> {
  const f = partFormat(part);
  const topics = pickTopics(8);
  switch (part) {
    case "S": {
      const r = await chatJson<{ question: string }>({
        name: "speech_sample",
        schema: obj({ question: str }),
        system: SYSTEM,
        user: `Write one personal question a test taker can talk about for 30 seconds (e.g. about daily life, work or preferences). Topic idea: ${topics}.`,
      });
      return [{ part, seq: 1, intro: [], segments: [{ voice: "narrator", text: r.question }], prompt: { question: r.question }, expected: {} }];
    }
    case "A": {
      const r = await chatJson<{ items: { question: string; answers: string[] }[] }>({
        name: "short_answers",
        schema: obj({ items: { type: "array", items: obj({ question: str, answers: strs }) } }),
        system: SYSTEM,
        user:
          `Write exactly ${f.count} short general-knowledge or common-sense questions that can be answered with one word or a few words ` +
          `(like "What would a person use to open a locked door?" -> "a key"). Each question is one sentence, under 15 words. ` +
          `List 1-4 acceptable short answers for each. Mix topics: ${topics}.`,
      });
      return r.items.slice(0, f.count).map((it, i) => ({
        part, seq: i + 1, intro: [],
        segments: [{ voice: "narrator", text: it.question }],
        prompt: { question: it.question },
        expected: { answers: it.answers },
      }));
    }
    case "B": {
      const r = await chatJson<{ sentences: string[] }>({
        name: "repeat_sentences",
        schema: obj({ sentences: strs }),
        system: SYSTEM,
        user:
          `Write exactly ${f.count} sentences for a "repeat the sentence" task, increasing in length from about 4 words to about 16 words ` +
          `(like "My flight was just cancelled."). Natural spoken English, no names or numbers that are hard to hear. Topics: ${topics}.`,
      });
      return r.sentences.slice(0, f.count).map((s, i) => ({
        part, seq: i + 1, intro: [],
        segments: [{ voice: i % 2 === 0 ? "a" : "b", text: s }],
        prompt: { sentence: s },
        expected: { sentence: s },
      }));
    }
    case "C": {
      const r = await chatJson<{ items: { lines: { speaker: "A" | "B"; text: string }[]; question: string; answers: string[] }[] }>({
        name: "conversations",
        schema: obj({
          items: {
            type: "array",
            items: obj({
              lines: { type: "array", items: obj({ speaker: { type: "string", enum: ["A", "B"] }, text: str }) },
              question: str,
              answers: strs,
            }),
          },
        }),
        system: SYSTEM,
        user:
          `Write exactly ${f.count} short conversations between 2 people (speaker A and B, 3 turns: A, B, A), each followed by one question ` +
          `that can be answered with a few words (times, places, reasons, plans). Example: A: "What time should we leave for the airport?" ` +
          `B: "Let's see... The flight is at 10 so we should leave at 7." A: "Yes, that sounds right. I'll call for a taxi soon." ` +
          `Q: "What time are they leaving for the airport?" -> "seven", "at seven o'clock". List 1-4 acceptable answers. Topics: ${topics}.`,
      });
      return r.items.slice(0, f.count).map((it, i) => ({
        part, seq: i + 1, intro: [],
        segments: [
          ...it.lines.map((l) => ({ voice: (l.speaker === "A" ? "a" : "b") as "a" | "b", text: l.text })),
          { voice: "narrator" as const, text: it.question },
        ],
        prompt: { lines: it.lines, question: it.question },
        expected: { answers: it.answers },
      }));
    }
    case "D": {
      const r = await chatJson<{ passages: { passage: string; questions: { question: string; answers: string[] }[] }[] }>({
        name: "passages",
        schema: obj({ passages: { type: "array", items: obj({ passage: str, questions: { type: "array", items: obj({ question: str, answers: strs }) } }) } }),
        system: SYSTEM,
        user:
          `Write exactly 2 short stories (70-100 words each, past tense, everyday situations with people, places and events). ` +
          `For each, write exactly 3 questions answerable with a few words or a short sentence, and 1-4 acceptable answers each. Topics: ${topics}.`,
      });
      const items: TestItem[] = [];
      r.passages.slice(0, 2).forEach((p, pi) => {
        p.questions.slice(0, 3).forEach((q, qi) => {
          items.push({
            part, seq: items.length + 1,
            intro: qi === 0 ? [{ voice: "a", text: p.passage }] : [],
            segments: [{ voice: "narrator", text: q.question }],
            prompt: { passage: p.passage, passageNo: pi + 1, question: q.question },
            expected: { answers: q.answers },
          });
        });
      });
      return items;
    }
    case "E": {
      const r = await chatJson<{ items: { passage: string; keyPoints: string[] }[] }>({
        name: "retell",
        schema: obj({ items: { type: "array", items: obj({ passage: str, keyPoints: strs }) } }),
        system: SYSTEM,
        user:
          `Write exactly 2 short narrative passages (60-90 words each) with clear characters, a place, events and an outcome. ` +
          `For each, list 4-6 key points a good retelling should include. Topics: ${topics}.`,
      });
      return r.items.slice(0, f.count).map((it, i) => ({
        part, seq: i + 1, intro: [],
        segments: [{ voice: i % 2 === 0 ? "b" : "a", text: it.passage }],
        prompt: { passage: it.passage },
        expected: { keyPoints: it.keyPoints },
      }));
    }
    case "F": {
      const r = await chatJson<{ questions: string[] }>({
        name: "opinions",
        schema: obj({ questions: strs }),
        system: SYSTEM,
        user:
          `Write exactly ${f.count} questions asking for the test taker's opinion or ideas on everyday or social topics, ` +
          `answerable in 40 seconds (e.g. "Do you think people should work from home? Why or why not?"). Topics: ${topics}.`,
      });
      return r.questions.slice(0, f.count).map((q, i) => ({
        part, seq: i + 1, intro: [],
        segments: [{ voice: "narrator", text: q }],
        prompt: { question: q },
        expected: {},
      }));
    }
  }
}

/** 模擬テストの問題を作る（パートごと） */
export async function POST(request: NextRequest) {
  const denied = await requireApiUser();
  if (denied) return denied;
  const { part } = (await request.json().catch(() => ({}))) as { part?: string };
  if (!part || !["S", "A", "B", "C", "D", "E", "F"].includes(part)) return NextResponse.json({ error: "part が不正です" }, { status: 400 });
  try {
    let items = await build(part as PartId);
    // 数が足りなければ1回だけ作り直す
    if (items.length < partFormat(part as PartId).count) items = await build(part as PartId);
    return NextResponse.json({ items } satisfies Built);
  } catch (e) {
    const status = e instanceof OpenAIError ? e.status : 500;
    return NextResponse.json({ error: e instanceof Error ? e.message : "問題を作れませんでした" }, { status });
  }
}
