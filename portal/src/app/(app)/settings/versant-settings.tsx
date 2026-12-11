"use client";

import { useEffect, useState } from "react";
import { inputClass, labelClass } from "@/components/ui/styles";
import { getSupabase } from "@/lib/supabase/client";
import { cefrOf, SKILL_LABEL } from "@/lib/versant/format";
import { DEFAULT_VERSANT_TARGETS, loadVersantTargets, saveVersantTargets, type VersantTargets } from "@/lib/versant/store";
import { ErrorNote } from "../study/shared";

const VALUES = Array.from({ length: 81 }, (_, i) => 10 + i);

/** Versant の目標スコア（GSE 10〜90） */
export function VersantSettings() {
  const sb = getSupabase();
  const [targets, setTargets] = useState<VersantTargets | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadVersantTargets(sb)
      .then(setTargets)
      .catch((e: Error) => {
        setError(e.message);
        setTargets(DEFAULT_VERSANT_TARGETS);
      });
  }, [sb]);

  if (!targets) return <p className="text-sm text-muted">読み込み中…</p>;

  const update = async (key: keyof VersantTargets, value: number | null) => {
    const next = { ...targets, [key]: value };
    setTargets(next);
    try {
      await saveVersantTargets(sb, next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section aria-label="Versantの目標スコア" className="rounded-xl border border-border bg-card p-4">
      <ErrorNote error={error} />
      <h3 className="font-semibold">目標スコア（GSE 10〜90）</h3>
      <p className="mb-3 text-xs text-muted">目安: 43 海外赴任目安ライン・59 ビジネスで英語が十分に使える上級者・76 ほぼネイティブ</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["overall", "speaking", "listening", "manner"] as const).map((k) => (
          <label key={k} className="block">
            <span className={labelClass}>{SKILL_LABEL[k]}</span>
            <select
              value={targets[k] ?? ""}
              onChange={(e) => update(k, e.target.value === "" ? null : Number(e.target.value))}
              className={inputClass}
            >
              <option value="">未設定</option>
              {VALUES.map((v) => (
                <option key={v} value={v}>
                  {v}（{cefrOf(v).level}）
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </section>
  );
}
