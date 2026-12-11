"use client";

import { ChevronRight, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LineChart } from "@/components/line-chart";
import { PageHeader } from "@/components/page-header";
import { formatDateShort, formatDateTime } from "@/lib/date";
import { getSupabase } from "@/lib/supabase/client";
import { useToday } from "@/lib/use-today";
import { cefrOf, PARTS, SCORED_PARTS, SKILL_LABEL, type PartId } from "@/lib/versant/format";
import { DEFAULT_VERSANT_TARGETS, ensureVersantSeed, loadVersantTargets, type VersantTargets, type VersantTest } from "@/lib/versant/store";
import { daysLeftLabel, ErrorNote } from "../study/shared";
import { GseBars } from "./shared";

const SERIES: { key: "overall" | "speaking" | "listening" | "manner"; color: string }[] = [
  { key: "overall", color: "var(--accent)" },
  { key: "speaking", color: "var(--series-1)" },
  { key: "listening", color: "var(--series-2)" },
  { key: "manner", color: "var(--series-3)" },
];

export function VersantApp() {
  const sb = getSupabase();
  const today = useToday();
  const [tests, setTests] = useState<VersantTest[] | null>(null);
  const [targets, setTargets] = useState<VersantTargets>(DEFAULT_VERSANT_TARGETS);
  const [examDate, setExamDate] = useState<{ id: string; date: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const id = await ensureVersantSeed(sb);
      const [t, tg, ini] = await Promise.all([
        sb.from("versant_tests").select("*").eq("status", "scored").order("started_at", { ascending: false }),
        loadVersantTargets(sb),
        id ? sb.from("initiatives").select("id, exam_date").eq("id", id).single() : Promise.resolve({ data: null, error: null }),
      ]);
      if (t.error) return setError(t.error.message);
      setTests(t.data as VersantTest[]);
      setTargets(tg);
      const row = ini.data as { id: string; exam_date: string | null } | null;
      if (row) setExamDate({ id: row.id, date: row.exam_date });
    })().catch((e: Error) => setError(e.message));
  }, [sb]);

  const full = (tests ?? []).filter((t) => t.mode === "full" && t.overall !== null);
  const latest = full[0];
  // パートごとの直近の結果（本番通し・パート練習の両方から）
  const partLatest = (p: PartId) => (tests ?? []).find((t) => t.part_scores[p]);

  return (
    <>
      <PageHeader title="Versant" description="Speaking & Listening Test の模擬テスト" />
      <ErrorNote error={error} />

      <section aria-label="模擬テストを受ける" className="mb-5 rounded-xl border border-border bg-card p-4">
        <Link href="/versant/test" className="flex h-14 items-center justify-center gap-2 rounded-xl bg-accent text-lg font-bold text-accent-foreground">
          <Play className="size-5" fill="currentColor" aria-hidden />
          本番通しで受ける（約20分）
        </Link>
        <p className="mt-4 mb-2 text-xs font-semibold text-muted">パート別に練習する</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PARTS.map((p) => {
            const last = p.id !== "S" ? partLatest(p.id)?.part_scores[p.id] : undefined;
            return (
              <Link key={p.id} href={`/versant/test?part=${p.id}`} className="rounded-lg border border-border px-3 py-2 text-sm hover:border-accent">
                <span className="block font-semibold">{p.id === "S" ? "Speech" : `Part ${p.id}`}</span>
                <span className="block text-xs text-muted">
                  {p.name}・{p.count}問
                </span>
                {last && <span className="mt-0.5 block text-xs">直近 {Math.round(last.content * 100)}%</span>}
              </Link>
            );
          })}
        </div>
      </section>

      <div className="mb-5 grid gap-4 md:grid-cols-[1fr_16rem]">
        <section aria-label="直近のスコア" className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">直近のスコア（目安）</h2>
            {latest && <span className="text-xs text-muted">{formatDateTime(latest.started_at)}</span>}
          </div>
          {latest ? (
            <>
              <p className="mb-3">
                <span className="text-4xl font-bold">{latest.overall}</span>
                <span className="ml-2 text-sm text-muted">
                  CEFR {cefrOf(latest.overall!).level}・{cefrOf(latest.overall!).label}
                </span>
              </p>
              <GseBars scores={latest} targets={targets} />
              <Link href={`/versant/${latest.id}`} className="mt-3 inline-flex items-center gap-1 text-sm text-accent">
                結果とフィードバックを見る
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </>
          ) : (
            <p className="text-sm text-muted">本番通しの模擬テストを受けると、ここにスコアが出ます</p>
          )}
        </section>
        <section aria-label="受験日" className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted">受験日</p>
          {examDate?.date && today ? (
            <>
              <p className="text-3xl font-bold">{daysLeftLabel(today, examDate.date)}</p>
              <p className="text-sm text-muted">{formatDateShort(examDate.date, today)}</p>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">未設定</p>
          )}
          {examDate && (
            <Link href={`/study/${examDate.id}`} className="mt-2 inline-block text-xs text-accent underline">
              受験日を設定・変更
            </Link>
          )}
          <p className="mt-3 text-xs text-muted">
            目標: {Object.values(targets).some((v) => v != null) ? `総合 ${targets.overall ?? "—"}` : "未設定"}
            <Link href="/settings#versant" className="ml-2 text-accent underline">
              設定
            </Link>
          </p>
        </section>
      </div>

      <section aria-label="スコアの推移" className="mb-5 rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold">スコアの推移（本番通し）</h2>
        {today && (
          <LineChart
            series={SERIES.map((s) => ({
              name: SKILL_LABEL[s.key],
              color: s.color,
              points: [...full].reverse().map((t) => ({ date: t.started_at.slice(0, 10), value: t[s.key]!, order: t.started_at })),
            }))}
            min={10}
            max={90}
            ticks={[10, 30, 50, 70, 90]}
            reference={targets.overall != null ? { value: targets.overall, label: `総合の目標 ${targets.overall}` } : undefined}
            today={today}
            emptyText="本番通しの記録はまだありません"
          />
        )}
      </section>

      <section aria-label="パート別の正答率" className="mb-5 rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold">パート別（直近）</h2>
        <ul className="space-y-1.5">
          {SCORED_PARTS.map((p) => {
            const t = partLatest(p);
            const r = t?.part_scores[p];
            const f = PARTS.find((x) => x.id === p)!;
            return (
              <li key={p} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-2 text-sm">
                <span className="truncate">
                  Part {p} <span className="text-xs text-muted">{f.name}</span>
                </span>
                <span className="h-2.5 rounded-full bg-black/5 dark:bg-white/10">
                  {r && <span className="block h-full rounded-full bg-[var(--series-1)]" style={{ width: `${Math.max(2, r.content * 100)}%` }} />}
                </span>
                <span className="text-right tabular-nums">{r ? `${Math.round(r.content * 100)}%` : "—"}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="履歴">
        <h2 className="mb-1.5 text-sm font-semibold text-muted">履歴</h2>
        {tests === null ? (
          <p className="text-sm text-muted">読み込み中…</p>
        ) : tests.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted">まだ受けていません</p>
        ) : (
          <ul className="rounded-xl border border-border bg-card">
            {tests.map((t) => (
              <li key={t.id} className="border-b border-border last:border-b-0">
                <Link href={`/versant/${t.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-sm">{formatDateTime(t.started_at)}</span>
                    <span className="block text-xs text-muted">
                      {t.mode === "full" ? "本番通し" : `${t.part === "S" ? "スピーチサンプル" : `Part ${t.part}`}の練習`}
                      {t.feedback.nextFocus && `・${t.feedback.nextFocus}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {t.mode === "full" && t.overall !== null ? (
                      <span className="text-xl font-bold">{t.overall}</span>
                    ) : t.part && t.part_scores[t.part] ? (
                      <span className="text-lg font-semibold">{Math.round(t.part_scores[t.part]!.content * 100)}%</span>
                    ) : (
                      <span className="text-sm text-muted">—</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-6 text-sm">
        <Link href="/ielts" className="text-accent underline">
          IELTSの記録（以前の記録）
        </Link>
      </p>
    </>
  );
}
