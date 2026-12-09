// ── Cancionero Católico — Service Worker v7 ──────────────────
const CACHE_NAME = 'cancionero-v7';
const STATIC_FILES = [
  '/Cancionero/',
  '/Cancionero/index.html',
  '/Cancionero/guitar.json',
  '/Cancionero/manifest.json',
  '/Cancionero/icon-72.png',
  '/Cancionero/icon-96.png',
  '/Cancionero/icon-128.png',
  '/Cancionero/icon-144.png',
  '/Cancionero/icon-152.png',
  '/Cancionero/icon-192.png',
  '/Cancionero/icon-384.png',
  '/Cancionero/icon-512.png'
];

// Instalar — cachear archivos estáticos
self.addEventListener('install', function(event) {
  console.log('SW v7: Instalando...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      console.log('SW v7: Cacheando archivos estáticos');
      return cache.addAll(STATIC_FILES).then(function() {
        console.log('SW v7: Archivos cacheados exitosamente');
      }).catch(function(err) {
        console.log('SW v7: Error cacheando algunos archivos:', err);
        // Intentar cachear uno por uno para no fallar todo
        return Promise.all(
          STATIC_FILES.map(function(url) {
            return cache.add(url).catch(function(e) {
              console.log('SW v7: No se pudo cachear:', url);
            });
          })
        );
      });
    })
  );
  self.skipWaiting();
});

// Activar — limpiar cachés viejas y tomar control
self.addEventListener('activate', function(event) {
  console.log('SW v7: Activando...');
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(key) { return key !== CACHE_NAME; })
            .map(function(key) {
              console.log('SW v7: Eliminando caché vieja:', key);
              return caches.delete(key);
            })
      );
    }).then(function() {
      console.log('SW v7: Tomando control de clientes');
      return self.clients.claim();
    })
  );
});

// Fetch — estrategia híbrida
self.addEventListener('fetch', function(event) {
  const url = event.request.url;
  const requestUrl = new URL(url);

  // No interceptar llamadas al Apps Script ni APIs externas
  if (url.includes('script.google.com') ||
      url.includes('script.googleusercontent.com') ||
      url.includes('open.spotify.com') ||
      url.includes('youtube.com')) {
    return;
  }

  // Para fuentes de Google, intentar red primero con fallback a caché
  if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
    event.respondWith(
      fetch(event.request).catch(function() {
        return caches.match(event.request);
      })
    );
    return;
  }

  // Para archivos estáticos: Cache First (más rápido offline)
  const isStaticFile = STATIC_FILES.some(function(f) {
    return requestUrl.pathname === f || requestUrl.pathname.endsWith(f.replace('/Cancionero', ''));
  });

  if (isStaticFile || requestUrl.pathname.endsWith('.html') ||
      requestUrl.pathname.endsWith('.json') || requestUrl.pathname.endsWith('.png')) {
    event.respondWith(
      caches.match(event.request).then(function(cached) {
        // Si está en caché, devolverlo inmediatamente
        if (cached) {
          // Actualizar en background para la próxima vez
          fetch(event.request).then(function(response) {
            if (response && response.status === 200) {
              caches.open(CACHE_NAME).then(function(cache) {
                cache.put(event.request, response);
              });
            }
          }).catch(function() {});
          return cached;
        }
        // Si no está en caché, buscar en red
        return fetch(event.request).then(function(response) {
          if (response && response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then(function(cache) {
              cache.put(event.request, responseClone);
            });
          }
          return response;
        }).catch(function() {
          // Sin red y sin caché — devolver index.html para navegación
          if (event.request.mode === 'navigate') {
            return caches.match('/Cancionero/index.html');
          }
          return new Response('Sin conexión', { status: 503 });
        });
      })
    );
    return;
  }

  // Para todo lo demás: Network First
  event.respondWith(
    fetch(event.request).then(function(response) {
      if (response && response.status === 200 && response.type === 'basic') {
        const responseClone = response.clone();
        caches.open(CACHE_NAME).then(function(cache) {
          cache.put(event.request, responseClone);
        });
      }
      return response;
    }).catch(function() {
      return caches.match(event.request).then(function(cached) {
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('/Cancionero/index.html');
        }
        return new Response('Sin conexión', { status: 503 });
      });
    })
  );
});

// Mensaje desde la app para forzar actualización
self.addEventListener('message', function(event) {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
  if (event.data === 'getVersion') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
