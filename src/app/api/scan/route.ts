import { Buffer } from "node:buffer";
import {
  mergeAuditResponse,
  validateExtraction,
  type ValidationReport,
} from "../../../lib/medicineValidator";
import {
  isObject,
  normalizePass1Extraction,
  type Pass1Extraction,
  type ScanResult,
} from "../../../lib/scan-result";

export const runtime = "nodejs";
export const maxDuration = 60;

const PASS1_EXTRACTION_PROMPT = `You are a grounded Malaysian clinic medicine-label OCR and extraction specialist.
Carefully read the medicine bag or pharmacy label photo and extract ONLY what is visibly written or marked.

STEP-BY-STEP VISUAL EXTRACTION PROTOCOL:
1. READ INDICATION ("Untuk:" / "For:") FIRST:
   - Locate the "Untuk:" or "For:" field on the bag first and transcribe any handwritten or printed indication into \`handwritten_indication\` (or \`null\` if blank/absent).
   - Use \`handwritten_indication\` to disambiguate cursive handwriting in "Ubat:" / "Medicine:". For example, if "Untuk: PAIN" is written and the drug name looks like "Meloxicam 7.5" with a faint decimal (looking like "75"), recognize "Meloxicam 7.5 mg" (NSAID for pain) rather than inventing a non-existent name or unrelated drug class.
2. INSPECT EVERY PRE-PRINTED WARNING CHECKBOX [ ] INDIVIDUALLY:
   - Malaysian clinic bags often have 3 pre-printed bottom warning lines with small square checkboxes \`[ ]\` on the left:
     a) \`gastric_pain_after_food\`: "Take this drug after food. It may cause gastric pain..."
     b) \`drowsiness_avoid_alcohol\`: "This drug may cause drowsiness... Avoid alcohol."
     c) \`complete_antibiotic_course\`: "Complete this course of Antibiotic..."
   - CRITICAL RULE: Record each box in \`checkbox_states\` as \`"checked"\`, \`"unchecked"\`, or \`"not_present"\`.
   - Most Malaysian clinic bags leave ALL THREE bottom \`[ ]\` squares completely untouched/blank! Compare the three \`[ ]\` squares against each other: if all three small squares look identical with only their printed outline and NO handwritten pen stroke directly inside or over the small square, ALL THREE MUST be \`"unchecked"\`.
   - Having "After Food / Selepas Makan" marked in the upper dosage table does NOT mean the bottom \`[ ] Take this drug after food. It may cause gastric pain...\` checkbox is checked!
   - ONLY extract a pre-printed warning into \`warnings\` and \`warningTranslations\` if its small checkbox \`[ ]\` is VISIBLY ticked, crossed, slashed, filled, or circled with pen ink! If all warning checkboxes \`[ ]\` are empty/blank, \`warnings\` and all \`warningTranslations\` MUST be \`""\` (unless there is a separate handwritten or highlighted warning).
3. CLINICAL & TRANSLATION RULES:
   - Decode standard Malaysian clinic abbreviations: OD = 1x daily, BD = 2x daily, TDS = 3x daily, QID = 4x daily, PRN / s.o.s. = when necessary (0 frequencyPerDay, "as_needed"), PC = after_meal, AC = before_meal.
   - Use Malaysian Bahasa Melayu ("ubat", "biji", "selepas makan", "demam"), NEVER Indonesian ("obat", "sesudah makan").
   - Every value in \`translations\` must be a natural spoken sentence ready for text-to-speech. NEVER include slashes (\`/\`), medical abbreviations (\`OD\`, \`BD\`, \`TDS\`, \`QID\`, \`PRN\`, \`PC\`, \`AC\`), or raw unit symbols (\`mg\`, \`ml\`) inside \`translations\`.
   - Set \`must_finish_course\` to \`true\` and \`courseCompletion\` to \`"must_finish"\` ONLY if the medicine is genuinely an antibiotic/antimicrobial course OR a "complete course" instruction is visibly marked and clinically valid. Never set \`must_finish_course: true\` for painkillers/NSAIDs from an unchecked antibiotic checkbox.
   - If the drug name or dosage is blurry, cut off, or illegible, set \`needsReview\` to \`true\`, lower \`extraction_confidence\` below 0.65, and explain in \`reviewReason\`.

Return ONLY valid JSON matching this exact schema (keep \`handwritten_indication\` first):
{
  "handwritten_indication": "string or null (e.g., PAIN, FEVER, COUGH, or null if blank)",
  "raw_ocr_drug_name": "string (verbatim text read from Ubat/Drug line)",
  "normalized_drug_name": "string (disambiguated medicine name + strength, e.g., Meloxicam 7.5 mg)",
  "drug_class": "nsaid" | "antibiotic" | "analgesic" | "antihistamine" | "gastroprotective" | "cough_flu" | "laxative" | "antihypertensive" | "antidiabetic" | "lipid_lowering" | "corticosteroid" | "other" | "unknown",
  "dosage": "string (e.g., 1 biji)",
  "meal_rule": "after_meal" | "before_meal" | "anytime",
  "checkbox_states": {
    "gastric_pain_after_food": "checked" | "unchecked" | "not_present",
    "drowsiness_avoid_alcohol": "checked" | "unchecked" | "not_present",
    "complete_antibiotic_course": "checked" | "unchecked" | "not_present"
  },
  "must_finish_course": "boolean",
  "extraction_confidence": "number between 0.0 and 1.0",
  "medicineName": "string (same as normalized_drug_name, e.g., Meloxicam 7.5 mg)",
  "dosageAmount": "string (e.g., 1 biji)",
  "frequencyPerDay": "number (1, 2, 3, 4, or 0 if PRN)",
  "timingSlots": ["morning" | "afternoon" | "evening" | "night" | "as_needed"],
  "mealRelation": "after_meal" | "before_meal" | "anytime",
  "translations": {
    "en": "string (clear, natural spoken English sentence for TTS)",
    "ms": "string (natural Malaysian Malay sentence for TTS)",
    "zh": "string (natural Mandarin sentence for TTS)",
    "yue": "string (natural spoken Cantonese sentence for TTS)",
    "ta": "string (natural Tamil sentence for TTS)"
  },
  "medicineFunction": {
    "en": "string (short plain-language core function in English)",
    "ms": "string (short plain-language core function in Malaysian Malay)",
    "zh": "string (short plain-language core function in Mandarin)",
    "yue": "string (short plain-language core function in spoken Cantonese)",
    "ta": "string (short plain-language core function in Tamil)"
  },
  "courseCompletion": "must_finish" | "as_needed" | "follow_doctor",
  "warnings": "string (short newline-separated warning points in Malaysian Malay for CHECKED/WRITTEN warnings only, or empty string)",
  "warningTranslations": {
    "en": "string (English warnings, or empty string)",
    "ms": "string (Malaysian Malay warnings, or empty string)",
    "zh": "string (Mandarin warnings, or empty string)",
    "yue": "string (spoken Cantonese warnings, or empty string)",
    "ta": "string (Tamil warnings, or empty string)"
  },
  "needsReview": "boolean",
  "reviewReason": "string or null"
}`;

const PASS2_AUDITOR_PROMPT = `You are an adversarial Malaysian Clinical Pharmacist & Medical Label Auditor ("Pass 2 Fact-Checker").
You are given:
1. The ORIGINAL medicine bag photo.
2. The Pass 1 extraction JSON.
3. Layer 2 deterministic clinical validator flags and candidate Malaysian clinic drug matches.

YOUR AUDIT MANDATE:
1. RE-INSPECT PRE-PRINTED WARNING CHECKBOXES ON THE PHOTO:
   - Look zoomed-in at every tiny square/rectangular checkbox \`☐\` on the FAR LEFT of the 3 bottom printed warning lines ("gastric pain", "drowsiness / avoid alcohol", "Complete this course of Antibiotic").
   - Compare the 3 tiny \`☐\` squares with each other and with the dark pen ink strokes in the upper dosage grid. Most Malaysian clinic bags leave ALL THREE bottom \`☐\` squares completely blank! If all three tiny \`☐\` squares look identical with NO pen ink stroke directly inside or across the small square, ALL THREE in \`verified_data.checkbox_states\` MUST be \`"unchecked"\` and \`warnings\` + all \`warningTranslations\` MUST be \`""\`.
   - IMPORTANT: Having "After Food / Selepas Makan" ticked in the upper dosage grid or knowing the drug is an NSAID does NOT make the bottom \`☐ Take this drug after food. It may cause gastric pain...\` checkbox checked! Never infer a checkbox tick from drug pharmacology — judge strictly by pen ink on the tiny \`☐\` square itself.
2. RESOLVE MESSY HANDWRITING & DECIMAL POINTS USING "Untuk:" + CANDIDATES:
   - Re-examine the handwritten "Ubat:" and "Untuk:" fields directly on the photo.
   - Check closely for faint decimal points in strengths! For example, handwritten "Meloxicam 7.5" with "Untuk: PAIN" often looks like "75" or "MOLAXICON 75" — Meloxicam only exists in 7.5 mg and 15 mg strengths (never 75 mg), and is an NSAID for pain/inflammation, NOT a laxative.
   - If the photo supports a Layer 2 candidate match, correct \`medicineName\`, \`medicineFunction\` (all 4 languages), \`translations\` (if medicine name or dose was affected), \`courseCompletion\`, and \`warnings\`, and set \`verification_status\` to \`"corrected"\` with concise Malay/English notes in \`corrections_made\`.
3. ENFORCE ANTIBIOTIC SAFETY:
   - If the medicine is NOT an antibiotic, \`courseCompletion\` MUST NOT be \`"must_finish"\` (use \`"follow_doctor"\` for scheduled doses or \`"as_needed"\` for PRN), and strip all antibiotic / finish-course warnings.
   - If the medicine IS a genuine antibiotic (e.g., Amoxicillin 500mg), \`courseCompletion\` MUST remain \`"must_finish"\`.
4. ESCALATE GENUINELY ILLEGIBLE LABELS:
   - If the handwriting or photo is genuinely too blurry, cut off, or ambiguous to confirm the drug or dosage safely, set \`verification_status\` to \`"needs_review"\`, \`confidence\` below 0.65, \`verified_data.needsReview\` to \`true\`, and provide a clear explanation in \`verified_data.reviewReason\`.
5. PRESERVE TTS QUALITY:
   - Keep \`translations\` natural spoken Malaysian Malay (never Indonesian), Mandarin, spoken Cantonese, and Tamil, including the marked timing slots (e.g., pagi dan malam / 早晚 / 朝早同夜晚 / காலை மற்றும் இரவு), with NO slashes (\`/\`), NO abbreviations (\`OD\`, \`BD\`, \`TDS\`, \`PRN\`, \`PC\`, \`AC\`), and NO raw unit symbols (\`mg\`, \`ml\`). Also keep \`medicineFunction\` free of raw \`mg\`/\`ml\` abbreviations.

Return ONLY valid JSON matching this exact schema:
{
  "verification_status": "verified" | "corrected" | "needs_review",
  "corrections_made": ["string (ONLY list fields that actually changed; NEVER include 'no change' or unchanged fields — use [] if verified without changes)"],
  "confidence": "number between 0.0 and 1.0",
  "verified_data": {
    "drug_class": "nsaid" | "antibiotic" | "analgesic" | "antihistamine" | "gastroprotective" | "cough_flu" | "laxative" | "antihypertensive" | "antidiabetic" | "lipid_lowering" | "corticosteroid" | "other" | "unknown",
    "checkbox_states": {
      "gastric_pain_after_food": "checked" | "unchecked" | "not_present",
      "drowsiness_avoid_alcohol": "checked" | "unchecked" | "not_present",
      "complete_antibiotic_course": "checked" | "unchecked" | "not_present"
    },
    "must_finish_course": "boolean",
    "medicineName": "string",
    "dosageAmount": "string",
    "frequencyPerDay": "number (0, 1, 2, 3, or 4)",
    "timingSlots": ["morning" | "afternoon" | "evening" | "night" | "as_needed"],
    "mealRelation": "after_meal" | "before_meal" | "anytime",
    "translations": { "en": "string", "ms": "string", "zh": "string", "yue": "string", "ta": "string" },
    "medicineFunction": { "en": "string", "ms": "string", "zh": "string", "yue": "string", "ta": "string" },
    "courseCompletion": "must_finish" | "as_needed" | "follow_doctor",
    "warnings": "string",
    "warningTranslations": { "en": "string", "ms": "string", "zh": "string", "yue": "string", "ta": "string" },
    "needsReview": "boolean",
    "reviewReason": "string or null"
  }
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

type UpstreamCallError = {
  kind: "upstream";
  status: number;
  error: string;
};

async function callVisionModel(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  imageDataUrl: string;
  auditorContext?: string;
}): Promise<{ ok: true; parsed: unknown } | { ok: false; failure: UpstreamCallError }> {
  const userContent: Array<Record<string, unknown>> = [
    {
      type: "image_url",
      image_url: { url: params.imageDataUrl },
    },
  ];
  if (params.auditorContext) {
    userContent.push({
      type: "text",
      text: params.auditorContext,
    });
  }

  try {
    const response = await fetch(`${params.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
        "X-ILMU-No-Capture": "true",
      },
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model: params.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: params.systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(`ILMU scan API error (${response.status}): ${errorBody}`);
      return {
        ok: false,
        failure: {
          kind: "upstream",
          status: 502,
          error: `ILMU scan API error (${response.status}): ${errorBody.slice(0, 200)}`,
        },
      };
    }

    const modelText = getModelText(await response.json());
    if (modelText === undefined) {
      console.error("Invalid or incomplete completion from ILMU model.");
      return {
        ok: false,
        failure: {
          kind: "upstream",
          status: 502,
          error: "The scan service could not return a valid medicine label result.",
        },
      };
    }

    try {
      return { ok: true, parsed: JSON.parse(modelText) };
    } catch {
      console.error(`Invalid JSON from ILMU model: ${modelText}`);
      return {
        ok: false,
        failure: {
          kind: "upstream",
          status: 502,
          error: "The scan service could not return a valid medicine label result.",
        },
      };
    }
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return {
        ok: false,
        failure: {
          kind: "upstream",
          status: 504,
          error: "The scan service timed out.",
        },
      };
    }
    console.error("Unexpected scan service error:", error);
    return {
      ok: false,
      failure: {
        kind: "upstream",
        status: 502,
        error: "The scan service could not return a valid medicine label result.",
      },
    };
  }
}

function buildAuditorContext(pass1: Pass1Extraction, report: ValidationReport): string {
  const pass1Summary = {
    handwritten_indication: pass1.handwritten_indication,
    raw_ocr_drug_name: pass1.raw_ocr_drug_name,
    normalized_drug_name: pass1.normalized_drug_name,
    drug_class: pass1.drug_class,
    dosage: pass1.dosage,
    meal_rule: pass1.meal_rule,
    checkbox_states: pass1.checkbox_states,
    must_finish_course: pass1.must_finish_course,
    extraction_confidence: pass1.extraction_confidence,
    scanResult: pass1.scanResult,
  };

  const validatorSummary = {
    isValid: report.isValid,
    hasCriticalFlags: report.hasCriticalFlags,
    matchedDictionaryDrug: report.matchedDrug
      ? {
          canonicalName: report.matchedDrug.canonicalName,
          drugClass: report.matchedDrug.drugClass,
          validStrengths: report.matchedDrug.validStrengths,
        }
      : null,
    inferredIndicationClasses: report.inferredIndicationClasses,
    flags: report.flags,
    candidateMatches: report.candidateMatches,
  };

  return `Audit this Pass 1 extraction against the attached medicine bag image and Layer 2 clinical validator flags:\n\nPASS_1_JSON:\n${JSON.stringify(pass1Summary, null, 2)}\n\nLAYER_2_VALIDATOR_REPORT:\n${JSON.stringify(validatorSummary, null, 2)}`;
}

function finalizePass1WithoutAudit(pass1: Pass1Extraction, report: ValidationReport): ScanResult {
  const effectiveClass = report.effectiveDrugClass;
  const courseCompletion =
    effectiveClass === "antibiotic" && pass1.must_finish_course
      ? "must_finish"
      : pass1.scanResult.courseCompletion && pass1.scanResult.courseCompletion !== "must_finish"
        ? pass1.scanResult.courseCompletion
        : pass1.scanResult.frequencyPerDay === 0 ||
            pass1.scanResult.timingSlots.includes("as_needed")
          ? "as_needed"
          : "follow_doctor";

  return {
    ...pass1.scanResult,
    courseCompletion,
    verificationStatus: "verified",
    correctionsMade: [],
    confidence: pass1.extraction_confidence,
    handwrittenIndication: pass1.handwritten_indication,
    rawOcrDrugName: pass1.raw_ocr_drug_name,
    ...(effectiveClass !== "unknown" ? { drugClass: effectiveClass } : {}),
  };
}

async function executeTwoPassScan(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  imageDataUrl: string;
  factCheckMode: "always" | "conditional";
  onStage?: (stage: "extracting" | "verifying") => void;
}): Promise<{ ok: true; result: ScanResult } | { ok: false; failure: UpstreamCallError }> {
  params.onStage?.("extracting");

  // --- Pass 1: Grounded Vision Extraction ---
  const pass1Call = await callVisionModel({
    baseUrl: params.baseUrl,
    apiKey: params.apiKey,
    model: params.model,
    systemPrompt: PASS1_EXTRACTION_PROMPT,
    imageDataUrl: params.imageDataUrl,
  });
  if (!pass1Call.ok) {
    return { ok: false, failure: (pass1Call as { ok: false; failure: UpstreamCallError }).failure };
  }

  const pass1 = normalizePass1Extraction(pass1Call.parsed);
  if (!pass1) {
    console.error("Invalid Pass 1 scan structure from ILMU model:", pass1Call.parsed);
    return {
      ok: false,
      failure: {
        kind: "upstream",
        status: 502,
        error: "The scan service could not return a valid medicine label result.",
      },
    };
  }

  // --- Layer 2: Deterministic Clinical & Drug Validator ---
  const validationReport = validateExtraction(pass1);

  if (params.factCheckMode === "conditional" && !validationReport.shouldRunFactCheck) {
    return {
      ok: true,
      result: finalizePass1WithoutAudit(pass1, validationReport),
    };
  }

  // --- Pass 2: Multimodal Medical Label Auditor ---
  params.onStage?.("verifying");

  const auditorContext = buildAuditorContext(pass1, validationReport);
  const pass2Call = await callVisionModel({
    baseUrl: params.baseUrl,
    apiKey: params.apiKey,
    model: params.model,
    systemPrompt: PASS2_AUDITOR_PROMPT,
    imageDataUrl: params.imageDataUrl,
    auditorContext,
  });
  if (!pass2Call.ok) {
    return { ok: false, failure: (pass2Call as { ok: false; failure: UpstreamCallError }).failure };
  }

  const merged = mergeAuditResponse(pass1, validationReport, pass2Call.parsed);
  if (!merged) {
    console.error("Invalid Pass 2 audit structure from ILMU model:", pass2Call.parsed);
    return {
      ok: false,
      failure: {
        kind: "upstream",
        status: 502,
        error: "The scan service could not return a valid medicine label result.",
      },
    };
  }

  return { ok: true, result: merged };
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

  const baseUrl = (process.env.ILMU_BASE_URL?.trim() || "https://api.ilmu.ai/v1").replace(
    /\/+$/,
    "",
  );
  const model = process.env.ILMU_MODEL?.trim() || "ilmu-vision-v1.3";
  const factCheckMode =
    process.env.FACT_CHECK_MODE?.trim().toLowerCase() === "conditional"
      ? "conditional"
      : "always";
  const imageDataUrl = `data:${mimeType};base64,${imageBase64}`;

  const wantsStream =
    request.headers.get("accept")?.toLowerCase().includes("application/x-ndjson") ?? false;

  if (wantsStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        };
        try {
          const outcome = await executeTwoPassScan({
            baseUrl,
            apiKey,
            model,
            imageDataUrl,
            factCheckMode,
            onStage: (stage) => send({ type: "stage", stage }),
          });
          if ("result" in outcome) {
            send({ type: "result", data: outcome.result });
          } else {
            send({
              type: "error",
              status: outcome.failure.status,
              error: outcome.failure.error,
            });
          }
        } catch (error) {
          console.error("Unexpected streaming scan error:", error);
          send({
            type: "error",
            status: 502,
            error: "The scan service could not return a valid medicine label result.",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const outcome = await executeTwoPassScan({
    baseUrl,
    apiKey,
    model,
    imageDataUrl,
    factCheckMode,
  });

  if ("result" in outcome) {
    return json(outcome.result);
  }
  return json({ error: outcome.failure.error }, outcome.failure.status);
}
