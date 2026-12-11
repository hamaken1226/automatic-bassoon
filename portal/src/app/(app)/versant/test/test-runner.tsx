"use client";

import { Headphones, Loader2, Mic, Square } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { primaryButton, secondaryButton } from "@/components/ui/styles";
import { getSupabase } from "@/lib/supabase/client";
import { beep, fetchSpeech, generatePart, playSegments, recordAnswer, TIME_SCALE, transcribeAnswer } from "@/lib/versant/client";
import { PARTS, partFormat, SCORED_PARTS, type PartId } from "@/lib/versant/format";
import type { ItemScore, TestItem } from "@/lib/versant/items";
import { fluencyScore, skillScores, speechMetrics, type PartResult } from "@/lib/versant/scoring";
import { ensureVersantSeed } from "@/lib/versant/store";
import { ErrorNote } from "../../study/shared";

type Transcript = { text: string; words: { word: string; start: number; end: number }[] };
type AnswerSlot = { noResponse: boolean; transcript: Promise<Transcript> };

/** 話し終わったとみなす沈黙の長さ（null は制限時間まで録音し、「回答を終える」で終われる） */
const SILENCE_END: Record<PartId, number | null> = { S: null, A: 2.5, B: 2, C: 2.5, D: 2.5, E: null, F: null };

const keyOf = (it: { part: PartId; seq: number }) => `${it.part}-${it.seq}`;

export function TestRunner() {
  const router = useRouter();
  const params = useSearchParams();
  const sb = getSupabase();
  const requested = params.get("part") as PartId | null;
  const mode: "full" | "part" = requested && PARTS.some((p) => p.id === requested) ? "part" : "full";
  const parts: PartId[] = mode === "part" ? [requested!] : ["S", ...SCORED_PARTS];

  const [items, setItems] = useState<Partial<Record<PartId, TestItem[]>>>({});
  const [genError, setGenError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"setup" | "intro" | "item" | "scoring" | "error">("setup");
  const [micReady, setMicReady] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [toAttendance, setToAttendance] = useState(true);
  const [current, setCurrent] = useState<{ part: PartId; index: number; total: number; step: "intro-audio" | "listening" | "recording" | "next" } | null>(null);
  const [tick, setTick] = useState({ elapsed: 0, level: 0, speaking: false, voiced: false });
  const [scoringStep, setScoringStep] = useState("");
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const itemsRef = useRef(items);
  const speechCache = useRef(new Map<string, Promise<string>>());
  const answers = useRef(new Map<string, AnswerSlot>());
  const continueRef = useRef<(() => void) | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const abortedRef = useRef(false);
  const startedAt = useRef<Date | null>(null);
  itemsRef.current = items;

  // ---- 問題を作る（全パートを並行して） ----
  useEffect(() => {
    let cancelled = false;
    for (const p of parts) {
      generatePart(p)
        .then((list) => !cancelled && setItems((prev) => ({ ...prev, [p]: list })))
        .catch((e: Error) => !cancelled && setGenError(e.message));
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- 後片付け（マイクを止める・URLを解放する） ----
  useEffect(() => {
    const cache = speechCache.current;
    return () => {
      abortedRef.current = true;
      stopRef.current?.();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      ctxRef.current?.close().catch(() => {});
      for (const p of cache.values()) p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
    };
  }, []);

  // ---- マイクの確認 ----
  const checkMic = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const loop = () => {
        if (abortedRef.current || phaseRef.current !== "setup") return;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        setMicLevel(Math.sqrt(sum / buf.length));
        requestAnimationFrame(loop);
      };
      loop();
      setMicReady(true);
    } catch {
      setError("マイクを使えませんでした。ブラウザの設定でマイクを許可してください。");
    }
  };
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const speechUrls = useCallback((item: TestItem, which: "intro" | "segments") => {
    const segs = which === "intro" ? item.intro : item.segments;
    return Promise.all(
      segs.map((s, i) => {
        const k = `${keyOf(item)}-${which}-${i}`;
        let p = speechCache.current.get(k);
        if (!p) {
          p = fetchSpeech(s);
          speechCache.current.set(k, p);
        }
        return p;
      }),
    );
  }, []);

  const waitItems = async (p: PartId): Promise<TestItem[]> => {
    for (;;) {
      if (abortedRef.current) throw new Error("aborted");
      const list = itemsRef.current[p];
      if (list) return list;
      await new Promise((r) => setTimeout(r, 300));
    }
  };

  // ---- テストを進める ----
  const run = async () => {
    const ctx = ctxRef.current!;
    await ctx.resume();
    audioRef.current ??= new Audio();
    startedAt.current = new Date();
    for (const p of parts) {
      const list = await waitItems(p);
      // パートの説明（「始める」を押すまで待つ）
      setCurrent({ part: p, index: 0, total: list.length, step: "intro-audio" });
      setPhase("intro");
      // 最初の数問の音声を先に用意しておく
      list.slice(0, 3).forEach((it) => {
        speechUrls(it, "intro");
        speechUrls(it, "segments");
      });
      await new Promise<void>((resolve) => (continueRef.current = resolve));
      setPhase("item");
      for (const [i, item] of list.entries()) {
        if (abortedRef.current) return;
        const f = partFormat(p);
        // 次の問題の音声を先に取りに行く
        list.slice(i + 1, i + 3).forEach((it) => {
          speechUrls(it, "intro");
          speechUrls(it, "segments");
        });
        if (item.intro.length > 0) {
          setCurrent({ part: p, index: i, total: list.length, step: "intro-audio" });
          await playSegments(audioRef.current!, await speechUrls(item, "intro"));
          await new Promise((r) => setTimeout(r, 800 * TIME_SCALE));
        }
        setCurrent({ part: p, index: i, total: list.length, step: "listening" });
        await playSegments(audioRef.current!, await speechUrls(item, "segments"));
        await beep(ctx);
        setCurrent({ part: p, index: i, total: list.length, step: "recording" });
        let voiced = false;
        const rec = recordAnswer(streamRef.current!, ctx, {
          responseSec: f.responseSec,
          startLimitSec: f.startLimitSec,
          silenceEndSec: SILENCE_END[p],
          onTick: (t) => {
            voiced ||= t.speaking;
            setTick({ ...t, voiced });
          },
        });
        stopRef.current = rec.stop;
        const result = await rec.done;
        stopRef.current = null;
        answers.current.set(keyOf(item), {
          noResponse: result.noResponse,
          // 文字起こしは裏で進めておく
          transcript: result.noResponse ? Promise.resolve({ text: "", words: [] }) : transcribeAnswer(result.blob, result.mime),
        });
        setCurrent({ part: p, index: i, total: list.length, step: "next" });
        await new Promise((r) => setTimeout(r, 600 * TIME_SCALE));
      }
    }
    await score();
  };

  // ---- 採点して保存する ----
  const score = async () => {
    setPhase("scoring");
    setError(null);
    try {
      setScoringStep("文字起こしを待っています");
      const all = parts.flatMap((p) => itemsRef.current[p] ?? []);
      const transcripts = new Map<string, Transcript>();
      for (const it of all) {
        const slot = answers.current.get(keyOf(it));
        transcripts.set(keyOf(it), slot ? await slot.transcript : { text: "", words: [] });
      }

      setScoringStep("採点しています");
      const scores = new Map<string, ItemScore>();
      await Promise.all(
        parts.map(async (p) => {
          const list = itemsRef.current[p] ?? [];
          const res = await fetch("/api/versant/score", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              part: p,
              items: list.map((item) => ({ item, transcript: transcripts.get(keyOf(item))!.text, noResponse: answers.current.get(keyOf(item))?.noResponse ?? true })),
            }),
          });
          if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "採点できませんでした");
          const body = (await res.json()) as { scores: ItemScore[] };
          list.forEach((item, i) => scores.set(keyOf(item), body.scores[i]));
        }),
      );

      // 話し方の数値と、パートごとの結果
      const metricsOf = new Map(all.map((it) => [keyOf(it), speechMetrics(transcripts.get(keyOf(it))!.words)]));
      const partResults: Partial<Record<PartId, PartResult>> = {};
      for (const p of parts) {
        if (p === "S") continue;
        const list = itemsRef.current[p] ?? [];
        const content = list.reduce((s, it) => s + (scores.get(keyOf(it))?.score ?? 0), 0) / Math.max(1, list.length);
        const fl = ["B", "E", "F"].includes(p)
          ? list.reduce((s, it) => s + fluencyScore(metricsOf.get(keyOf(it))!, partFormat(p).startLimitSec), 0) / Math.max(1, list.length)
          : null;
        partResults[p] = { content: Math.round(content * 1000) / 1000, fluency: fl === null ? null : Math.round(fl * 1000) / 1000 };
      }
      const skill = mode === "full" ? skillScores(partResults) : null;
      const spoken = all.filter((it) => (metricsOf.get(keyOf(it))?.words ?? 0) > 0 && ["B", "E", "F", "S"].includes(it.part));
      const avg = (xs: (number | null)[]) => {
        const v = xs.filter((x): x is number => typeof x === "number");
        return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
      };
      const summaryMetrics = {
        wpm: avg(spoken.map((it) => metricsOf.get(keyOf(it))!.wpm)),
        latency: avg(all.map((it) => metricsOf.get(keyOf(it))!.latency)),
        longPauses: spoken.reduce((s, it) => s + metricsOf.get(keyOf(it))!.longPauses, 0),
        noResponses: all.filter((it) => answers.current.get(keyOf(it))?.noResponse).length,
      };

      // 全体のフィードバック（失敗しても結果は保存する）
      setScoringStep("フィードバックを書いています");
      let feedback = {};
      try {
        const res = await fetch("/api/versant/report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            scores: skill,
            parts: partResults,
            metrics: summaryMetrics,
            samples: all
              .filter((it) => ["B", "E", "F"].includes(it.part))
              .map((it) => ({ part: it.part, expected: it.expected.sentence ?? it.prompt.question ?? it.prompt.passage, said: transcripts.get(keyOf(it))!.text, comment: scores.get(keyOf(it))?.comment })),
          }),
        });
        if (res.ok) feedback = await res.json();
      } catch {
        // フィードバックなしで保存する
      }

      setScoringStep("保存しています");
      const finished = new Date();
      const { data: test, error: testError } = await sb
        .from("versant_tests")
        .insert({
          mode,
          part: mode === "part" ? parts[0] : null,
          status: "scored",
          started_at: startedAt.current!.toISOString(),
          finished_at: finished.toISOString(),
          overall: skill?.overall ?? null,
          speaking: skill?.speaking ?? null,
          listening: skill?.listening ?? null,
          manner: skill?.manner ?? null,
          part_scores: partResults,
          metrics: summaryMetrics,
          feedback,
        })
        .select("id")
        .single();
      if (testError) throw new Error(testError.message);
      const testId = (test as { id: string }).id;
      const rows = all.map((it) => {
        const s = scores.get(keyOf(it));
        const m = metricsOf.get(keyOf(it))!;
        const { score: itemScore, ...fb } = s ?? { score: null, comment: "" };
        return {
          test_id: testId,
          part: it.part,
          seq: it.seq,
          prompt: it.prompt,
          expected: it.expected,
          transcript: transcripts.get(keyOf(it))!.text,
          metrics: {
            ...m,
            noResponse: answers.current.get(keyOf(it))?.noResponse ?? true,
            fluency: ["B", "E", "F"].includes(it.part) ? fluencyScore(m, partFormat(it.part).startLimitSec) : null,
          },
          score: itemScore,
          feedback: fb,
        };
      });
      const { error: itemsError } = await sb.from("versant_items").insert(rows);
      if (itemsError) throw new Error(itemsError.message);

      // 勤怠に「勉強 / Versant」として記録
      if (toAttendance) {
        const initiativeId = await ensureVersantSeed(sb);
        const kinds = await sb.from("attendance_kinds").select("id").eq("special", "study").order("sort_order").limit(1);
        const kindId = (kinds.data?.[0] as { id: string } | undefined)?.id;
        if (kindId) {
          const { data: att } = await sb
            .from("attendance_records")
            .insert({
              kind_id: kindId,
              started_at: startedAt.current!.toISOString(),
              ended_at: finished.toISOString(),
              is_running: false,
              initiative_id: initiativeId,
              memo: mode === "full" ? "Versant 模擬テスト（本番通し）" : `Versant ${partFormat(parts[0]).name}の練習`,
            })
            .select("id")
            .single();
          if (att) await sb.from("versant_tests").update({ attendance_record_id: (att as { id: string }).id }).eq("id", testId);
        }
      }
      router.push(`/versant/${testId}`);
    } catch (e) {
      setError((e as Error).message);
      setPhase("error");
    }
  };

  const quit = () => {
    if (phase === "setup" || window.confirm("模擬テストを中断しますか？\nここまでの回答は保存されません。")) {
      abortedRef.current = true;
      stopRef.current?.();
      audioRef.current?.pause();
      router.push("/versant");
    }
  };

  const ready = micReady && !!items[parts[0]] && !genError;
  const loaded = parts.filter((p) => items[p]).length;
  const f = current ? partFormat(current.part) : null;
  const remaining = f ? Math.max(0, Math.ceil(f.responseSec - tick.elapsed)) : 0;

  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-2">
        <PageHeader title={mode === "full" ? "Versant 模擬テスト（本番通し）" : `Versant ${partFormat(parts[0]).name}の練習`} />
        <button type="button" onClick={quit} className={`${secondaryButton} shrink-0`}>
          中断
        </button>
      </div>
      <ErrorNote error={genError ? `問題を作れませんでした: ${genError}` : null} />

      {phase === "setup" && (
        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>問題は毎回新しく作られ、音声は1回しか流れません（本番と同じ）</li>
            <li>音声が終わると「ピッ」と鳴るので、そのあとに答えてください</li>
            <li>静かな場所で、できればマイク付きのイヤホン・ヘッドセットを使ってください</li>
            <li>{mode === "full" ? "全40問＋スピーチサンプルで約20分です" : `${partFormat(parts[0]).count}問です`}</li>
          </ul>
          {!micReady ? (
            <button type="button" onClick={checkMic} className={`${secondaryButton} inline-flex items-center gap-1.5`}>
              <Mic className="size-4" aria-hidden />
              マイクを確認する
            </button>
          ) : (
            <div>
              <p className="mb-1 text-sm">マイクに向かって話してみてください。バーが動けばOKです。</p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10" aria-label="マイクの音量">
                <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.min(100, micLevel * 600)}%` }} />
              </div>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={toAttendance} onChange={(e) => setToAttendance(e.target.checked)} className="size-5 accent-accent" />
            終わったら勤怠に「勉強 / Versant」として記録する
          </label>
          <p className="text-sm text-muted" aria-live="polite">
            {genError ? "" : loaded < parts.length ? `問題を作っています…（${loaded}/${parts.length}パート）` : "問題の準備ができました"}
          </p>
          <ErrorNote error={error} />
          <button
            type="button"
            disabled={!ready}
            onClick={() => {
              setPhase("intro");
              run().catch((e: Error) => {
                if (e.message !== "aborted") {
                  setError(e.message);
                  setPhase("error");
                }
              });
            }}
            className={`${primaryButton} h-12 w-full text-base`}
          >
            {!micReady ? "先にマイクを確認してください" : !items[parts[0]] ? "問題を準備しています…" : "テストを始める"}
          </button>
        </section>
      )}

      {phase === "intro" && current && f && (
        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">{f.title}</h2>
          <p className="text-sm">{f.instructions}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            {f.howTo.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          {f.sample && (
            <div className="rounded-lg bg-background p-3 text-sm">
              <p className="text-xs text-muted">例</p>
              <p>聞こえる: {f.sample.hear}</p>
              <p>答える: {f.sample.say}</p>
            </div>
          )}
          <button type="button" onClick={() => continueRef.current?.()} className={`${primaryButton} h-12 w-full text-base`}>
            {f.name}を始める（{current.total}問）
          </button>
        </section>
      )}

      {phase === "item" && current && f && (
        <section className="rounded-xl border border-border bg-card p-5" aria-live="polite">
          <p className="text-sm text-muted">
            {f.title}・{current.index + 1} / {current.total}
          </p>
          <div className="mt-6 flex flex-col items-center gap-3 py-6 text-center">
            {current.step === "intro-audio" || current.step === "listening" ? (
              <>
                <Headphones className="size-12 animate-pulse text-accent" aria-hidden />
                <p className="text-lg font-semibold">{current.step === "intro-audio" ? "ストーリーを聞いてください" : "聞いてください"}</p>
              </>
            ) : current.step === "recording" ? (
              <>
                <Mic className={`size-12 ${tick.speaking ? "text-accent" : "text-muted"}`} aria-hidden />
                <p className="text-lg font-semibold">話してください</p>
                <p className="text-3xl font-bold tabular-nums">{remaining}秒</p>
                {!tick.voiced && f.startLimitSec !== null && (
                  <p className="text-sm text-muted">あと{Math.max(0, Math.ceil(f.startLimitSec - tick.elapsed))}秒以内に話し始めてください</p>
                )}
                <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div className="h-full bg-accent" style={{ width: `${Math.min(100, tick.level * 600)}%` }} />
                </div>
                {SILENCE_END[current.part] === null && (
                  <button type="button" onClick={() => stopRef.current?.()} className={`${secondaryButton} mt-2 inline-flex items-center gap-1.5`}>
                    <Square className="size-4" aria-hidden />
                    回答を終える
                  </button>
                )}
              </>
            ) : (
              <Loader2 className="size-8 animate-spin text-muted" aria-hidden />
            )}
          </div>
        </section>
      )}

      {phase === "scoring" && (
        <section className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card p-10 text-center" aria-live="polite">
          <Loader2 className="size-10 animate-spin text-accent" aria-hidden />
          <p className="font-semibold">採点中…</p>
          <p className="text-sm text-muted">{scoringStep}</p>
        </section>
      )}

      {phase === "error" && (
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <ErrorNote error={error} />
          {answers.current.size > 0 && (
            <button type="button" onClick={() => score()} className={primaryButton}>
              もう一度採点する
            </button>
          )}
        </section>
      )}
    </>
  );
}
