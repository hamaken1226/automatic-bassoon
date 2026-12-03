import type { SupabaseClient } from "@supabase/supabase-js";

/** 謎解きメモの写真の置き場所（非公開。自分のユーザーIDのフォルダだけ読み書きできる） */
export const NAZO_BUCKET = "nazo-images";

/** 写真の長い辺の最大ピクセル数（容量を抑えるため、これより大きければ縮小する） */
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.82;
/** 表示用の一時URLの有効期間（秒） */
const SIGNED_URL_SECONDS = 60 * 60;

/**
 * 写真を縮小してJPEGにする（スマホの写真の向きも反映する）。
 * 読めない形式（ブラウザが対応していないHEICなど）なら例外。
 */
export async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("画像ファイルを選んでください");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("この画像は読み込めませんでした（JPEGかPNGで保存し直すと読める場合があります）");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を処理できませんでした");
  // 透明部分（PNG）は白にする
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("画像を処理できませんでした");
  return blob;
}

/** 写真をアップロードして、そのパスを返す（「ユーザーID/アイデアID/ランダム.jpg」） */
export async function uploadIdeaImage(sb: SupabaseClient, ideaId: string, image: Blob): Promise<string> {
  const { data, error: userError } = await sb.auth.getUser();
  if (userError || !data.user) throw new Error("ログイン情報を確認できませんでした");
  const path = `${data.user.id}/${ideaId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(NAZO_BUCKET).upload(path, image, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(`写真をアップロードできませんでした（${error.message}）`);
  return path;
}

/** 写真を削除する（失敗してもメモの操作は止めない） */
export async function removeImages(sb: SupabaseClient, paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => !!p);
  if (list.length > 0) await sb.storage.from(NAZO_BUCKET).remove(list);
}

/** 表示用の一時URL（パス → URL） */
export async function signedImageUrls(sb: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (paths.length === 0) return map;
  const { data } = await sb.storage.from(NAZO_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  for (const item of data ?? []) if (item.path && item.signedUrl) map.set(item.path, item.signedUrl);
  return map;
}
