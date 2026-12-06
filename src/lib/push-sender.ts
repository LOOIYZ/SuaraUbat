import * as webpush from "web-push";
import type { PushSenderLike } from "./push-cron";

export function createWebPushSender(): PushSenderLike | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const rawSubject = process.env.VAPID_SUBJECT?.trim() || "mailto:suaraubat@example.com";
  const subject =
    !rawSubject.startsWith("mailto:") && !rawSubject.startsWith("https://") && rawSubject.includes("@")
      ? `mailto:${rawSubject}`
      : rawSubject;
  if (!publicKey || !privateKey) return null;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return webpush;
}

export function formatWebPushError(cause: unknown): { statusCode?: number; message: string } {
  if (typeof cause === "object" && cause !== null) {
    const rec = cause as { statusCode?: unknown; body?: unknown; message?: unknown };
    const statusCode = typeof rec.statusCode === "number" ? rec.statusCode : undefined;
    const body = typeof rec.body === "string" && rec.body.trim() ? rec.body.trim() : "";
    const msg = typeof rec.message === "string" && rec.message.trim() ? rec.message.trim() : "";
    const detail = body || msg || "Web Push request failed.";
    return {
      statusCode,
      message: statusCode ? `HTTP ${statusCode}: ${detail}` : detail,
    };
  }
  return { message: cause instanceof Error ? cause.message : "Web Push request failed." };
}
