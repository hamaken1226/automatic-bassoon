"use client";

import type { PartId } from "./format";
import type { Segment, TestItem } from "./items";

/**
 * 時間の倍率（動作確認用。通常は1）。NEXT_PUBLIC_VERSANT_TIME_SCALE=0.1 にすると10倍速になる。
 */
export const TIME_SCALE = Number(process.env.NEXT_PUBLIC_VERSANT_TIME_SCALE) || 1;

async function apiError(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 503 && body.error?.includes("OPENAI_API_KEY")) {
    return new Error("OpenAIのAPIキーが設定されていません（Vercelの環境変数 OPENAI_API_KEY）");
  }
  return new Error(body.error ?? `通信エラー（${res.status}）`);
}

export async function generatePart(part: PartId): Promise<TestItem[]> {
  const res = await fetch("/api/versant/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ part }) });
  if (!res.ok) throw await apiError(res);
  return ((await res.json()) as { items: TestItem[] }).items;
}

/** 読み上げ音声を取ってきて、再生用のURLにする */
export async function fetchSpeech(seg: Segment): Promise<string> {
  const res = await fetch("/api/versant/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(seg) });
  if (!res.ok) throw await apiError(res);
  return URL.createObjectURL(await res.blob());
}

export async function transcribeAnswer(blob: Blob, mime: string): Promise<{ text: string; words: { word: string; start: number; end: number }[] }> {
  const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
  const form = new FormData();
  form.append("audio", blob, `answer.${ext}`);
  // 一時的な失敗に備えて2回まで試す
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/versant/transcribe", { method: "POST", body: form });
    if (res.ok) return res.json();
    if (attempt >= 1) throw await apiError(res);
    await new Promise((r) => setTimeout(r, 1500));
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms * TIME_SCALE));

/** 音声を順番に再生する（会話の行の間に少し間を空ける） */
export async function playSegments(audio: HTMLAudioElement, urls: string[], gapMs = 400): Promise<void> {
  for (const [i, url] of urls.entries()) {
    if (i > 0) await sleep(gapMs);
    audio.src = url;
    audio.playbackRate = 1;
    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error("音声を再生できませんでした"));
      audio.play().catch(reject);
    });
  }
}

/** 録音開始の合図（短いビープ音） */
export async function beep(ctx: AudioContext): Promise<void> {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 880;
  gain.gain.value = 0.15;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.15);
  await new Promise((r) => setTimeout(r, 250));
}

export function pickMime(): string {
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

export type RecordResult = { blob: Blob; mime: string; noResponse: boolean };

/**
 * 1問分を録音する。
 * - startLimitSec までに声が出なければ「回答なし」で終わる
 * - 話し終わって silenceEndSec 黙ったら終わる（null なら制限時間まで）
 * - responseSec で必ず終わる。stop() で手動でも終われる
 */
export function recordAnswer(
  stream: MediaStream,
  ctx: AudioContext,
  opts: { responseSec: number; startLimitSec: number | null; silenceEndSec: number | null; onTick?: (s: { elapsed: number; level: number; speaking: boolean }) => void },
): { done: Promise<RecordResult>; stop: () => void } {
  const mime = pickMime();
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);

  const THRESHOLD = 0.03;
  const started = performance.now();
  let voiced = false;
  let lastVoice = 0;
  let noResponse = false;
  const timers: { poll?: ReturnType<typeof setInterval> } = {};

  const done = new Promise<RecordResult>((resolve) => {
    recorder.onstop = () => {
      clearInterval(timers.poll);
      source.disconnect();
      resolve({ blob: new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" }), mime: recorder.mimeType || mime, noResponse });
    };
  });

  const stop = () => {
    if (recorder.state === "recording") recorder.stop();
  };

  recorder.start(250);
  timers.poll = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const level = Math.sqrt(sum / buf.length);
    const now = performance.now();
    const elapsed = (now - started) / 1000 / TIME_SCALE;
    if (level > THRESHOLD) {
      voiced = true;
      lastVoice = now;
    }
    opts.onTick?.({ elapsed, level, speaking: level > THRESHOLD });
    if (!voiced && opts.startLimitSec !== null && elapsed > opts.startLimitSec) {
      noResponse = true;
      stop();
    } else if (voiced && opts.silenceEndSec !== null && (now - lastVoice) / 1000 / TIME_SCALE > opts.silenceEndSec) {
      stop();
    } else if (elapsed >= opts.responseSec) {
      if (!voiced) noResponse = true;
      stop();
    }
  }, 50);

  return { done, stop };
}
