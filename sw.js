const CACHE_NAME = 'nazzem-spatial-v3';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './vendor/three.module.min.js',
  './vendor/OrbitControls.js',
  './vendor/BufferGeometryUtils.js',
  './src/app.js',
  './src/FairMapEngine.js',
  './src/state.js',
  './src/i18n.js',
  './src/qr.js',
  './src/data/VenueSchema.js',
  './src/data/VenueLoader.js',
  './src/data/BundledVenues.js',
  './src/data/AssetRegistry.js',
  './src/core/AnalyticsInterface.js',
  './src/core/ResourceTracker.js',
  './src/core/RenderScheduler.js',
  './src/core/GraphicsQualityManager.js',
  './src/core/PerformanceOverlay.js',
  './src/engine3d/LODManager.js',
  './src/engine3d/ArchitectureBuilder.js',
  './src/engine3d/BoothFactory.js',
  './src/engine3d/FacilityFactory.js',
  './src/engine3d/CameraController.js',
  './src/engine3d/SelectionHighlighter.js',
  './src/engine3d/RouteRenderer3D.js',
  './src/engine3d/SmartLabelManager.js',
  './src/engine3d/Map3DEngine.js',
  './src/engine2d/Map2DEngine.js',
  './src/navigation/WayfindingEngine.js',
  './src/search/DiscoveryEngine.js',
  './src/ai/VoiceController.js',
  './src/ai/SpatialAssistant.js',
  './src/ingestion/FloorPlanIngestionPipeline.js',
  './src/extensions/SpatialExtensions.js',
  './src/studio/MapStudio.js',
  './src/ui/UIController.js',
  './data/venue.json',
  './data/booths.json',
  './data/facilities.json',
  './data/navgraph.json',
  './data/books.json',
  './data/venues/mall-avenue.json',
  './data/venues/medical-city.json',
  './data/venues/tech-hq.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only cache same-origin public static files and public venue JSON; never cache authenticated requests
  if (url.origin !== self.location.origin || req.headers.has('Authorization')) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(async () => {
        const exact = await caches.match(req);
        if (exact) return exact;
        if (req.mode === 'navigate' || req.destination === 'document') {
          return (await caches.match('./index.html')) || (await caches.match('./'));
        }
        return undefined;
      })
  );
});
