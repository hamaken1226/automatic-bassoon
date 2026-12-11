import type { PartId, Skill } from "./format";

/** 単語の正規化（大文字小文字・句読点・数字の表記ゆれを吸収） */
export function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);
}

/**
 * 復唱の正確さ（0〜1）: 単語単位の編集距離から。
 * 1 − (置換・脱落・挿入の数 ÷ お手本の単語数)。0未満は0。
 */
export function repeatAccuracy(expected: string, said: string): number {
  const a = normalizeWords(expected);
  const b = normalizeWords(said);
  if (a.length === 0) return 0;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return Math.max(0, 1 - dp[a.length][b.length] / a.length);
}

export type Word = { word: string; start: number; end: number };

/** 話し方の数値（文字起こしの単語の時刻から） */
export type SpeechMetrics = {
  /** 録音開始から話し始めるまで（秒）。話していなければ null */
  latency: number | null;
  /** 話していた時間（最初の単語〜最後の単語、秒） */
  speakingSec: number;
  words: number;
  /** 1分あたりの単語数 */
  wpm: number | null;
  /** 単語の間が longPauseSec 以上あいた回数 */
  longPauses: number;
};

export function speechMetrics(words: Word[], longPauseSec = 1): SpeechMetrics {
  if (words.length === 0) return { latency: null, speakingSec: 0, words: 0, wpm: null, longPauses: 0 };
  const first = words[0].start;
  const last = words[words.length - 1].end;
  const speakingSec = Math.max(0, last - first);
  let longPauses = 0;
  for (let i = 1; i < words.length; i++) if (words[i].start - words[i - 1].end >= longPauseSec) longPauses++;
  return {
    latency: Math.round(first * 10) / 10,
    speakingSec: Math.round(speakingSec * 10) / 10,
    words: words.length,
    wpm: speakingSec >= 1 ? Math.round((words.length / speakingSec) * 60) : null,
    longPauses,
  };
}

/**
 * 話法能力（流暢さ）の点（0〜1）: 速さ・間・反応の早さから。
 * 目安: 1分あたり110〜170語、長い間なし、すぐに話し始める が満点。
 */
export function fluencyScore(m: SpeechMetrics, startLimitSec: number | null): number {
  if (m.words === 0) return 0;
  let speed = 1;
  if (m.wpm !== null) {
    if (m.wpm < 110) speed = Math.max(0, (m.wpm - 50) / 60);
    else if (m.wpm > 190) speed = Math.max(0.6, 1 - (m.wpm - 190) / 100);
  }
  const pauses = Math.max(0, 1 - m.longPauses * 0.2);
  let start = 1;
  if (startLimitSec && m.latency !== null) start = m.latency <= startLimitSec / 2 ? 1 : Math.max(0, 1 - (m.latency - startLimitSec / 2) / startLimitSec);
  return Math.round((speed * 0.45 + pauses * 0.35 + start * 0.2) * 1000) / 1000;
}

/** 0〜1 → GSE（10〜90） */
export function toGse(ratio: number): number {
  return Math.round(10 + 80 * Math.min(1, Math.max(0, ratio)));
}

/**
 * スキルごとのパートの重み（公式ガイドの「評価スキル」に対応）。
 * 話法能力は、復唱・リテリング・自由回答の流暢さ（fluency）で見る。
 */
const WEIGHTS: Record<Exclude<Skill, "manner">, Partial<Record<PartId, number>>> = {
  listening: { A: 8, B: 8, C: 6, D: 6, E: 2 },
  speaking: { B: 8, E: 3, F: 3 },
};

export type PartResult = {
  /** 内容の点（0〜1）: 正答率・復唱の正確さ・内容の評価の平均 */
  content: number;
  /** 流暢さの点（0〜1）。話す量の少ないパート（A・C・D）は null */
  fluency: number | null;
};

export type SkillScores = { overall: number; speaking: number; listening: number; manner: number };

/** パートの結果から4つのスコア（GSE）。本番通しで全パートの結果があるときだけ使う */
export function skillScores(parts: Partial<Record<PartId, PartResult>>): SkillScores | null {
  const weighted = (w: Partial<Record<PartId, number>>) => {
    let sum = 0;
    let total = 0;
    for (const [id, weight] of Object.entries(w) as [PartId, number][]) {
      const r = parts[id];
      if (!r) return null;
      sum += r.content * weight;
      total += weight;
    }
    return total > 0 ? sum / total : null;
  };
  const listening = weighted(WEIGHTS.listening);
  const speaking = weighted(WEIGHTS.speaking);
  const fl = (["B", "E", "F"] as PartId[]).map((id) => parts[id]?.fluency).filter((v): v is number => typeof v === "number");
  // 話法能力: 流暢さ（7割）と、復唱で正しく聞き取られた割合＝明瞭さ（3割）
  const clarity = parts.B?.content;
  if (listening === null || speaking === null || fl.length === 0 || clarity === undefined) return null;
  const manner = (fl.reduce((a, b) => a + b, 0) / fl.length) * 0.7 + clarity * 0.3;
  const s = toGse(speaking);
  const l = toGse(listening);
  return { overall: Math.round((s + l) / 2), speaking: s, listening: l, manner: toGse(manner) };
}
