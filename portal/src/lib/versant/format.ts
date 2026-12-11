/**
 * Versant by Pearson English Speaking and Listening Test の形式（受験者用公式ガイド 2026 より）。
 * Speech sample → Part A〜F の順。約20分・40問。
 */

export type PartId = "S" | "A" | "B" | "C" | "D" | "E" | "F";
export type Skill = "speaking" | "listening" | "manner";

export type PartFormat = {
  id: PartId;
  title: string; // 英語の見出し（本番の画面と同じ）
  name: string; // 日本語の名前
  instructions: string; // 本番の指示文
  howTo: string[]; // 日本語の説明
  count: number; // 問題数
  responseSec: number; // 回答できる時間
  startLimitSec: number | null; // この秒数までに話し始めないと次の問題へ
  skills: Skill[];
  sample?: { hear: string; say: string };
};

export const PARTS: PartFormat[] = [
  {
    id: "S",
    title: "Speech sample",
    name: "スピーチサンプル",
    instructions: "Answer the question. You will have 30 seconds to answer.",
    howTo: ["提示された質問に30秒でスピーチします（本番では採点されません）"],
    count: 1,
    responseSec: 30,
    startLimitSec: null,
    skills: [],
  },
  {
    id: "A",
    title: "Part A: Give a short answer to the question",
    name: "質問",
    instructions: "Listen to a question. Answer the question with one word or a few words.",
    howTo: ["短い質問に一語〜数語で答えます", "質問は1回しか流れません", "6秒以内に話し始めましょう"],
    count: 8,
    responseSec: 15,
    startLimitSec: 6,
    skills: ["listening"],
    sample: { hear: "What would a person use to open a locked door?", say: "key / a key" },
  },
  {
    id: "B",
    title: "Part B: Repeat the sentence",
    name: "復唱",
    instructions: "Repeat each sentence that you hear.",
    howTo: ["読み上げられた文を正確に復唱します", "同じリズム・間・抑揚で", "6秒以内に話し始めましょう"],
    count: 16,
    responseSec: 15,
    startLimitSec: 6,
    skills: ["listening", "speaking", "manner"],
    sample: { hear: "My flight was just cancelled.", say: "My flight was just cancelled." },
  },
  {
    id: "C",
    title: "Part C: Answer a question about a conversation",
    name: "会話に関する質問",
    instructions:
      "Listen to 2 people have a conversation. Then, answer a question about the conversation. Answer with a few words or a short sentence.",
    howTo: ["二人の短い会話を聞き、内容についての質問に答えます", "会話と質問は1回しか流れません", "8秒以内に話し始めましょう"],
    count: 6,
    responseSec: 15,
    startLimitSec: 8,
    skills: ["listening"],
    sample: {
      hear: "A: What time should we leave for the airport? / B: Let's see... The flight is at 10 so we should leave at 7. / A: Yes, that sounds right. I'll call for a taxi soon. / Q: What time are they leaving for the airport?",
      say: "Seven / at seven o'clock",
    },
  },
  {
    id: "D",
    title: "Part D: Answer questions about a passage",
    name: "文章に関する質問",
    instructions: "Listen to a story followed by 3 questions about the story. Answer the questions with a few words or a short sentence.",
    howTo: ["短いストーリーを聞き、3つの質問に答えます（2話）", "ストーリーと質問は1回しか流れません", "8秒以内に話し始めましょう"],
    count: 6,
    responseSec: 15,
    startLimitSec: 8,
    skills: ["listening"],
  },
  {
    id: "E",
    title: "Part E: Retell a passage",
    name: "ストーリーリテリング",
    instructions: "Listen to a short passage. Then, retell as much of the passage as you can. You will have 30 seconds to answer.",
    howTo: ["短いストーリーを聞き、自分の言葉で説明します", "誰が・何を・いつ・どこで・どうなったかに注目", "そのまま繰り返さず、完全な文で"],
    count: 2,
    responseSec: 30,
    startLimitSec: null,
    skills: ["speaking", "listening", "manner"],
  },
  {
    id: "F",
    title: "Part F: Give your opinion",
    name: "自由回答",
    instructions: "Listen to a question about your opinions or ideas. Answer the question with as much detail as you can. You will have 40 seconds to answer.",
    howTo: ["意見や考えを聞かれるので、できるだけ詳しく答えます", "意見と、それを支える理由を1〜2個", "文法に則った完全な文で"],
    count: 2,
    responseSec: 40,
    startLimitSec: null,
    skills: ["speaking", "manner"],
  },
];

export const SCORED_PARTS: PartId[] = ["A", "B", "C", "D", "E", "F"];

export function partFormat(id: PartId): PartFormat {
  return PARTS.find((p) => p.id === id)!;
}

export const SKILL_LABEL: Record<Skill | "overall", string> = {
  overall: "総合",
  speaking: "スピーキング",
  listening: "リスニング",
  manner: "話法能力",
};

/** GSE → CEFR（公式の対応表） */
const CEFR: [number, string, string][] = [
  [85, "C2", "熟練者"],
  [76, "C1", "上級者"],
  [67, "B2+", "準上級者"],
  [59, "B2", "中上級者"],
  [51, "B1+", "準中上級者"],
  [43, "B1", "中級者"],
  [36, "A2+", "準中級者"],
  [30, "A2", "初級者"],
  [22, "A1", "入門レベル"],
  [10, "<A1", "観光客レベル"],
];

export function cefrOf(gse: number): { level: string; label: string } {
  const row = CEFR.find(([min]) => gse >= min) ?? CEFR[CEFR.length - 1];
  return { level: row[1], label: row[2] };
}

/** 目安の線（公式の図より） */
export const GSE_MARKERS = [
  { value: 76, label: "ほぼネイティブレベル" },
  { value: 59, label: "ビジネスで英語が十分に使える上級者" },
  { value: 43, label: "海外赴任目安ライン" },
];
