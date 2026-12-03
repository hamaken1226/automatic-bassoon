"use client";

import { BookMarked, Eye, EyeOff, ImagePlus, Plus, Tag, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { dangerButton, iconButton, inputClass, labelClass, primaryButton, secondaryButton } from "@/components/ui/styles";
import { compressImage, removeImages, signedImageUrls, uploadIdeaImage } from "@/lib/nazo-images";
import { getSupabase } from "@/lib/supabase/client";
import type { NazoIdea, NazoSource, NazoTag } from "@/lib/types";
import { ErrorNote, matches, SearchBox } from "./shared";

const SELECT = "*, nazo_idea_tags(tag_id), nazo_idea_sources(source_id)";

type Label = { id: string; name: string };
/** タグと出典元は同じ仕組みで扱う */
type LabelKind = "tag" | "source";
const KIND: Record<LabelKind, { table: "nazo_tags" | "nazo_sources"; link: "nazo_idea_tags" | "nazo_idea_sources"; column: "tag_id" | "source_id"; name: string }> = {
  tag: { table: "nazo_tags", link: "nazo_idea_tags", column: "tag_id", name: "タグ" },
  source: { table: "nazo_sources", link: "nazo_idea_sources", column: "source_id", name: "出典元" },
};

const byName = (a: Label, b: Label) => a.name.localeCompare(b.name, "ja");

/** 小謎アイデア: 写真1枚・出典元・タグ。答えは普段隠し、タップで表示 */
export function IdeasTab() {
  const sb = getSupabase();
  const [ideas, setIdeas] = useState<NazoIdea[] | null>(null);
  const [tags, setTags] = useState<NazoTag[]>([]);
  const [sources, setSources] = useState<NazoSource[]>([]);
  const [imageUrls, setImageUrls] = useState<Map<string, string>>(new Map());
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<NazoIdea | "new" | null>(null);
  const [managing, setManaging] = useState<LabelKind | null>(null);
  const [viewing, setViewing] = useState<{ url: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [i, t, s] = await Promise.all([
      sb.from("nazo_ideas").select(SELECT).order("created_at", { ascending: false }),
      sb.from("nazo_tags").select("*").order("name"),
      sb.from("nazo_sources").select("*").order("name"),
    ]);
    const failed = i.error ?? t.error ?? s.error;
    if (failed) return setError(failed.message);
    const list = i.data as NazoIdea[];
    setIdeas(list);
    setTags(t.data as NazoTag[]);
    setSources(s.data as NazoSource[]);
    // 写真は非公開なので、表示用の一時URLをまとめてもらう
    setImageUrls(await signedImageUrls(sb, list.map((x) => x.image_path).filter((p): p is string => !!p)));
  }, [sb]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const tagName = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const sourceName = useMemo(() => new Map(sources.map((s) => [s.id, s.name])), [sources]);
  const visible = (ideas ?? []).filter(
    (i) =>
      (!tagFilter || i.nazo_idea_tags.some((l) => l.tag_id === tagFilter)) &&
      (!sourceFilter || i.nazo_idea_sources.some((l) => l.source_id === sourceFilter)) &&
      matches(
        search,
        i.title,
        i.body,
        i.answer,
        i.explanation,
        ...i.nazo_idea_tags.map((l) => tagName.get(l.tag_id)),
        ...i.nazo_idea_sources.map((l) => sourceName.get(l.source_id)),
      ),
  );

  const toggle = (id: string) => {
    const next = new Set(revealed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setRevealed(next);
  };

  const filterRow = (kind: LabelKind, items: Label[], value: string | null, set: (v: string | null) => void) => (
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-muted">
        {kind === "tag" ? <Tag className="size-3.5" aria-hidden /> : <BookMarked className="size-3.5" aria-hidden />}
        {KIND[kind].name}
      </span>
      {[{ id: null, name: "すべて" }, ...items].map((t) => (
        <button
          key={t.id ?? "all"}
          type="button"
          aria-pressed={value === t.id}
          aria-label={t.id ? `${KIND[kind].name}「${t.name}」で絞り込み` : `${KIND[kind].name}: すべて`}
          onClick={() => set(t.id)}
          className={`shrink-0 rounded-full border px-3 py-1 text-sm ${value === t.id ? "border-accent bg-accent-soft font-semibold text-accent" : "border-border bg-card"}`}
        >
          {t.name}
        </button>
      ))}
      <button
        type="button"
        onClick={() => setManaging(kind)}
        className="shrink-0 rounded-full border border-dashed border-border px-3 py-1 text-sm text-muted"
      >
        {KIND[kind].name}を編集
      </button>
    </div>
  );

  return (
    <>
      <ErrorNote error={error} />
      <div className="mb-3 flex gap-2">
        <div className="flex-1">
          <SearchBox value={search} onChange={setSearch} placeholder="タイトル・本文・答え・タグ・出典元で検索" />
        </div>
        <button type="button" onClick={() => setEditing("new")} className={`${primaryButton} inline-flex shrink-0 items-center gap-1`}>
          <Plus className="size-4" aria-hidden />
          追加
        </button>
      </div>
      <div className="mb-4 space-y-2">
        {filterRow("tag", tags, tagFilter, setTagFilter)}
        {filterRow("source", sources, sourceFilter, setSourceFilter)}
      </div>

      {ideas === null ? (
        <p className="text-sm text-muted">読み込み中…</p>
      ) : visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted">
          {ideas.length === 0 ? "アイデアはまだありません" : "一致するアイデアはありません"}
        </p>
      ) : (
        <ul className="grid items-start gap-3 md:grid-cols-2">
          {visible.map((idea) => {
            const shown = revealed.has(idea.id);
            const hasAnswer = !!(idea.answer || idea.explanation);
            const url = idea.image_path ? imageUrls.get(idea.image_path) : undefined;
            return (
              <li key={idea.id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
                {url && (
                  <button type="button" aria-label={`「${idea.title}」の写真を大きく表示`} onClick={() => setViewing({ url, title: idea.title })} className="block bg-background">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 非公開の写真を一時URLで表示するため */}
                    <img src={url} alt="" loading="lazy" className="max-h-64 w-full object-contain" />
                  </button>
                )}
                <button type="button" onClick={() => setEditing(idea)} className="block p-3 text-left">
                  <h3 className="break-words font-semibold">{idea.title}</h3>
                  {idea.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{idea.body}</p>}
                  {(idea.nazo_idea_sources.length > 0 || idea.nazo_idea_tags.length > 0) && (
                    <span className="mt-2 flex flex-wrap gap-1">
                      {idea.nazo_idea_sources.map((l) => (
                        <span key={l.source_id} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted">
                          <BookMarked className="size-3" aria-hidden />
                          {sourceName.get(l.source_id)}
                        </span>
                      ))}
                      {idea.nazo_idea_tags.map((l) => (
                        <span key={l.tag_id} className="rounded-full bg-black/5 px-2 py-0.5 text-xs dark:bg-white/10">
                          {tagName.get(l.tag_id)}
                        </span>
                      ))}
                    </span>
                  )}
                </button>
                {hasAnswer && (
                  <div className="mt-auto border-t border-border px-3 py-2">
                    <button type="button" aria-expanded={shown} onClick={() => toggle(idea.id)} className="inline-flex items-center gap-1.5 text-sm text-accent">
                      {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      {shown ? "答えを隠す" : "答えを見る"}
                    </button>
                    {shown && (
                      <div className="mt-2 space-y-1 text-sm">
                        {idea.answer && (
                          <p className="whitespace-pre-wrap break-words">
                            <span className="mr-2 text-xs font-semibold text-muted">答え</span>
                            {idea.answer}
                          </p>
                        )}
                        {idea.explanation && (
                          <p className="whitespace-pre-wrap break-words">
                            <span className="mr-2 text-xs font-semibold text-muted">解説</span>
                            {idea.explanation}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <IdeaEditor
          idea={editing === "new" ? null : editing}
          imageUrl={editing !== "new" && editing.image_path ? imageUrls.get(editing.image_path) : undefined}
          tags={tags}
          sources={sources}
          onTagsChange={setTags}
          onSourcesChange={setSources}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
      {managing && (
        <LabelManager
          kind={managing}
          items={managing === "tag" ? tags : sources}
          onClose={async () => {
            setManaging(null);
            await load();
          }}
        />
      )}
      {viewing && (
        <Modal title={viewing.title} onClose={() => setViewing(null)} className="md:max-w-4xl">
          {/* eslint-disable-next-line @next/next/no-img-element -- 非公開の写真を一時URLで表示するため */}
          <img src={viewing.url} alt={`「${viewing.title}」の写真`} className="mx-auto max-h-[75dvh] w-auto max-w-full" />
        </Modal>
      )}
    </>
  );
}

/** タグ・出典元の選択欄（候補から選ぶ／新しく作って付ける） */
function LabelPicker<T extends Label>({
  kind,
  items,
  selected,
  onSelectedChange,
  onItemsChange,
  onError,
}: {
  kind: LabelKind;
  items: T[];
  selected: string[];
  onSelectedChange: (ids: string[]) => void;
  onItemsChange: (items: T[]) => void;
  onError: (message: string) => void;
}) {
  const sb = getSupabase();
  const [draft, setDraft] = useState("");
  const add = async () => {
    const name = draft.trim();
    if (!name) return;
    const existing = items.find((t) => t.name === name);
    if (existing) {
      if (!selected.includes(existing.id)) onSelectedChange([...selected, existing.id]);
    } else {
      const { data, error } = await sb.from(KIND[kind].table).insert({ name }).select("*").single();
      if (error) return onError(error.message);
      onItemsChange([...items, data as T].sort(byName));
      onSelectedChange([...selected, (data as T).id]);
    }
    setDraft("");
  };
  const label = KIND[kind].name;
  return (
    <fieldset>
      <legend className={labelClass}>{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {items.map((t) => {
          const on = selected.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              onClick={() => onSelectedChange(on ? selected.filter((x) => x !== t.id) : [...selected, t.id])}
              className={`rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-accent text-accent-foreground" : "border-border"}`}
            >
              {t.name}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          aria-label={`新しい${label}`}
          placeholder={kind === "source" ? "新しい出典元（例: 謎検2025、本の名前、SNSのアカウント）" : "新しいタグを作って付ける"}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
          className={`${inputClass} py-1.5`}
        />
        <button type="button" onClick={add} disabled={!draft.trim()} className={`${secondaryButton} shrink-0`}>
          追加
        </button>
      </div>
    </fieldset>
  );
}

function IdeaEditor({
  idea,
  imageUrl,
  tags,
  sources,
  onTagsChange,
  onSourcesChange,
  onClose,
  onSaved,
}: {
  idea: NazoIdea | null;
  imageUrl: string | undefined;
  tags: NazoTag[];
  sources: NazoSource[];
  onTagsChange: (tags: NazoTag[]) => void;
  onSourcesChange: (sources: NazoSource[]) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const sb = getSupabase();
  const [title, setTitle] = useState(idea?.title ?? "");
  const [body, setBody] = useState(idea?.body ?? "");
  const [answer, setAnswer] = useState(idea?.answer ?? "");
  const [explanation, setExplanation] = useState(idea?.explanation ?? "");
  const [tagIds, setTagIds] = useState<string[]>(idea?.nazo_idea_tags.map((l) => l.tag_id) ?? []);
  const [sourceIds, setSourceIds] = useState<string[]>(idea?.nazo_idea_sources.map((l) => l.source_id) ?? []);
  // 写真: 新しく選んだもの（縮小済み）／外したか
  const [newImage, setNewImage] = useState<{ blob: Blob; preview: string } | null>(null);
  const [imageRemoved, setImageRemoved] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    if (newImage) URL.revokeObjectURL(newImage.preview);
  }, [newImage]);

  const preview = newImage?.preview ?? (!imageRemoved ? imageUrl : undefined);

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      const blob = await compressImage(file);
      setNewImage({ blob, preview: URL.createObjectURL(blob) });
      setImageRemoved(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProcessing(false);
    }
  };

  const syncLinks = async (id: string, kind: LabelKind, ids: string[]) => {
    const k = KIND[kind];
    const del = await sb.from(k.link).delete().eq("idea_id", id);
    if (del.error) throw new Error(del.error.message);
    if (ids.length > 0) {
      const ins = await sb.from(k.link).insert(ids.map((x) => ({ idea_id: id, [k.column]: x })));
      if (ins.error) throw new Error(ins.error.message);
    }
  };

  const save = async () => {
    if (!title.trim()) return setError("タイトルを入力してください");
    setSaving(true);
    setError(null);
    try {
      const values = { title: title.trim(), body, answer: answer.trim() || null, explanation: explanation.trim() || null };
      let id = idea?.id;
      if (id) {
        const { error } = await sb.from("nazo_ideas").update(values).eq("id", id);
        if (error) throw new Error(error.message);
      } else {
        const { data, error } = await sb.from("nazo_ideas").insert(values).select("id").single();
        if (error) throw new Error(error.message);
        id = (data as { id: string }).id;
      }
      await syncLinks(id, "tag", tagIds);
      await syncLinks(id, "source", sourceIds);

      // 写真: 新しいものを上げてから古いものを消す
      const oldPath = idea?.image_path ?? null;
      if (newImage) {
        const path = await uploadIdeaImage(sb, id, newImage.blob);
        const { error } = await sb.from("nazo_ideas").update({ image_path: path }).eq("id", id);
        if (error) {
          await removeImages(sb, [path]);
          throw new Error(error.message);
        }
        await removeImages(sb, [oldPath]);
      } else if (imageRemoved && oldPath) {
        const { error } = await sb.from("nazo_ideas").update({ image_path: null }).eq("id", id);
        if (error) throw new Error(error.message);
        await removeImages(sb, [oldPath]);
      }
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!idea || !window.confirm(`「${idea.title}」を削除しますか？${idea.image_path ? "\n写真も削除されます。" : ""}`)) return;
    const { error } = await sb.from("nazo_ideas").delete().eq("id", idea.id);
    if (error) return setError(error.message);
    await removeImages(sb, [idea.image_path]);
    onSaved();
  };

  return (
    <Modal
      title={idea ? "小謎アイデア" : "小謎アイデアを追加"}
      onClose={onClose}
      footer={
        <>
          {idea && (
            <button type="button" onClick={remove} className={dangerButton}>
              削除
            </button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={secondaryButton}>
            キャンセル
          </button>
          <button type="button" onClick={save} disabled={saving || processing} className={primaryButton}>
            {saving ? "保存中…" : "保存"}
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

        <div>
          <span className={labelClass}>写真（1枚）</span>
          {preview ? (
            <div className="relative overflow-hidden rounded-lg border border-border bg-background">
              {/* eslint-disable-next-line @next/next/no-img-element -- 選んだ写真のプレビュー */}
              <img src={preview} alt="選んだ写真" className="max-h-72 w-full object-contain" />
              <div className="absolute right-2 top-2 flex gap-1.5">
                <label className={`${secondaryButton} cursor-pointer bg-card/90 px-2 py-1 text-xs`}>
                  変更
                  <input type="file" accept="image/*" aria-label="写真を変更" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
                </label>
                <button
                  type="button"
                  aria-label="写真を外す"
                  onClick={() => {
                    setNewImage(null);
                    setImageRemoved(true);
                  }}
                  className={`${iconButton} size-7 bg-card/90`}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 border-dashed border-border px-4 py-6 text-sm text-muted hover:border-accent">
              <ImagePlus className="size-6" aria-hidden />
              {processing ? "写真を処理中…" : "写真を選ぶ（撮影も可）"}
              <input type="file" accept="image/*" aria-label="写真を選ぶ" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
            </label>
          )}
          <p className="mt-1 text-xs text-muted">保存するときに縮小します（長い辺1600px）</p>
        </div>

        <label className="block">
          <span className={labelClass}>本文</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} className={`${inputClass} [field-sizing:content] min-h-24`} />
        </label>
        <label className="block">
          <span className={labelClass}>答え（任意）</span>
          <input value={answer} onChange={(e) => setAnswer(e.target.value)} className={inputClass} />
        </label>
        <label className="block">
          <span className={labelClass}>解説（任意）</span>
          <textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} className={`${inputClass} [field-sizing:content] min-h-16`} />
        </label>
        <LabelPicker kind="source" items={sources} selected={sourceIds} onSelectedChange={setSourceIds} onItemsChange={onSourcesChange} onError={setError} />
        <LabelPicker kind="tag" items={tags} selected={tagIds} onSelectedChange={setTagIds} onItemsChange={onTagsChange} onError={setError} />
      </div>
    </Modal>
  );
}

/** タグ・出典元の名前変更と削除 */
function LabelManager({ kind, items, onClose }: { kind: LabelKind; items: Label[]; onClose: () => void }) {
  const sb = getSupabase();
  const k = KIND[kind];
  const [list, setList] = useState(items);
  const [error, setError] = useState<string | null>(null);
  const message = (e: { message: string; code?: string }) => (e.code === "23505" ? `同じ名前の${k.name}がすでにあります` : e.message);

  const rename = async (item: Label, name: string) => {
    const { error } = await sb.from(k.table).update({ name }).eq("id", item.id);
    if (error) return setError(message(error));
    setList(list.map((t) => (t.id === item.id ? { ...t, name } : t)));
  };

  const remove = async (item: Label) => {
    if (!window.confirm(`${k.name}「${item.name}」を削除しますか？\nアイデア自体は削除されません。`)) return;
    const { error } = await sb.from(k.table).delete().eq("id", item.id);
    if (error) return setError(message(error));
    setList(list.filter((t) => t.id !== item.id));
  };

  return (
    <Modal title={`${k.name}を編集`} onClose={onClose}>
      <ErrorNote error={error} />
      <p className="mb-3 text-xs text-muted">
        {kind === "tag" ? "メモのタグとは別に管理しています。" : ""}新しい{k.name}はアイデアの編集画面で作れます。
      </p>
      <ul className="space-y-2">
        {list.map((t) => (
          <li key={t.id} className="flex items-center gap-2">
            <input
              aria-label={`${k.name}名`}
              defaultValue={t.name}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== t.name) rename(t, v);
                else e.target.value = t.name;
              }}
              className={inputClass}
            />
            <button type="button" aria-label={`${k.name}「${t.name}」を削除`} className={iconButton} onClick={() => remove(t)}>
              <Trash2 className="size-4" aria-hidden />
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="text-sm text-muted">{k.name}はまだありません</li>}
      </ul>
    </Modal>
  );
}
