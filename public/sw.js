const CACHE_NAME = "bagu-notes-v3";
const APP_SHELL = ["/", "/manifest.webmanifest", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

async function putInCache(request, response) {
  if (!response || !response.ok || response.type !== "basic") {
    return;
  }

  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
}

async function handleImmutableAsset(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(request);
    await putInCache(request, response);
    return response;
  } catch {
    return Response.error();
  }
}

async function handleNetworkFirst(request, isNavigate) {
  try {
    const response = await fetch(request);
    await putInCache(request, response);
    if (isNavigate && response.ok && response.type === "basic") {
      await putInCache("/", response);
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) {
      return cached;
    }

    if (isNavigate) {
      const shell = await caches.match("/");
      if (shell) {
        return shell;
      }
    }

    return Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(handleImmutableAsset(event.request));
    return;
  }

  event.respondWith(handleNetworkFirst(event.request, event.request.mode === "navigate"));
});
