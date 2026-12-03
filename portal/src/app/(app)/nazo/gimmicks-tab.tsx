"use client";

import { Plus, Ticket } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { dangerButton, inputClass, labelClass, primaryButton, secondaryButton } from "@/components/ui/styles";
import { getSupabase } from "@/lib/supabase/client";
import { STEP_KIND_LABEL } from "@/lib/nazo-steps";
import type { NazoGimmick, NazoStepKind } from "@/lib/types";
import { ErrorNote, Linkified, matches, SearchBox } from "./shared";

type Usage = {
  nazo_steps: {
    title: string;
    kind: NazoStepKind;
    nazo_performances: { id: string; title: string; attended_on: string | null } | null;
  } | null;
};
type GimmickRow = NazoGimmick & { nazo_step_gimmicks: Usage[] };

/** ギミックアイデア: タイトルとメモ。公演のステップで使われていれば、その公演も表示する */
export function GimmicksTab() {
  const sb = getSupabase();
  const [items, setItems] = useState<GimmickRow[] | null>(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<NazoGimmick | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await sb
      .from("nazo_gimmicks")
      .select("*, nazo_step_gimmicks(nazo_steps(title, kind, nazo_performances(id, title, attended_on)))")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setItems(data as GimmickRow[]);
  };
  useEffect(() => {
    Promise.resolve().then(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = (items ?? []).filter((g) => matches(search, g.title, g.memo));

  return (
    <>
      <ErrorNote error={error} />
      <div className="mb-4 flex gap-2">
        <div className="flex-1">
          <SearchBox value={search} onChange={setSearch} placeholder="タイトル・メモで検索" />
        </div>
        <button type="button" onClick={() => setEditing("new")} className={`${primaryButton} inline-flex shrink-0 items-center gap-1`}>
          <Plus className="size-4" aria-hidden />
          追加
        </button>
      </div>
      {items === null ? (
        <p className="text-sm text-muted">読み込み中…</p>
      ) : visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted">
          {items.length === 0 ? "ギミックのアイデアはまだありません" : "一致するアイデアはありません"}
        </p>
      ) : (
        <ul className="grid items-start gap-3 md:grid-cols-2">
          {visible.map((g) => {
            const usages = g.nazo_step_gimmicks
              .map((u) => u.nazo_steps)
              .filter((s): s is NonNullable<Usage["nazo_steps"]> => !!s?.nazo_performances);
            return (
              <li key={g.id} className="flex flex-col rounded-xl border border-border bg-card">
                <button type="button" onClick={() => setEditing(g)} className="block w-full flex-1 p-3 text-left hover:text-accent">
                  <h3 className="break-words font-semibold">{g.title}</h3>
                  {g.memo && (
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
                      <Linkified text={g.memo} />
                    </p>
                  )}
                </button>
                {usages.length > 0 && (
                  <div className="border-t border-border px-3 py-2 text-sm">
                    <p className="mb-1 text-xs font-semibold text-muted">使われた公演</p>
                    <ul className="space-y-0.5">
                      {usages.map((u, i) => (
                        <li key={i}>
                          <Link href={`/nazo/shows/${u.nazo_performances!.id}`} className="inline-flex items-center gap-1 text-accent underline">
                            <Ticket className="size-3.5 shrink-0" aria-hidden />
                            {u.nazo_performances!.title}
                          </Link>
                          <span className="ml-1.5 text-xs text-muted">{u.title || STEP_KIND_LABEL[u.kind]}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <GimmickEditor
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
    </>
  );
}

function GimmickEditor({ item, onClose, onSaved }: { item: NazoGimmick | null; onClose: () => void; onSaved: () => void }) {
  const sb = getSupabase();
  const [title, setTitle] = useState(item?.title ?? "");
  const [memo, setMemo] = useState(item?.memo ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!title.trim()) return setError("タイトルを入力してください");
    const values = { title: title.trim(), memo };
    const { error } = item ? await sb.from("nazo_gimmicks").update(values).eq("id", item.id) : await sb.from("nazo_gimmicks").insert(values);
    if (error) return setError(error.message);
    onSaved();
  };
  const remove = async () => {
    if (!item || !window.confirm(`「${item.title}」を削除しますか？\n公演のステップに付けていた場合は、そこからも外れます。`)) return;
    const { error } = await sb.from("nazo_gimmicks").delete().eq("id", item.id);
    if (error) return setError(error.message);
    onSaved();
  };

  return (
    <Modal
      title={item ? "ギミックアイデア" : "ギミックアイデアを追加"}
      onClose={onClose}
      footer={
        <>
          {item && (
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
          <span className={labelClass}>タイトル</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </label>
        <label className="block">
          <span className={labelClass}>メモ</span>
          <textarea value={memo} onChange={(e) => setMemo(e.target.value)} className={`${inputClass} [field-sizing:content] min-h-32`} />
        </label>
      </div>
    </Modal>
  );
}
