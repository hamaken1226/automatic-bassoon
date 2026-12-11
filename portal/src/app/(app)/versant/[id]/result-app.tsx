"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { dangerButton } from "@/components/ui/styles";
import { formatDateTime } from "@/lib/date";
import { getSupabase } from "@/lib/supabase/client";
import { cefrOf, PARTS, type PartId } from "@/lib/versant/format";
import { normalizeWords } from "@/lib/versant/scoring";
import { DEFAULT_VERSANT_TARGETS, loadVersantTargets, type VersantItemRow, type VersantTargets, type VersantTest } from "@/lib/versant/store";
import { ErrorNote } from "../../study/shared";
import { GseBars } from "../shared";

function promptText(it: VersantItemRow): React.ReactNode {
  const p = it.prompt;
  if (p.lines)
    return (
      <>
        {p.lines.map((l, i) => (
          <span key={i} className="block">
            <span className="text-muted">{l.speaker}:</span> {l.text}
          </span>
        ))}
        <span className="block font-semibold">Q. {p.question}</span>
      </>
    );
  if (p.sentence) return p.sentence;
  if (p.passage && p.question) return <span className="font-semibold">Q. {p.question}</span>;
  if (p.passage) return p.passage;
  return p.question;
}

/** 復唱: お手本の語のうち、言えていない語に印を付ける */
function RepeatDiff({ expected, missed }: { expected: string; missed: string[] }) {
  const set = new Set(missed);
  return (
    <span>
      {expected.split(/\s+/).map((w, i) => {
        const n = normalizeWords(w)[0];
        return (
          <span key={i} className={n && set.has(n) ? "rounded bg-danger/15 text-danger underline decoration-dotted" : ""}>
            {w}{" "}
          </span>
        );
      })}
    </span>
  );
}

export function ResultApp() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sb = getSupabase();
  const [test, setTest] = useState<VersantTest | null | undefined>(undefined);
  const [items, setItems] = useState<VersantItemRow[]>([]);
  const [targets, setTargets] = useState<VersantTargets>(DEFAULT_VERSANT_TARGETS);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      sb.from("versant_tests").select("*").eq("id", id).maybeSingle(),
      sb.from("versant_items").select("*").eq("test_id", id).order("part").order("seq"),
      loadVersantTargets(sb),
    ])
      .then(([t, i, tg]) => {
        const failed = t.error ?? i.error;
        if (failed) return setError(failed.message);
        setTest(t.data as VersantTest | null);
        setItems(i.data as VersantItemRow[]);
        setTargets(tg);
      })
      .catch((e: Error) => setError(e.message));
  }, [sb, id]);

  const remove = async () => {
    if (!test || !window.confirm("この模擬テストの記録を削除しますか？")) return;
    const { error } = await sb.from("versant_tests").delete().eq("id", test.id);
    if (error) return setError(error.message);
    router.push("/versant");
  };

  const back = (
    <Link href="/versant" className="mb-2 inline-flex items-center gap-1 text-sm text-accent">
      <ChevronLeft className="size-4" aria-hidden />
      Versant
    </Link>
  );
  if (test === undefined)
    return (
      <>
        {back}
        <ErrorNote error={error} />
        <p className="text-sm text-muted">読み込み中…</p>
      </>
    );
  if (test === null)
    return (
      <>
        {back}
        <p className="text-sm text-muted">この記録は見つかりませんでした</p>
      </>
    );

  const fb = test.feedback;
  const partOrder: PartId[] = ["S", "A", "B", "C", "D", "E", "F"];

  return (
    <>
      {back}
      <PageHeader
        title={test.mode === "full" ? "模擬テストの結果" : `${test.part === "S" ? "スピーチサンプル" : `Part ${test.part}`}の練習の結果`}
        description={formatDateTime(test.started_at)}
      />
      <ErrorNote error={error} />

      {test.mode === "full" && test.overall !== null && (
        <section aria-label="スコア" className="mb-4 rounded-xl border border-border bg-card p-4">
          <p className="mb-3">
            <span className="text-xs text-muted">総合（目安）</span>
            <span className="ml-2 text-4xl font-bold">{test.overall}</span>
            <span className="ml-2 text-sm text-muted">
              CEFR {cefrOf(test.overall).level}・{cefrOf(test.overall).label}
            </span>
          </p>
          <GseBars scores={test} targets={targets} />
          <p className="mt-3 text-xs text-muted">
            ※ 公式の採点方式は公開されていないため、パートごとの正答率と話す速さ・間・反応の早さから計算した目安です。発音そのものは評価していません（復唱が正しく聞き取られたかで代用）。
          </p>
        </section>
      )}

      {fb.summary && (
        <section aria-label="フィードバック" className="mb-4 rounded-xl border border-border bg-card p-4 text-sm">
          <h2 className="mb-2 font-semibold">フィードバック</h2>
          <p className="whitespace-pre-wrap">{fb.summary}</p>
          {(["speaking", "listening", "manner"] as const).map((k) =>
            fb[k]?.length ? (
              <div key={k} className="mt-3">
                <h3 className="text-xs font-semibold text-muted">{{ speaking: "スピーキング", listening: "リスニング", manner: "話法能力" }[k]}のレベルアップに向けたアドバイス</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {fb[k]!.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          {fb.nextFocus && (
            <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-accent">
              <span className="font-semibold">次の練習: </span>
              {fb.nextFocus}
            </p>
          )}
        </section>
      )}

      <section aria-label="話し方" className="mb-4 grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
        {[
          ["話す速さ", test.metrics.wpm != null ? `${test.metrics.wpm} 語/分` : "—"],
          ["話し始めるまで", test.metrics.latency != null ? `平均 ${test.metrics.latency}秒` : "—"],
          ["1秒以上の間", `${test.metrics.longPauses ?? 0}回`],
          ["答えられなかった問題", `${test.metrics.noResponses ?? 0}問`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-3">
            <p className="text-xs text-muted">{label}</p>
            <p className="font-semibold">{value}</p>
          </div>
        ))}
      </section>

      {partOrder
        .filter((p) => items.some((i) => i.part === p))
        .map((p) => {
          const f = PARTS.find((x) => x.id === p)!;
          const list = items.filter((i) => i.part === p);
          const r = test.part_scores[p];
          return (
            <details key={p} aria-label={f.title} className="group mb-3 rounded-xl border border-border bg-card" open={test.mode === "part"}>
              <summary className="flex cursor-pointer items-baseline justify-between gap-2 px-3 py-3 text-sm font-semibold">
                <span>
                  {p === "S" ? "Speech sample" : `Part ${p}`}・{f.name}
                  <span className="ml-2 text-xs font-normal text-muted">{list.length}問</span>
                </span>
                {r && (
                  <span className="text-muted">
                    {Math.round(r.content * 100)}%{r.fluency !== null && `・流暢さ ${Math.round(r.fluency * 100)}%`}
                  </span>
                )}
              </summary>
              <ol className="border-t border-border">
                {list.map((it) => (
                  <li key={it.id} className="border-b border-border px-3 py-3 text-sm last:border-b-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        {it.prompt.passage && it.prompt.question && (it.prompt.passageNo ?? 0) > 0 && list.findIndex((x) => x.prompt.passageNo === it.prompt.passageNo) === list.indexOf(it) && (
                          <details className="text-xs text-muted">
                            <summary className="cursor-pointer">ストーリー {it.prompt.passageNo} を見る</summary>
                            <p className="mt-1">{it.prompt.passage}</p>
                          </details>
                        )}
                        <p className="break-words">
                          <span className="mr-1 text-xs text-muted">{it.seq}.</span>
                          {p === "B" && it.feedback.missed ? <RepeatDiff expected={it.prompt.sentence ?? ""} missed={it.feedback.missed} /> : promptText(it)}
                        </p>
                        <p className="break-words">
                          <span className="mr-1 text-xs text-muted">あなた:</span>
                          {it.metrics.noResponse ? <span className="text-muted">（時間内に話し始めませんでした）</span> : it.transcript || <span className="text-muted">（聞き取れませんでした）</span>}
                        </p>
                        {it.feedback.comment && <p className="text-muted">{it.feedback.comment}</p>}
                        {it.feedback.correction && (
                          <p className="break-words">
                            <span className="mr-1 text-xs text-muted">より自然に:</span>
                            {it.feedback.correction}
                          </p>
                        )}
                        {it.feedback.modelAnswer && (
                          <details>
                            <summary className="cursor-pointer text-xs text-accent">{["A", "C", "D"].includes(p) ? "正解" : "お手本"}を見る</summary>
                            <p className="mt-1 break-words">{it.feedback.modelAnswer}</p>
                          </details>
                        )}
                        {(it.metrics.wpm != null || it.metrics.latency != null) && (
                          <p className="text-xs text-muted">
                            {it.metrics.latency != null && `話し始め ${it.metrics.latency}秒`}
                            {it.metrics.wpm != null && `・${it.metrics.wpm} 語/分`}
                            {(it.metrics.longPauses ?? 0) > 0 && `・1秒以上の間 ${it.metrics.longPauses}回`}
                          </p>
                        )}
                      </div>
                      {it.score !== null && (
                        <span className={`shrink-0 font-bold tabular-nums ${it.score >= 0.8 ? "text-accent" : it.score < 0.5 ? "text-danger" : ""}`}>
                          {Math.round(it.score * 100)}%
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          );
        })}
      <p className="mb-3 text-xs text-muted">パートを開くと、1問ずつの問題・あなたの回答・フィードバックが見られます</p>

      <button type="button" onClick={remove} className={`${dangerButton} mt-2`}>
        この記録を削除
      </button>
    </>
  );
}
