"use client";

import { useEffect, useRef, useState } from "react";
import { useUiLanguage } from "../lib/ui-i18n";
import { Icon } from "./icons";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    nav.standalone === true
  );
}

function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1)
  );
}

export function InstallAppButton() {
  const { t } = useUiLanguage();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [prompting, setPrompting] = useState(false);

  useEffect(() => {
    setMounted(true);
    setInstalled(isStandaloneMode());
    setIos(isIosDevice());

    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    const syncStandalone = () => setInstalled(isStandaloneMode());
    standaloneQuery.addEventListener("change", syncStandalone);

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setInstalled(true);
      setSheetOpen(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      standaloneQuery.removeEventListener("change", syncStandalone);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (sheetOpen && !node.open) {
      node.showModal();
    } else if (!sheetOpen && node.open) {
      node.close();
    }
  }, [sheetOpen]);

  if (!mounted || installed) return null;

  async function handleClick() {
    if (deferredPrompt) {
      setPrompting(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setInstalled(true);
        }
      } catch {
        setSheetOpen(true);
      } finally {
        setDeferredPrompt(null);
        setPrompting(false);
      }
      return;
    }
    setSheetOpen(true);
  }

  const steps = ios
    ? [t.install.iosStep1, t.install.iosStep2, t.install.iosStep3]
    : [t.install.otherStep1, t.install.otherStep2];

  return (
    <>
      <button
        type="button"
        className="header-pill install-pill"
        onClick={handleClick}
        disabled={prompting}
        aria-label={t.install.buttonAria}
        title={t.install.buttonAria}
      >
        <Icon name="download" />
        <span className="install-pill-label">{t.install.button}</span>
      </button>

      <dialog
        ref={dialogRef}
        className="sheet"
        aria-labelledby="install-sheet-title"
        onClose={() => setSheetOpen(false)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setSheetOpen(false);
        }}
      >
        <div className="sheet-inner">
          <div className="sheet-grip" aria-hidden="true" />
          <div className="sheet-head">
            <h2 id="install-sheet-title" className="display">
              {t.install.sheetTitle}
            </h2>
            <button
              type="button"
              className="icon-button"
              onClick={() => setSheetOpen(false)}
              aria-label={t.scan.close}
            >
              <Icon name="x" />
            </button>
          </div>

          <p className="muted">{t.install.sheetSubtitle}</p>

          <ol className="install-steps">
            {steps.map((step, index) => (
              <li key={index} className="install-step">
                <span className="install-step-num" aria-hidden="true">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => setSheetOpen(false)}
          >
            {t.install.close}
          </button>
        </div>
      </dialog>
    </>
  );
}
