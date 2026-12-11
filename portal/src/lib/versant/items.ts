import type { PartId } from "./format";

/** 読み上げる声（ナレーター・会話の2人） */
export type Voice = "narrator" | "a" | "b";
export type Segment = { voice: Voice; text: string };

/** 模擬テストの1問 */
export type TestItem = {
  part: PartId;
  seq: number;
  /** その問題の前に流す音声（Part D の各ストーリーの1問目だけ） */
  intro: Segment[];
  /** 問題の音声 */
  segments: Segment[];
  /** 結果画面に出す問題の文 */
  prompt: {
    question?: string;
    sentence?: string;
    lines?: { speaker: "A" | "B"; text: string }[];
    passage?: string;
    passageNo?: number;
  };
  /** 正解・お手本（採点に使う） */
  expected: { answers?: string[]; sentence?: string; keyPoints?: string[] };
};

/** 1問の回答（文字起こしと話し方の数値） */
export type Answer = {
  transcript: string;
  words: { word: string; start: number; end: number }[];
  /** 時間内に話し始めなかった */
  noResponse: boolean;
};

/** 1問の採点結果 */
export type ItemScore = {
  score: number | null; // 0〜1。スピーチサンプルは null
  comment: string; // 日本語のひとこと
  correction?: string; // 直した言い方
  modelAnswer?: string; // お手本
  missed?: string[]; // 復唱で抜けた・違った語
};
