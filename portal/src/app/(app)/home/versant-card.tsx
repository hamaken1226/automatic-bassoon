"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { cefrOf, SKILL_LABEL } from "@/lib/versant/format";
import { DEFAULT_VERSANT_TARGETS, loadVersantTargets, type VersantTargets, type VersantTest } from "@/lib/versant/store";
import { daysLeftLabel } from "../study/shared";
import { CardError, HomeCard, Loading } from "./home-card";

/** ホームの Versant カード: 直近の本番通しのスコア・目標・受験日 */
export function VersantCard({ today }: { today: string }) {
  const sb = getSupabase();
  const [latest, setLatest] = useState<VersantTest | null | undefined>(undefined);
  const [targets, setTargets] = useState<VersantTargets>(DEFAULT_VERSANT_TARGETS);
  const [examDate, setExamDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      sb.from("versant_tests").select("*").eq("mode", "full").eq("status", "scored").order("started_at", { ascending: false }).limit(1),
      loadVersantTargets(sb),
      sb.from("initiatives").select("exam_date").eq("name", "Versant").limit(1),
    ])
      .then(([t, tg, ini]) => {
        if (t.error) return setError(t.error.message);
        setLatest((t.data as VersantTest[])[0] ?? null);
        setTargets(tg);
        setExamDate((ini.data?.[0] as { exam_date: string | null } | undefined)?.exam_date ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, [sb]);

  return (
    <HomeCard title="Versant" href="/versant">
      <CardError error={error} />
      {latest === undefined ? (
        !error && <Loading />
      ) : (
        <div className="text-sm">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-muted">総合（目安）</span>
            <span className="text-2xl font-bold">{latest?.overall ?? "—"}</span>
            {latest?.overall != null && <span className="text-xs text-muted">CEFR {cefrOf(latest.overall).level}</span>}
            {targets.overall != null && <span className="text-xs text-muted">目標 {targets.overall}</span>}
          </p>
          <dl className="mt-2 grid grid-cols-3 gap-1 text-center">
            {(["speaking", "listening", "manner"] as const).map((k) => (
              <div key={k} className="rounded-lg bg-background py-1.5">
                <dt className="text-[11px] text-muted">{SKILL_LABEL[k]}</dt>
                <dd className="font-semibold">{latest?.[k] ?? "—"}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted">
            {examDate ? `受験日まで ${daysLeftLabel(today, examDate)}` : "受験日は未設定"}
            {!latest && "・模擬テストはまだ受けていません"}
          </p>
        </div>
      )}
    </HomeCard>
  );
}
