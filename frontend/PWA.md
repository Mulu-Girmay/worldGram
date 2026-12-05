# WorldGram PWA

## What is configured

- `public/manifest.webmanifest` defines the installed name, `/home` start route, standalone display, portrait orientation, colors, and standard plus maskable icons.
- `public/sw.js` caches the application shell and all generated Vite assets during installation. Vite emits `vite-manifest.json` so the worker can precache the entry bundles and lazy-loaded chunks before the first offline launch. It uses network-first navigation, then returns the cached app shell; if no shell exists, it serves `offline.html`.
- The service worker never caches `/api/`, `/socket.io/`, or `/uploads/`. Private messages, authentication responses, profile data, and uploaded media remain network-only.
- `src/registerServiceWorker.js` registers the worker only in production. Vite gives each build a distinct worker URL so deployed updates are detected. A new worker waits for old tabs to close before activation and removes old WorldGram caches after activation.
- `src/components/PwaExperience.jsx` shows connection loss/restoration and provides an install prompt where the browser supports it. Dismissal is stored so the prompt does not keep returning. On iOS it explains the Add to Home Screen steps.
- `Chat.jsx` and `Channel.jsx` accept IDs in their query strings for notification deep links. Vercel's existing rewrite sends direct routes back to the SPA entry point.

Offline mode provides the app shell only. Authentication, sending, and loading private data still require the server. The UI shows an offline indicator and does not mark unconfirmed messages as sent.

## Install and check locally

1. Run `npm run build` and `npm run preview` from `frontend/`.
2. Open the preview URL on `localhost` in a supported browser. For deployed use, serve the site over HTTPS.
3. Use the browser's Install app option, or use the in-app install button when it appears. On iPhone/iPad, open WorldGram in Safari, tap Share, then **Add to Home Screen**. If offered, enable **Open as Web App**.
4. In DevTools, open **Application → Manifest** and verify the manifest and 192/512 icons. Under **Service Workers**, verify `/sw.js` is active.
5. Load the app once while online and wait for the service worker to become active, then use DevTools **Network → Offline** and reload. The login/app shell should still render and the offline banner should appear. API actions remain unavailable until connectivity returns.
6. To check an update, build/deploy a new version while an old app tab is open. The new worker waits; close old app tabs and reopen to activate the new build and prune old caches.

## Browser notes

- Chrome and Edge support the native install prompt on platforms where they expose `beforeinstallprompt`. The application only shows its install button after receiving that event.
- iOS does not expose the same prompt event to this UI. Use Safari's Share → Add to Home Screen flow; the app includes these instructions.
- Firefox installation behavior differs by platform and may not expose a native install prompt. Users can use browser-provided install or home-screen options where available.
- Service workers and installation require HTTPS in production; `localhost` is suitable for local checks.

## Web Push still needs backend work

WorldGram currently has in-app notification records and Socket.IO real-time events, but it has no Web Push subscription storage or delivery service. The service worker can display a push payload and route notification clicks to a same-origin URL, but no browser permission is requested and no push is sent until backend support exists.

Backend work still needed:

- Generate and protect VAPID keys.
- Add authenticated endpoints to create, list, and revoke a user's push subscriptions.
- Store subscriptions per user/device and remove expired endpoints.
- Send event-specific payloads for private/group messages, channel updates, mentions, and account notices while checking access and mute settings.
- Include same-origin destinations such as `/chat?chatId=<id>` or `/channel?channelId=<id>` and avoid sensitive message text in notification payloads.

Browser behavior is documented by [MDN's PWA installation guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing), [MDN's installability guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), and [Apple's Add to Home Screen guide](https://support.apple.com/guide/iphone/turn-a-website-into-an-app-in-safari-on-iphone-iphea86e5236/ios).
