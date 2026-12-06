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

function getVapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();
}

function vapidKeyConfigured(): boolean {
  return getVapidPublicKey().length > 0;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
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

async function syncPushStateNow(): Promise<{ ok: boolean; reason?: string }> {
  try {
    const subscription = await getActiveSubscription();
    if (!subscription) return { ok: false, reason: "no-subscription" };
    const payload = await buildSyncPayload(subscription);
    if (!payload) return { ok: false, reason: "no-payload" };
    const response = await fetch("/api/push/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string; configured?: boolean };
        if (body.configured === false) detail = "Server push storage (Upstash Redis) is not configured.";
        else if (body.error) detail = body.error;
      } catch {
        // Keep HTTP status fallback.
      }
      return { ok: false, reason: detail };
    }
    return { ok: true };
  } catch (cause) {
    return { ok: false, reason: cause instanceof Error ? cause.message : "Network error during push sync." };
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
    syncPromise = syncPushStateNow().then(() => undefined);
  }, SYNC_DEBOUNCE_MS);
}

export async function registerAndSubscribePush(): Promise<{
  subscribed: boolean;
  synced: boolean;
  reason?: string;
}> {
  if (typeof window === "undefined") return { subscribed: false, synced: false, reason: "no-window" };
  if (!window.isSecureContext) {
    return { subscribed: false, synced: false, reason: "Background push requires HTTPS." };
  }
  if (!("serviceWorker" in navigator)) {
    return { subscribed: false, synced: false, reason: "Service Worker not supported in this browser." };
  }
  if (!("PushManager" in window)) {
    return { subscribed: false, synced: false, reason: "Web Push not supported in this browser." };
  }
  const vapidPublicKey = getVapidPublicKey();
  if (!vapidPublicKey) {
    return {
      subscribed: false,
      synced: false,
      reason: "NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing in this build.",
    };
  }

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    await navigator.serviceWorker.ready;

    const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription?.options?.applicationServerKey) {
      const existingKey = new Uint8Array(subscription.options.applicationServerKey);
      if (!bytesEqual(existingKey, applicationServerKey)) {
        // Stale subscription created with an older VAPID key: replace it.
        await subscription.unsubscribe();
        subscription = null;
      }
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
    }

    readDeviceId(); // persist the id before the first sync uses it
    const sync = await syncPushStateNow();
    if (!sync.ok) {
      return { subscribed: true, synced: false, reason: sync.reason };
    }
    return { subscribed: true, synced: true };
  } catch (cause) {
    return {
      subscribed: false,
      synced: false,
      reason: cause instanceof Error ? cause.message : "Could not subscribe to background push.",
    };
  }
}

export async function sendTestPush(): Promise<{
  ok: boolean;
  activeSlots?: number;
  error?: string;
}> {
  const reg = await registerAndSubscribePush();
  if (!reg.subscribed || !reg.synced) {
    return { ok: false, error: reg.reason || "Background push is not active on this device." };
  }
  try {
    const response = await fetch("/api/push/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: readDeviceId() }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      activeSlots?: number;
      error?: string;
    };
    if (!response.ok || !data.ok) {
      return { ok: false, error: data.error || `Test push failed (HTTP ${response.status}).` };
    }
    return { ok: true, activeSlots: data.activeSlots };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : "Network error sending test push." };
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
