import type { NazoStepKind } from "./types";

export const STEP_KINDS: NazoStepKind[] = ["intro", "small", "middle", "big", "ending", "other"];

export const STEP_KIND_LABEL: Record<NazoStepKind, string> = {
  intro: "導入",
  small: "小謎",
  middle: "中謎",
  big: "大謎",
  ending: "エンディング",
  other: "その他",
};

/** 種類の見た目（色だけに頼らず、必ず名前も出す） */
export const STEP_KIND_CLASS: Record<NazoStepKind, string> = {
  intro: "border-border text-muted",
  small: "border-[var(--series-1)] text-foreground",
  middle: "border-[var(--series-2)] text-foreground",
  big: "border-accent bg-accent text-accent-foreground",
  ending: "border-border text-muted",
  other: "border-border text-muted",
};

/** 伏線の番号（①〜⑳、それ以降は (21)） */
export function circled(n: number): string {
  return n >= 1 && n <= 20 ? String.fromCharCode(0x2460 + n - 1) : `(${n})`;
}
