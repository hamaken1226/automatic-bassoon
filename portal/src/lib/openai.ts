import "server-only";

/**
 * OpenAI API の呼び出し（サーバー側だけ。APIキーはブラウザに渡さない）。
 * 使うモデルは環境変数で変えられる。
 */
const BASE_URL = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
export const TEXT_MODEL = process.env.OPENAI_TEXT_MODEL || "gpt-4o-mini";
export const TTS_MODEL = process.env.OPENAI_TTS_MODEL || "tts-1";
export const TRANSCRIBE_MODEL = process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1";

export class OpenAIError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function apiKey(): string {
  // 貼り付けで入りがちな前後の空白・改行・引用符を取り除く
  const key = (process.env.OPENAI_API_KEY ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
  if (!key) throw new OpenAIError("OPENAI_API_KEY が設定されていません", 503);
  return key;
}

async function call(path: string, init: RequestInit): Promise<Response> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${apiKey()}`, ...init.headers },
    signal: AbortSignal.timeout(55_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let message = body.slice(0, 300);
    try {
      message = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? message;
    } catch {
      // JSONでなければそのまま
    }
    if (res.status === 401) {
      throw new OpenAIError(
        "OpenAIのAPIキーが正しくありません。Vercelの OPENAI_API_KEY に、OpenAIの管理画面で作ったキー（sk- で始まる）を全部貼り付けて、デプロイし直してください。",
        502,
      );
    }
    throw new OpenAIError(`OpenAI API エラー（${res.status}）: ${message}`, res.status === 429 ? 429 : 502);
  }
  return res;
}

/** JSON Schema に沿ったJSONを返してもらう */
export async function chatJson<T>({
  name,
  schema,
  system,
  user,
  temperature = 0.7,
}: {
  name: string;
  schema: object;
  system: string;
  user: string;
  temperature?: number;
}): Promise<T> {
  const res = await call("/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: TEXT_MODEL,
      temperature,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_schema", json_schema: { name, strict: true, schema } },
    }),
  });
  const data = (await res.json()) as { choices?: { message?: { content?: string; refusal?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new OpenAIError("OpenAI から結果が返りませんでした", 502);
  return JSON.parse(content) as T;
}

/** 読み上げ音声（mp3） */
export async function speech(text: string, voice: string): Promise<ArrayBuffer> {
  const res = await call("/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: TTS_MODEL, voice, input: text, response_format: "mp3" }),
  });
  return res.arrayBuffer();
}

export type TranscribedWord = { word: string; start: number; end: number };

/** 文字起こし（単語ごとの時刻つき） */
export async function transcribe(audio: Blob, filename: string): Promise<{ text: string; words: TranscribedWord[] }> {
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", TRANSCRIBE_MODEL);
  form.append("language", "en");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  const res = await call("/audio/transcriptions", { method: "POST", body: form });
  const data = (await res.json()) as { text?: string; words?: TranscribedWord[] };
  return { text: (data.text ?? "").trim(), words: data.words ?? [] };
}
