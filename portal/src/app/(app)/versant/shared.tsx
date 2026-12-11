"use client";

import { cefrOf, GSE_MARKERS, SKILL_LABEL } from "@/lib/versant/format";
import type { VersantTargets } from "@/lib/versant/store";

/** スコアレポートのような横棒（10〜90） */
export function GseBars({
  scores,
  targets,
}: {
  scores: { overall: number | null; speaking: number | null; listening: number | null; manner: number | null };
  targets?: VersantTargets;
}) {
  const pct = (v: number) => ((v - 10) / 80) * 100;
  return (
    <div className="space-y-2">
      {(["overall", "speaking", "listening", "manner"] as const).map((k) => {
        const v = scores[k];
        const t = targets?.[k];
        return (
          <div key={k} className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-2 text-sm">
            <span className={k === "overall" ? "font-semibold" : ""}>{SKILL_LABEL[k]}</span>
            <span className="relative h-3 rounded-full bg-black/5 dark:bg-white/10">
              {v !== null && (
                <span
                  className={`absolute inset-y-0 left-0 rounded-full ${k === "overall" ? "bg-accent" : "bg-[var(--series-1)]"}`}
                  style={{ width: `${pct(v)}%` }}
                />
              )}
              {t != null && (
                <span className="absolute -inset-y-1 w-0.5 bg-foreground/70" style={{ left: `${pct(t)}%` }} title={`目標 ${t}`} aria-label={`目標 ${t}`} />
              )}
            </span>
            <span className="text-right tabular-nums">
              {v === null ? "—" : <span className="font-bold">{v}</span>}
              {v !== null && <span className="ml-1 text-xs text-muted">{cefrOf(v).level}</span>}
            </span>
          </div>
        );
      })}
      <p className="flex flex-wrap gap-x-3 text-[11px] text-muted">
        {GSE_MARKERS.map((m) => (
          <span key={m.value}>
            {m.value}: {m.label}
          </span>
        ))}
        {targets && Object.values(targets).some((v) => v != null) && <span>縦線: 目標</span>}
      </p>
    </div>
  );
}
