import { timingSafeEqual } from "node:crypto";
import { type NextRequest } from "next/server";
import { type PushSenderLike, runPushCron } from "../../../../lib/push-cron";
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

interface WebPushModule {
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: PushSenderLike["sendNotification"];
}

function createWebPushSender(): PushSenderLike | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const webpush = require("web-push") as WebPushModule;
  webpush.setVapidDetails(subject || "mailto:suaraubat@example.com", publicKey, privateKey);
  return webpush;
}

async function handle(request: NextRequest): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || !secretsMatch(bearerSecret(request), cronSecret)) {
    return json({ error: "Unauthorized." }, 401);
  }

  const store = getPushStore();
  if (!store.configured) {
    return json({ ok: false, configured: false }, 503);
  }

  const sender = createWebPushSender();
  if (!sender) {
    return json({ ok: false, configured: false }, 503);
  }

  const result = await runPushCron(store, sender);
  return json({ ok: true, ...result });
}

export async function GET(request: NextRequest): Promise<Response> {
  return handle(request);
}

export async function POST(request: NextRequest): Promise<Response> {
  return handle(request);
}
