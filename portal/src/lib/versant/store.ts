"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureStudySeed } from "../study";
import { loadSetting, saveSetting } from "../use-ielts";
import type { PartId, Skill } from "./format";
import type { ItemScore, TestItem } from "./items";
import type { SpeechMetrics } from "./scoring";

export const VERSANT_TARGETS_KEY = "versant_targets";
const SEED_KEY = "seed_versant_v1";

export type VersantTargets = Record<Skill | "overall", number | null>;
export const DEFAULT_VERSANT_TARGETS: VersantTargets = { overall: null, speaking: null, listening: null, manner: null };

export type VersantTest = {
  id: string;
  mode: "full" | "part";
  part: PartId | null;
  status: "in_progress" | "scored" | "failed";
  started_at: string;
  finished_at: string | null;
  overall: number | null;
  speaking: number | null;
  listening: number | null;
  manner: number | null;
  part_scores: Partial<Record<PartId, { content: number; fluency: number | null }>>;
  metrics: { wpm?: number | null; latency?: number | null; longPauses?: number; noResponses?: number };
  feedback: { summary?: string; speaking?: string[]; listening?: string[]; manner?: string[]; nextFocus?: string };
  created_at: string;
};

export type VersantItemRow = {
  id: string;
  part: PartId;
  seq: number;
  prompt: TestItem["prompt"];
  expected: TestItem["expected"];
  transcript: string;
  metrics: Partial<SpeechMetrics> & { noResponse?: boolean; fluency?: number | null };
  score: number | null;
  feedback: Omit<ItemScore, "score">;
};

/** 取り組み「Versant」を1回だけ作る（試験日は勉強・練習の画面で設定する） */
export async function ensureVersantSeed(sb: SupabaseClient): Promise<string | null> {
  await ensureStudySeed(sb);
  const existing = await sb.from("initiatives").select("id").eq("name", "Versant").limit(1);
  if (existing.data?.[0]) return (existing.data[0] as { id: string }).id;
  const done = await sb.from("settings").select("id").eq("key", SEED_KEY);
  if ((done.data ?? []).length > 0) return null; // 自分で削除した
  const flag = await sb.from("settings").insert({ key: SEED_KEY, value: true });
  if (flag.error) return null;
  const { data } = await sb
    .from("initiatives")
    .insert({ type: "exam", name: "Versant", memo: "Speaking & Listening", sort_order: 0 })
    .select("id")
    .single();
  return (data as { id: string } | null)?.id ?? null;
}

export const loadVersantTargets = (sb: SupabaseClient) => loadSetting(sb, VERSANT_TARGETS_KEY, DEFAULT_VERSANT_TARGETS);
export const saveVersantTargets = (sb: SupabaseClient, t: VersantTargets) => saveSetting(sb, VERSANT_TARGETS_KEY, t);
