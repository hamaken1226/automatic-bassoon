import { describe, expect, it } from "vitest";
import { cefrOf } from "./format";
import { fluencyScore, normalizeWords, repeatAccuracy, skillScores, speechMetrics, toGse } from "./scoring";

describe("復唱の正確さ", () => {
  it("同じなら1、句読点・大文字は無視", () => {
    expect(repeatAccuracy("My flight was just cancelled.", "my flight was just cancelled")).toBe(1);
  });
  it("1語抜けると 1 − 1/5", () => {
    expect(repeatAccuracy("My flight was just cancelled.", "My flight was cancelled")).toBeCloseTo(0.8);
  });
  it("何も言わなければ0、言い過ぎても0未満にならない", () => {
    expect(repeatAccuracy("Hello there", "")).toBe(0);
    expect(repeatAccuracy("Hi", "one two three four five")).toBe(0);
  });
  it("アポストロフィの表記ゆれ", () => {
    expect(normalizeWords("I’ll call—later!")).toEqual(["i'll", "call", "later"]);
  });
});

describe("話し方の数値", () => {
  const words = [
    { word: "I", start: 1.0, end: 1.2 },
    { word: "think", start: 1.2, end: 1.5 },
    { word: "so", start: 3.0, end: 3.3 }, // 1.5秒の間
    { word: "too", start: 3.3, end: 3.6 },
  ];
  it("反応・話した時間・速さ・長い間", () => {
    expect(speechMetrics(words)).toEqual({ latency: 1, speakingSec: 2.6, words: 4, wpm: 92, longPauses: 1 });
  });
  it("話していない", () => {
    expect(speechMetrics([])).toMatchObject({ latency: null, words: 0, wpm: null });
    expect(fluencyScore(speechMetrics([]), 6)).toBe(0);
  });
  it("流暢さの点: 速く・間なく・すぐ話し始めると満点", () => {
    expect(fluencyScore({ latency: 0.5, speakingSec: 10, words: 25, wpm: 150, longPauses: 0 }, 6)).toBe(1);
    expect(fluencyScore({ latency: 5, speakingSec: 10, words: 12, wpm: 72, longPauses: 3 }, 6)).toBeLessThan(0.5);
  });
});

describe("スコア", () => {
  it("GSEとCEFR", () => {
    expect(toGse(0)).toBe(10);
    expect(toGse(1)).toBe(90);
    expect(toGse(0.5)).toBe(50);
    expect(cefrOf(59)).toEqual({ level: "B2", label: "中上級者" });
    expect(cefrOf(48).level).toBe("B1");
    expect(cefrOf(12).level).toBe("<A1");
  });
  it("全パートそろうと4つのスコア、欠けると null", () => {
    const all = {
      A: { content: 0.75, fluency: null },
      B: { content: 0.8, fluency: 0.7 },
      C: { content: 0.5, fluency: null },
      D: { content: 0.5, fluency: null },
      E: { content: 0.6, fluency: 0.6 },
      F: { content: 0.7, fluency: 0.8 },
    };
    const s = skillScores(all)!;
    expect(s.overall).toBe(Math.round((s.speaking + s.listening) / 2));
    expect(s.listening).toBe(toGse((0.75 * 8 + 0.8 * 8 + 0.5 * 6 + 0.5 * 6 + 0.6 * 2) / 30));
    expect(s.manner).toBe(toGse(((0.7 + 0.6 + 0.8) / 3) * 0.7 + 0.8 * 0.3));
    expect(skillScores({ ...all, F: undefined })).toBeNull();
  });
});
