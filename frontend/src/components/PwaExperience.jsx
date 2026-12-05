import React, { useEffect, useRef, useState } from "react";
import { Download, Share, Wifi, WifiOff, X } from "lucide-react";

const DISMISSED_INSTALL_KEY = "worldgram-pwa-install-dismissed";

const wasInstallDismissed = () => {
  try {
    return window.localStorage.getItem(DISMISSED_INSTALL_KEY) === "true";
  } catch {
    return false;
  }
};

const rememberInstallDismissal = () => {
  try {
    window.localStorage.setItem(DISMISSED_INSTALL_KEY, "true");
  } catch {
    // Installation remains available from the browser menu if storage is blocked.
  }
};

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  navigator.standalone === true;

export const NetworkStatus = () => {
  const [status, setStatus] = useState(() =>
    typeof navigator !== "undefined" && navigator.onLine ? "online" : "offline",
  );

  useEffect(() => {
    let restoreTimer;
    const handleOffline = () => {
      window.clearTimeout(restoreTimer);
      setStatus("offline");
    };
    const handleOnline = () => {
      setStatus("restored");
      window.clearTimeout(restoreTimer);
      restoreTimer = window.setTimeout(() => setStatus("online"), 3500);
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.clearTimeout(restoreTimer);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (status === "online") return null;
  const offline = status === "offline";
  const Icon = offline ? WifiOff : Wifi;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-[70] flex justify-center px-3" role="status" aria-live="polite">
      <div className={`flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold shadow-lg ${offline ? "border-amber-300 bg-amber-50 text-amber-950" : "border-emerald-300 bg-emerald-50 text-emerald-950"}`}>
        <Icon size={15} aria-hidden="true" />
        <span>{offline ? "You're offline. Messages need a connection to send." : "Connection restored."}</span>
      </div>
    </div>
  );
};

export const InstallExperience = () => {
  const deferredPrompt = useRef(null);
  const [installKind, setInstallKind] = useState(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return null;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return ios && !isStandalone() && !wasInstallDismissed() ? "ios" : null;
  });
  const [installed, setInstalled] = useState(() =>
    typeof window !== "undefined" && isStandalone(),
  );

  useEffect(() => {
    const standaloneQuery = window.matchMedia("(display-mode: standalone)");

    const syncInstalledState = () => {
      const current = isStandalone();
      setInstalled(current);
      if (current) setInstallKind(null);
    };
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      deferredPrompt.current = event;
      if (!isStandalone() && !wasInstallDismissed()) setInstallKind("native");
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallKind(null);
      deferredPrompt.current = null;
    };

    standaloneQuery.addEventListener?.("change", syncInstalledState);
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);

    return () => {
      standaloneQuery.removeEventListener?.("change", syncInstalledState);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const dismiss = () => {
    rememberInstallDismissal();
    setInstallKind(null);
  };

  const install = async () => {
    const promptEvent = deferredPrompt.current;
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      deferredPrompt.current = null;
      if (choice?.outcome === "accepted") {
        setInstalled(true);
        setInstallKind(null);
      } else {
        dismiss();
      }
    } catch {
      deferredPrompt.current = null;
      dismiss();
    }
  };

  if (installed || !installKind) return null;
  const isIosInstructions = installKind === "ios";

  return (
    <aside className="fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[80] flex justify-center px-3" aria-label="Install WorldGram">
      <div className="flex w-full max-w-md items-center gap-3 rounded-2xl border border-[#6fa63a]/25 bg-white/95 p-3 shadow-[0_12px_36px_rgba(30,60,30,0.2)] backdrop-blur">
        <img src="/worldgram-192.png" alt="" className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#2f5b2f]">Install WorldGram</p>
          <p className="mt-0.5 text-xs leading-5 text-[var(--text-muted)]">
            {isIosInstructions ? (
              <><span>In Safari, tap Share </span><Share size={12} className="inline" aria-label="Share" /><span>, then “Add to Home Screen”.</span></>
            ) : "Add the app to your device for a standalone experience."}
          </p>
        </div>
        {!isIosInstructions && (
          <button type="button" onClick={install} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#4a7f4a] px-3 text-xs font-semibold text-white hover:bg-[#3f6e3f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4a7f4a]">
            <Download size={14} />Install
          </button>
        )}
        <button type="button" onClick={dismiss} aria-label="Dismiss install suggestion" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#687568] hover:bg-[#f0f6eb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4a7f4a]">
          <X size={17} />
        </button>
      </div>
    </aside>
  );
};
