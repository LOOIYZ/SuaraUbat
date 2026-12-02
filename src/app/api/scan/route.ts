import { Buffer } from "node:buffer";
import {
  isObject,
  normalizeScanResult,
  type ScanResult,
} from "../../../lib/scan-result";

export const runtime = "nodejs";

const SYSTEM_PROMPT = `You are an OCR and medical-label translation assistant for Malaysian patients.
Extract the printed or handwritten dosage instructions from the medicine bag image and translate them into clear, simple Malaysian Malay (Bahasa Melayu), Mandarin Chinese (简体中文), Cantonese (口语粤语), and Tamil (தமிழ்).

STRICT RULES:
1. ONLY translate and structure what is explicitly written on the label. NEVER diagnose, recommend dosage changes, or give medical advice.
2. Decode standard Malaysian clinic abbreviations accurately:
   - OD / 1x daily = once a day (sekali sehari / 每天一次)
   - BD / b.d. / 2x daily = twice a day (dua kali sehari / 每天两次)
   - TDS / t.d.s. / 3x daily = three times a day (tiga kali sehari / 每天三次)
   - QID / 4x daily = four times a day (empat kali sehari / 每天四次)
   - PRN / s.o.s. = when necessary (bila perlu / 需要时服用)
   - PC / p.c. / selepas makan = after meals (饭后)
   - AC / a.c. / sebelum makan = before meals (饭前)
3. Use Malaysian Bahasa Melayu (e.g., "ubat", "biji", "selepas makan", "demam"), NEVER Indonesian vocabulary (e.g., "obat", "sesudah makan", "puskesmas").
4. If the image is blurry, cut off, handwritten illegibly, or missing dosage/timing details, set \`needsReview\` to \`true\` and explain which part is unclear in \`reviewReason\`.
5. Every value in \`translations\` must be a natural, full spoken sentence ready for text-to-speech. NEVER include slashes (\`/\`), medical abbreviations (\`OD\`, \`BD\`, \`TDS\`, \`QID\`, \`PRN\`, \`PC\`, \`AC\`), or raw unit symbols (\`mg\`, \`ml\`) inside \`translations\`. Write them out as natural spoken words instead: e.g., \`"satu biji selepas makan pada waktu pagi dan malam"\` NOT \`"1 biji / pagi & malam"\`.

Return ONLY valid JSON matching this exact schema:
{
  "medicineName": "string (e.g., Paracetamol 500mg)",
  "dosageAmount": "string (e.g., 1 tablet / 1 biji)",
  "frequencyPerDay": "number (1, 2, 3, 4, or 0 if PRN)",
  "timingSlots": ["morning" | "afternoon" | "evening" | "night" | "as_needed"],
  "mealRelation": "after_meal" | "before_meal" | "anytime",
  "translations": {
    "ms": "string (natural Malaysian Malay sentence for TTS)",
    "zh": "string (natural Mandarin sentence for TTS)",
    "yue": "string (natural spoken Cantonese sentence for TTS)",
    "ta": "string (natural Tamil sentence for TTS)"
  },
  "warnings": "string (e.g., May cause drowsiness / Boleh menyebabkan mengantuk)",
  "needsReview": "boolean",
  "reviewReason": "string or null"
}`;

const supportedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const maxImageBytes = 10 * 1024 * 1024;
const maxBase64Length = 4 * Math.ceil(maxImageBytes / 3);

function getModelText(response: unknown): string | undefined {
  if (!isObject(response) || !Array.isArray(response.choices) || response.choices.length !== 1) {
    return;
  }

  const choice: unknown = response.choices[0];
  if (!isObject(choice) || !isObject(choice.message)) {
    return;
  }

  // finish_reason "length" / "content_filter" means truncated or filtered
  // output: the JSON may parse but the instructions are incomplete.
  if (choice.finish_reason !== "stop") {
    return;
  }

  const { role, content, refusal } = choice.message;
  if (role === "assistant" && typeof content === "string" && content.trim() && !refusal) {
    // The model may wrap the JSON in markdown fences or add brief text around
    // it; extract from the first "{" to the last "}".
    const text = content.trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end <= start) {
      return text;
    }
    return text.slice(start, end + 1);
  }
}

function json(body: ScanResult | { error: string }, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  if (
    !isObject(body) ||
    typeof body.imageBase64 !== "string" ||
    typeof body.mimeType !== "string"
  ) {
    return json({ error: "imageBase64 and mimeType must be strings." }, 400);
  }

  const { imageBase64, mimeType } = body;
  if (!supportedMimeTypes.has(mimeType)) {
    return json({ error: "Use a JPEG, PNG, WebP, or non-animated GIF image." }, 415);
  }
  if (imageBase64.length > maxBase64Length) {
    return json({ error: "Image must be 10 MiB or smaller." }, 413);
  }

  const image = Buffer.from(imageBase64, "base64");
  if (image.length === 0 || image.toString("base64") !== imageBase64) {
    return json({ error: "imageBase64 must contain raw standard base64 image data." }, 400);
  }
  if (image.length > maxImageBytes) {
    return json({ error: "Image must be 10 MiB or smaller." }, 413);
  }

  const apiKey = process.env.ILMU_API_KEY?.trim();
  if (!apiKey) {
    return json({ error: "The scan service is not configured." }, 503);
  }

  const baseUrl = (process.env.ILMU_BASE_URL?.trim() || "https://api.ilmu.ai/v1").replace(/\/+$/, "");
  const model = process.env.ILMU_MODEL?.trim() || "ilmu-vision-v1.3";

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-ILMU-No-Capture": "true",
      },
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: { url: `data:${mimeType};base64,${imageBase64}` },
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`ILMU scan API error (${response.status}): ${errorBody}`);
      return json(
        {
          error: `ILMU scan API error (${response.status}): ${errorBody.slice(0, 200)}`,
        },
        502,
      );
    }

    const modelText = getModelText(await response.json());
    let result: ScanResult | undefined;
    try {
      result = normalizeScanResult(modelText === undefined ? null : JSON.parse(modelText));
    } catch {
      result = undefined;
    }
    if (result) {
      return json(result);
    }
    console.error(`Invalid scan result from ILMU model (modelText): ${modelText}`);
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return json({ error: "The scan service timed out." }, 504);
    }
    console.error("Unexpected scan service error:", error);
  }

  return json(
    { error: "The scan service could not return a valid medicine label result." },
    502,
  );
}
