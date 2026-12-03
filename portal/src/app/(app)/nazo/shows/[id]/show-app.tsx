"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ExternalLink, Eye, EyeOff, Pencil, Plus, Sparkles, Sprout } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/ui/modal";
import { dangerButton, iconButton, inputClass, labelClass, primaryButton, secondaryButton } from "@/components/ui/styles";
import { formatDateShort, todayJst } from "@/lib/date";
import { circled, STEP_KIND_CLASS, STEP_KIND_LABEL, STEP_KINDS } from "@/lib/nazo-steps";
import { getSupabase } from "@/lib/supabase/client";
import type { NazoForeshadow, NazoGimmick, NazoPerformance, NazoStep, NazoStepKind } from "@/lib/types";
import { FORMAT_LABEL, PerformanceEditor, RESULT_LABEL, Stars } from "../../performances-tab";
import { ErrorNote } from "../../shared";

type Gimmick = Pick<NazoGimmick, "id" | "title">;

function KindBadge({ kind }: { kind: NazoStepKind }) {
  return <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${STEP_KIND_CLASS[kind]}`}>{STEP_KIND_LABEL[kind]}</span>;
}

/** 公演の詳細: 基本情報・流れ（ステップ）・伏線 */
export function ShowApp() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sb = getSupabase();
  const [perf, setPerf] = useState<NazoPerformance | null | undefined>(undefined);
  const [steps, setSteps] = useState<NazoStep[]>([]);
  const [foreshadows, setForeshadows] = useState<NazoForeshadow[]>([]);
  const [gimmicks, setGimmicks] = useState<Gimmick[]>([]);
  const [kindFilter, setKindFilter] = useState<NazoStepKind | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [editingInfo, setEditingInfo] = useState(false);
  const [editingStep, setEditingStep] = useState<NazoStep | "new" | null>(null);
  const [editingForeshadow, setEditingForeshadow] = useState<NazoForeshadow | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, s, f, g] = await Promise.all([
      sb.from("nazo_performances").select("*").eq("id", id).maybeSingle(),
      sb.from("nazo_steps").select("*, nazo_step_gimmicks(gimmick_id)").eq("performance_id", id).order("sort_order").order("created_at"),
      sb.from("nazo_foreshadows").select("*, nazo_foreshadow_steps(step_id, role)").eq("performance_id", id).order("sort_order").order("created_at"),
      sb.from("nazo_gimmicks").select("id, title").order("title"),
    ]);
    const failed = p.error ?? s.error ?? f.error ?? g.error;
    if (failed) return setError(failed.message);
    setPerf(p.data as NazoPerformance | null);
    setSteps(s.data as NazoStep[]);
    setForeshadows(f.data as NazoForeshadow[]);
    setGimmicks(g.data as Gimmick[]);
  }, [sb, id]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const gimmickName = useMemo(() => new Map(gimmicks.map((g) => [g.id, g.title])), [gimmicks]);
  // ステップ番号（1始まり）と伏線番号（①始まり）
  const stepNo = useMemo(() => new Map(steps.map((s, i) => [s.id, i + 1])), [steps]);
  const stepLabel = (stepId: string) => {
    const s = steps.find((x) => x.id === stepId);
    return s ? `${stepNo.get(s.id)}. ${s.title || STEP_KIND_LABEL[s.kind]}` : "（削除されたステップ）";
  };
  /** そのステップで張られた／回収された伏線 */
  const markersOf = (stepId: string) =>
    foreshadows.flatMap((f, i) =>
      f.nazo_foreshadow_steps.filter((l) => l.step_id === stepId).map((l) => ({ no: i + 1, title: f.title, role: l.role })),
    );

  /** 並び替え: 新しい順番で sort_order を振り直す */
  const move = async (index: number, delta: number) => {
    const next = [...steps];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setSteps(next);
    for (const [i, s] of next.entries()) {
      if (s.sort_order !== i) {
        const { error } = await sb.from("nazo_steps").update({ sort_order: i }).eq("id", s.id);
        if (error) return setError(error.message);
      }
    }
    await load();
  };

  const toggle = (stepId: string) => {
    const next = new Set(revealed);
    if (next.has(stepId)) next.delete(stepId);
    else next.add(stepId);
    setRevealed(next);
  };

  const back = (
    <Link href="/nazo?tab=shows" className="mb-2 inline-flex items-center gap-1 text-sm text-accent">
      <ChevronLeft className="size-4" aria-hidden />
      公演の経験
    </Link>
  );

  if (perf === undefined) {
    return (
      <>
        {back}
        <ErrorNote error={error} />
        <p className="text-sm text-muted">読み込み中…</p>
      </>
    );
  }
  if (perf === null) {
    return (
      <>
        {back}
        <p className="text-sm text-muted">この公演の記録は見つかりませんでした</p>
      </>
    );
  }

  const today = todayJst();
  const kindsPresent = STEP_KINDS.filter((k) => steps.some((s) => s.kind === k));
  const shownSteps = steps.filter((s) => !kindFilter || s.kind === kindFilter);

  return (
    <>
      {back}
      <div className="flex items-start justify-between gap-2">
        <PageHeader title={perf.title} description={[perf.organizer, perf.attended_on && formatDateShort(perf.attended_on, today)].filter(Boolean).join("・") || undefined} />
        <button type="button" onClick={() => setEditingInfo(true)} className={`${secondaryButton} inline-flex shrink-0 items-center gap-1.5`}>
          <Pencil className="size-4" aria-hidden />
          編集
        </button>
      </div>
      <ErrorNote error={error} />

      {(perf.format || perf.result || perf.rating || perf.companions || perf.review || perf.links.length > 0) && (
      <section aria-label="基本情報" className="mb-6 rounded-xl border border-border bg-card p-4 text-sm">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
          {perf.format && <span>{FORMAT_LABEL[perf.format]}</span>}
          {perf.result && <span className={perf.result === "success" ? "font-semibold text-accent" : ""}>{RESULT_LABEL[perf.result]}</span>}
          {perf.rating && <Stars rating={perf.rating} />}
          {perf.companions && <span>with {perf.companions}</span>}
        </p>
        {perf.review && <p className="mt-2 whitespace-pre-wrap break-words">{perf.review}</p>}
        {perf.links.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {perf.links.map((url) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-accent underline">
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{url.replace(/^https?:\/\//, "")}</span>
              </a>
            ))}
          </div>
        )}
      </section>
      )}

      <section aria-label="流れ（ステップ）" className="mb-6">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-muted">
            流れ（ステップ）<span className="ml-2 font-normal">{steps.length}</span>
          </h2>
          <button type="button" onClick={() => setEditingStep("new")} className={`${secondaryButton} inline-flex items-center gap-1`}>
            <Plus className="size-4" aria-hidden />
            ステップを追加
          </button>
        </div>
        {kindsPresent.length > 1 && (
          <div className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
            {[null, ...kindsPresent].map((k) => (
              <button
                key={k ?? "all"}
                type="button"
                aria-pressed={kindFilter === k}
                onClick={() => setKindFilter(k)}
                className={`shrink-0 rounded-full border px-3 py-1 text-sm ${kindFilter === k ? "border-accent bg-accent-soft font-semibold text-accent" : "border-border bg-card"}`}
              >
                {k ? STEP_KIND_LABEL[k] : "すべて"}
              </button>
            ))}
          </div>
        )}
        {steps.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted">
            公演の流れを順番に追加していくと、伏線がどこで張られてどこで回収されたかを整理できます
          </p>
        ) : (
          <ol className="relative space-y-2">
            {shownSteps.map((s) => {
              const index = steps.indexOf(s);
              const markers = markersOf(s.id);
              const shown = revealed.has(s.id);
              return (
                <li key={s.id} className="flex gap-2">
                  <span className="mt-3 w-6 shrink-0 text-right text-sm font-semibold text-muted tabular-nums">{index + 1}</span>
                  <div className="min-w-0 flex-1 rounded-xl border border-border bg-card">
                    <div className="flex items-start gap-1">
                      <button type="button" onClick={() => setEditingStep(s)} className="min-w-0 flex-1 p-3 text-left">
                        <span className="flex flex-wrap items-center gap-2">
                          <KindBadge kind={s.kind} />
                          <span className="break-words font-semibold">{s.title || STEP_KIND_LABEL[s.kind]}</span>
                        </span>
                        {s.memo && <span className="mt-1 block whitespace-pre-wrap break-words text-sm">{s.memo}</span>}
                        {s.nazo_step_gimmicks.length > 0 && (
                          <span className="mt-2 flex flex-wrap gap-1">
                            {s.nazo_step_gimmicks.map((l) => (
                              <span key={l.gimmick_id} className="rounded-full bg-black/5 px-2 py-0.5 text-xs dark:bg-white/10">
                                ギミック: {gimmickName.get(l.gimmick_id)}
                              </span>
                            ))}
                          </span>
                        )}
                        {markers.length > 0 && (
                          <span className="mt-2 flex flex-wrap gap-1">
                            {markers.map((m) => (
                              <span
                                key={`${m.no}-${m.role}`}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${m.role === "plant" ? "border-border" : "border-accent text-accent"}`}
                              >
                                {m.role === "plant" ? <Sprout className="size-3" aria-hidden /> : <Sparkles className="size-3" aria-hidden />}
                                伏線{circled(m.no)}を{m.role === "plant" ? "張る" : "回収"}
                                <span className="text-muted">{m.title}</span>
                              </span>
                            ))}
                          </span>
                        )}
                      </button>
                      {!kindFilter && (
                        <span className="flex flex-col p-1">
                          <button type="button" aria-label={`「${s.title || STEP_KIND_LABEL[s.kind]}」を上へ`} disabled={index === 0} onClick={() => move(index, -1)} className={`${iconButton} size-8 disabled:opacity-30`}>
                            <ArrowUp className="size-4" aria-hidden />
                          </button>
                          <button type="button" aria-label={`「${s.title || STEP_KIND_LABEL[s.kind]}」を下へ`} disabled={index === steps.length - 1} onClick={() => move(index, 1)} className={`${iconButton} size-8 disabled:opacity-30`}>
                            <ArrowDown className="size-4" aria-hidden />
                          </button>
                        </span>
                      )}
                    </div>
                    {s.answer && (
                      <div className="border-t border-border px-3 py-2 text-sm">
                        <button type="button" aria-expanded={shown} onClick={() => toggle(s.id)} className="inline-flex items-center gap-1.5 text-accent">
                          {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                          {shown ? "答えを隠す" : "答えを見る"}
                        </button>
                        {shown && <p className="mt-1 whitespace-pre-wrap break-words">{s.answer}</p>}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section aria-label="伏線" className="mb-6">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-muted">
            伏線<span className="ml-2 font-normal">{foreshadows.length}</span>
          </h2>
          <button type="button" onClick={() => setEditingForeshadow("new")} disabled={steps.length === 0} className={`${secondaryButton} inline-flex items-center gap-1`}>
            <Plus className="size-4" aria-hidden />
            伏線を追加
          </button>
        </div>
        {foreshadows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted">
            {steps.length === 0 ? "先にステップを追加してください" : "伏線はまだありません"}
          </p>
        ) : (
          <ul className="space-y-2">
            {foreshadows.map((f, i) => {
              const plants = f.nazo_foreshadow_steps.filter((l) => l.role === "plant").sort((a, b) => (stepNo.get(a.step_id) ?? 0) - (stepNo.get(b.step_id) ?? 0));
              const payoffs = f.nazo_foreshadow_steps.filter((l) => l.role === "payoff").sort((a, b) => (stepNo.get(a.step_id) ?? 0) - (stepNo.get(b.step_id) ?? 0));
              return (
                <li key={f.id}>
                  <button type="button" onClick={() => setEditingForeshadow(f)} className="block w-full rounded-xl border border-border bg-card p-3 text-left hover:border-accent">
                    <span className="font-semibold">
                      伏線{circled(i + 1)} {f.title}
                    </span>
                    {f.memo && <span className="mt-1 block whitespace-pre-wrap break-words text-sm">{f.memo}</span>}
                    <span className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                      <span className="flex items-start gap-1.5">
                        <Sprout className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                        <span>
                          <span className="text-xs text-muted">張られた場所</span>
                          <span className="block">{plants.length > 0 ? plants.map((l) => stepLabel(l.step_id)).join("、") : "未設定"}</span>
                        </span>
                      </span>
                      <span className="flex items-start gap-1.5">
                        <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                        <span>
                          <span className="text-xs text-muted">回収された場所</span>
                          <span className="block">{payoffs.length > 0 ? payoffs.map((l) => stepLabel(l.step_id)).join("、") : "未設定"}</span>
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editingInfo && (
        <PerformanceEditor
          item={perf}
          onClose={() => setEditingInfo(false)}
          onSaved={async () => {
            setEditingInfo(false);
            await load();
          }}
          onDeleted={() => router.push("/nazo?tab=shows")}
        />
      )}
      {editingStep && (
        <StepEditor
          step={editingStep === "new" ? null : editingStep}
          performanceId={perf.id}
          nextOrder={steps.length === 0 ? 0 : Math.max(...steps.map((s) => s.sort_order)) + 1}
          gimmicks={gimmicks}
          onGimmicksChange={setGimmicks}
          onClose={() => setEditingStep(null)}
          onSaved={async () => {
            setEditingStep(null);
            await load();
          }}
        />
      )}
      {editingForeshadow && (
        <ForeshadowEditor
          foreshadow={editingForeshadow === "new" ? null : editingForeshadow}
          performanceId={perf.id}
          nextOrder={foreshadows.length === 0 ? 0 : Math.max(...foreshadows.map((f) => f.sort_order)) + 1}
          steps={steps}
          stepLabel={stepLabel}
          onClose={() => setEditingForeshadow(null)}
          onSaved={async () => {
            setEditingForeshadow(null);
            await load();
          }}
        />
      )}
    </>
  );
}

function StepEditor({
  step,
  performanceId,
  nextOrder,
  gimmicks,
  onGimmicksChange,
  onClose,
  onSaved,
}: {
  step: NazoStep | null;
  performanceId: string;
  nextOrder: number;
  gimmicks: Gimmick[];
  onGimmicksChange: (g: Gimmick[]) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const sb = getSupabase();
  const [kind, setKind] = useState<NazoStepKind>(step?.kind ?? "small");
  const [title, setTitle] = useState(step?.title ?? "");
  const [memo, setMemo] = useState(step?.memo ?? "");
  const [answer, setAnswer] = useState(step?.answer ?? "");
  const [gimmickIds, setGimmickIds] = useState<string[]>(step?.nazo_step_gimmicks.map((l) => l.gimmick_id) ?? []);
  const [newGimmick, setNewGimmick] = useState("");
  const [error, setError] = useState<string | null>(null);

  const addGimmick = async () => {
    const name = newGimmick.trim();
    if (!name) return;
    const existing = gimmicks.find((g) => g.title === name);
    if (existing) {
      if (!gimmickIds.includes(existing.id)) setGimmickIds([...gimmickIds, existing.id]);
    } else {
      // ギミックタブにも新しい項目として追加される
      const { data, error } = await sb.from("nazo_gimmicks").insert({ title: name }).select("id, title").single();
      if (error) return setError(error.message);
      onGimmicksChange([...gimmicks, data as Gimmick].sort((a, b) => a.title.localeCompare(b.title, "ja")));
      setGimmickIds([...gimmickIds, (data as Gimmick).id]);
    }
    setNewGimmick("");
  };

  const save = async () => {
    const values = { kind, title: title.trim(), memo, answer: answer.trim() || null };
    let id = step?.id;
    if (id) {
      const { error } = await sb.from("nazo_steps").update(values).eq("id", id);
      if (error) return setError(error.message);
      const del = await sb.from("nazo_step_gimmicks").delete().eq("step_id", id);
      if (del.error) return setError(del.error.message);
    } else {
      const { data, error } = await sb.from("nazo_steps").insert({ ...values, performance_id: performanceId, sort_order: nextOrder }).select("id").single();
      if (error) return setError(error.message);
      id = (data as { id: string }).id;
    }
    if (gimmickIds.length > 0) {
      const { error } = await sb.from("nazo_step_gimmicks").insert(gimmickIds.map((gimmick_id) => ({ step_id: id, gimmick_id })));
      if (error) return setError(error.message);
    }
    onSaved();
  };

  const remove = async () => {
    if (!step || !window.confirm(`ステップ「${step.title || STEP_KIND_LABEL[step.kind]}」を削除しますか？\n伏線の「張られた場所・回収された場所」からも外れます。`)) return;
    const { error } = await sb.from("nazo_steps").delete().eq("id", step.id);
    if (error) return setError(error.message);
    onSaved();
  };

  return (
    <Modal
      title={step ? "ステップ" : "ステップを追加"}
      onClose={onClose}
      footer={
        <>
          {step && (
            <button type="button" onClick={remove} className={dangerButton}>
              削除
            </button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={secondaryButton}>
            キャンセル
          </button>
          <button type="button" onClick={save} className={primaryButton}>
            保存
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorNote error={error} />
        <fieldset>
          <legend className={labelClass}>種類</legend>
          <div role="radiogroup" className="flex flex-wrap gap-1.5">
            {STEP_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`rounded-full border px-3 py-1 text-sm ${kind === k ? "border-accent bg-accent text-accent-foreground" : "border-border"}`}
              >
                {STEP_KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className={labelClass}>名前（例: 小謎3、地図の謎）</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={STEP_KIND_LABEL[kind]} className={inputClass} />
        </label>
        <label className="block">
          <span className={labelClass}>内容メモ</span>
          <textarea value={memo} onChange={(e) => setMemo(e.target.value)} className={`${inputClass} [field-sizing:content] min-h-20`} />
        </label>
        <label className="block">
          <span className={labelClass}>答え（任意。普段は隠して表示）</span>
          <input value={answer} onChange={(e) => setAnswer(e.target.value)} className={inputClass} />
        </label>
        <fieldset>
          <legend className={labelClass}>使われたギミック（ギミックタブとつながります）</legend>
          <div className="flex flex-wrap gap-1.5">
            {gimmicks.map((g) => {
              const on = gimmickIds.includes(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setGimmickIds(on ? gimmickIds.filter((x) => x !== g.id) : [...gimmickIds, g.id])}
                  className={`rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-accent text-accent-foreground" : "border-border"}`}
                >
                  {g.title}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              aria-label="新しいギミック"
              placeholder="新しいギミックを作って付ける"
              value={newGimmick}
              onChange={(e) => setNewGimmick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  addGimmick();
                }
              }}
              className={`${inputClass} py-1.5`}
            />
            <button type="button" onClick={addGimmick} disabled={!newGimmick.trim()} className={`${secondaryButton} shrink-0`}>
              追加
            </button>
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}

function ForeshadowEditor({
  foreshadow,
  performanceId,
  nextOrder,
  steps,
  stepLabel,
  onClose,
  onSaved,
}: {
  foreshadow: NazoForeshadow | null;
  performanceId: string;
  nextOrder: number;
  steps: NazoStep[];
  stepLabel: (id: string) => string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const sb = getSupabase();
  const links = foreshadow?.nazo_foreshadow_steps ?? [];
  const [title, setTitle] = useState(foreshadow?.title ?? "");
  const [memo, setMemo] = useState(foreshadow?.memo ?? "");
  const [plants, setPlants] = useState<string[]>(links.filter((l) => l.role === "plant").map((l) => l.step_id));
  const [payoffs, setPayoffs] = useState<string[]>(links.filter((l) => l.role === "payoff").map((l) => l.step_id));
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!title.trim()) return setError("何が伏線だったかを入力してください");
    const values = { title: title.trim(), memo };
    let id = foreshadow?.id;
    if (id) {
      const { error } = await sb.from("nazo_foreshadows").update(values).eq("id", id);
      if (error) return setError(error.message);
      const del = await sb.from("nazo_foreshadow_steps").delete().eq("foreshadow_id", id);
      if (del.error) return setError(del.error.message);
    } else {
      const { data, error } = await sb.from("nazo_foreshadows").insert({ ...values, performance_id: performanceId, sort_order: nextOrder }).select("id").single();
      if (error) return setError(error.message);
      id = (data as { id: string }).id;
    }
    const rows = [
      ...plants.map((step_id) => ({ foreshadow_id: id, step_id, role: "plant" })),
      ...payoffs.map((step_id) => ({ foreshadow_id: id, step_id, role: "payoff" })),
    ];
    if (rows.length > 0) {
      const { error } = await sb.from("nazo_foreshadow_steps").insert(rows);
      if (error) return setError(error.message);
    }
    onSaved();
  };

  const remove = async () => {
    if (!foreshadow || !window.confirm(`伏線「${foreshadow.title}」を削除しますか？`)) return;
    const { error } = await sb.from("nazo_foreshadows").delete().eq("id", foreshadow.id);
    if (error) return setError(error.message);
    onSaved();
  };

  const picker = (label: string, Icon: typeof Sprout, value: string[], set: (v: string[]) => void) => (
    <fieldset>
      <legend className={`${labelClass} inline-flex items-center gap-1`}>
        <Icon className="size-3.5" aria-hidden />
        {label}（複数可）
      </legend>
      <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-lg border border-border p-2">
        {steps.map((s) => (
          <label key={s.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-black/5 dark:hover:bg-white/5">
            <input
              type="checkbox"
              checked={value.includes(s.id)}
              onChange={(e) => set(e.target.checked ? [...value, s.id] : value.filter((x) => x !== s.id))}
              className="size-4 accent-accent"
            />
            <span className="min-w-0 flex-1 truncate">{stepLabel(s.id)}</span>
            <KindBadge kind={s.kind} />
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <Modal
      title={foreshadow ? "伏線" : "伏線を追加"}
      onClose={onClose}
      footer={
        <>
          {foreshadow && (
            <button type="button" onClick={remove} className={dangerButton}>
              削除
            </button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={secondaryButton}>
            キャンセル
          </button>
          <button type="button" onClick={save} className={primaryButton}>
            保存
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <ErrorNote error={error} />
        <label className="block">
          <span className={labelClass}>何が伏線だったか</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例: 冒頭の手紙の切手の向き" className={inputClass} />
        </label>
        <label className="block">
          <span className={labelClass}>メモ（どう回収されたか、気づいたこと）</span>
          <textarea value={memo} onChange={(e) => setMemo(e.target.value)} className={`${inputClass} [field-sizing:content] min-h-20`} />
        </label>
        {picker("張られた場所", Sprout, plants, setPlants)}
        {picker("回収された場所", Sparkles, payoffs, setPayoffs)}
      </div>
    </Modal>
  );
}
