import { Buffer } from "node:buffer";
import { isObject } from "../../../lib/scan-result";
import type { TtsLanguage } from "../../../lib/tts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_TEXT_LENGTH = 1000;
const CHUNK_LIMIT = 180;

const ttsLanguageCodes: Record<TtsLanguage, string> = {
  en: "en",
  ms: "ms",
  zh: "zh-CN",
  yue: "yue",
  ta: "ta",
};

function isTtsLanguage(value: unknown): value is TtsLanguage {
  return value === "en" || value === "ms" || value === "zh" || value === "yue" || value === "ta";
}

/** Splits text into ≤180-character chunks at sentence or word boundaries. */
function splitChunks(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= CHUNK_LIMIT) return [clean];

  const chunks: string[] = [];
  let rest = clean;

  while (rest.length > CHUNK_LIMIT) {
    const slice = rest.slice(0, CHUNK_LIMIT);
    // Prefer a sentence or clause break, then whitespace, else hard cut.
    let cut = Math.max(
      slice.lastIndexOf("."),
      slice.lastIndexOf("。"),
      slice.lastIndexOf("،"),
      slice.lastIndexOf(","),
      slice.lastIndexOf("，"),
      slice.lastIndexOf(";"),
      slice.lastIndexOf("；"),
    );
    if (cut < CHUNK_LIMIT * 0.4) {
      cut = slice.lastIndexOf(" ");
    }
    if (cut <= 0) {
      cut = CHUNK_LIMIT;
    } else {
      cut += 1;
    }
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }

  if (rest) chunks.push(rest);
  return chunks.filter(Boolean);
}

async function fetchAudioChunk(text: string, langCode: string): Promise<Buffer> {
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(langCode)}&q=${encodeURIComponent(text)}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Referer: "https://translate.google.com/",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Upstream TTS error (${response.status})`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (!isObject(body) || typeof body.text !== "string" || !isTtsLanguage(body.language)) {
    return Response.json(
      { error: "text (string) and language (en, ms, zh, yue, ta) are required." },
      { status: 400 },
    );
  }

  const text = body.text.trim();
  if (!text) {
    return Response.json({ error: "text must not be empty." }, { status: 400 });
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return Response.json(
      { error: `text must be ${MAX_TEXT_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }

  const langCode = ttsLanguageCodes[body.language];
  const chunks = splitChunks(text);

  try {
    const buffers: Buffer[] = [];
    for (const chunk of chunks) {
      buffers.push(await fetchAudioChunk(chunk, langCode));
    }
    const audio = Buffer.concat(buffers);
    if (audio.length === 0) {
      throw new Error("Empty audio buffer");
    }

    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("TTS synthesis error:", error);
    return Response.json(
      { error: "Voice audio could not be generated right now." },
      { status: 502 },
    );
  }
}
