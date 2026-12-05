export const registerServiceWorker = () => {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  const buildId = encodeURIComponent(import.meta.env.VITE_PWA_BUILD_ID || "production");
  window.addEventListener(
    "load",
    () => {
      navigator.serviceWorker
        .register(`/sw.js?build=${buildId}`, { scope: "/" })
        .catch((error) => {
          console.warn("WorldGram service worker registration failed:", error);
        });
    },
    { once: true },
  );
};
