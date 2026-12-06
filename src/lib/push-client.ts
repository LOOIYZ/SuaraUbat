import { ALARM_SLOTS, type AlarmSlot } from "./alarm-types";
import { getMalaysiaDateString, localStore } from "./local-store";
import { UI_LANG_KEY } from "./ui-i18n";
import type { PushMedicineItem, PushSyncPayload, PushUiLanguage } from "./push-types";

/**
 * Browser-side web push: registers /sw.js, subscribes via PushManager, and
 * mirrors the minimum localStorage state (alarm times + medicine names, never
 * photos or identity data) to /api/push/sync so the server can fire
 * background reminders. Everything here is fire-and-forget: any failure keeps
 * the existing in-tab reminders working unchanged.
 */

const DEVICE_ID_KEY = "suaraubat:push-device-id:v1";
const SYNC_DEBOUNCE_MS = 400;

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncPromise: Promise<void> | null = null;

function vapidKeyConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
}

function readUiLanguage(): PushUiLanguage {
  try {
    const stored = window.localStorage.getItem(UI_LANG_KEY);
    if (stored === "en" || stored === "ms" || stored === "zh" || stored === "ta") return stored;
  } catch {
    // localStorage unavailable: fall back to English.
  }
  return "en";
}

function readDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const generated =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID().replace(/-/g, "").slice(0, 24)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 24);
    window.localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return "local-only";
  }
}

function serializeSubscription(
  subscription: PushSubscription,
): PushSyncPayload["subscription"] {
  const raw = subscription.toJSON() as {
    endpoint?: string;
    expirationTime?: number | null;
    keys?: { p256dh?: string; auth?: string };
  };
  return {
    endpoint: raw.endpoint ?? "",
    expirationTime: raw.expirationTime ?? null,
    keys: { p256dh: raw.keys?.p256dh ?? "", auth: raw.keys?.auth ?? "" },
  };
}

/** Per the Next.js PWA guide: VAPID public key → PushManager applicationServerKey. */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

async function getActiveSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration?.pushManager.getSubscription() ?? null;
}

async function buildSyncPayload(subscription: PushSubscription): Promise<PushSyncPayload | null> {
  const [{ alarms }, summary, { medicines }] = await Promise.all([
    localStore.getAlarms(),
    localStore.getDailySummary(),
    localStore.listMedicines(),
  ]);
  const todayDateMYT = getMalaysiaDateString();

  const slots = {} as PushSyncPayload["slots"];
  for (const slot of ALARM_SLOTS as readonly AlarmSlot[]) {
    const slotConfig = alarms.slots[slot];
    const slotMedicines = medicines
      .filter((medicine) => medicine.slots.includes(slot))
      .slice(0, 25)
      .map<PushMedicineItem>((medicine) => ({
        // Privacy boundary: names and dosages only, never photoDataUrl.
        medicineName: medicine.medicineName,
        dosageAmount: medicine.dosageAmount,
      }));
    const scheduledIds = new Set(
      medicines.filter((medicine) => medicine.slots.includes(slot)).map((medicine) => medicine.id),
    );
    const slotTakenKeys = summary.takenKeys.filter((key) => key.endsWith(`_${slot}`));
    const takenForSlot = new Set(
      slotTakenKeys.map((key) => key.slice(key.indexOf("_") + 1, key.lastIndexOf("_"))),
    );
    const allTakenForToday =
      slotMedicines.length > 0 &&
      scheduledIds.size > 0 &&
      [...scheduledIds].every((id) => takenForSlot.has(id as string));
    slots[slot] = {
      enabled: slotConfig.enabled,
      time: slotConfig.time,
      allTakenForToday,
      medicines: slotMedicines,
    };
  }

  return {
    deviceId: readDeviceId(),
    subscription: serializeSubscription(subscription),
    uiLang: readUiLanguage(),
    todayDateMYT,
    slots,
  };}

async function syncPushStateNow(): Promise<void> {
  try {
    const subscription = await getActiveSubscription();
    if (!subscription) return;
    const payload = await buildSyncPayload(subscription);
    if (!payload) return;
    await fetch("/api/push/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Offline or local-only fallback is always acceptable.
  }
}

/**
 * Debounced, fire-and-forget re-sync after any local mutation or language
 * switch. No-ops immediately (zero network traffic) when the user has never
 * enabled push alerts.
 */
export function schedulePushSync(): void {
  if (typeof window === "undefined") return;
  if (syncTimer !== null) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    syncPromise = syncPushStateNow();
  }, SYNC_DEBOUNCE_MS);
}

export async function registerAndSubscribePush(): Promise<{
  subscribed: boolean;
  reason?: string;
}> {
  if (typeof window === "undefined") return { subscribed: false, reason: "no-window" };
  if (!("serviceWorker" in navigator)) return { subscribed: false, reason: "no-service-worker" };
  if (!("PushManager" in window)) return { subscribed: false, reason: "no-push-manager" };
  if (!vapidKeyConfigured()) return { subscribed: false, reason: "no-vapid-key" };

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const applicationServerKey = urlBase64ToUint8Array(
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY as string,
      );
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
    }

    readDeviceId(); // persist the id before the first sync uses it
    await syncPushStateNow();
    return { subscribed: true };
  } catch (cause) {
    return { subscribed: false, reason: cause instanceof Error ? cause.message : "unknown" };
  }
}

export async function unsubscribePush(): Promise<void> {
  try {
    const subscription = await getActiveSubscription();
    if (subscription) await subscription.unsubscribe();
    const deviceId = window.localStorage.getItem(DEVICE_ID_KEY);
    if (deviceId) {
      await fetch("/api/push/sync", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
    }
  } catch {
    // Local-only fallback is always acceptable.
  }
}
