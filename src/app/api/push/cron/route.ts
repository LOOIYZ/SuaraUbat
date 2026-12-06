import { timingSafeEqual } from "node:crypto";
import { type NextRequest } from "next/server";
import { type PushSenderLike, runPushCron } from "../../../../lib/push-cron";
import { createWebPushSender } from "../../../../lib/push-sender";
import { getPushStore } from "../../../../lib/push-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function bearerSecret(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

function secretsMatch(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(request: NextRequest): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET?.trim() || process.env.PUSH_CRON_SECRET?.trim();
  if (!cronSecret || !secretsMatch(bearerSecret(request)?.trim() ?? null, cronSecret)) {
    return json({ error: "Unauthorized." }, 401);
  }

  const store = getPushStore();
  if (!store.configured) {
    return json({ ok: false, configured: false, reason: "Upstash Redis env vars missing or invalid." }, 503);
  }

  let sender: PushSenderLike | null;
  try {
    sender = createWebPushSender();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid VAPID configuration.";
    console.error("Web Push VAPID setup failed:", message);
    return json({ ok: false, configured: false, error: `Invalid VAPID configuration: ${message}` }, 500);
  }

  if (!sender) {
    return json({ ok: false, configured: false, reason: "VAPID keys missing." }, 503);
  }

  try {
    const result = await runPushCron(store, sender);
    return json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Push cron execution failed.";
    console.error("Push cron error:", message);
    return json({ ok: false, error: message }, 500);
  }
}

export async function GET(request: NextRequest): Promise<Response> {
  return handle(request);
}

export async function POST(request: NextRequest): Promise<Response> {
  return handle(request);
}
