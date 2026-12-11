// Service Worker — بيحفظ نسخة من البرنامج عشان يشتغل من غير نت.
// البيانات نفسها في IndexedDB ومش بتتلمس هنا، فالتحديثات متمسحش حاجة.
// عند أي تعديل في الملفات: غيّر رقم VERSION عشان الموبايل ياخد التحديث.
const VERSION = 'v3';
const CACHE = 'khotati-' + VERSION;
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/calc.js', './js/model.js', './js/store.js', './js/ui.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
];

// كل ملف بيتحفظ لوحده، فلو ملف واحد فشل الباقي بيتحفظ عادي
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(FILES.map(async (f) => {
      try {
        const res = await fetch(new Request(f, { cache: 'reload' }));
        if (res.ok) await cache.put(f, res.redirected ? new Response(await res.blob(), { headers: res.headers }) : res);
      } catch (_) { /* هيتحفظ أول ما يتطلب */ }
    }));
    // أول تثبيت بيشتغل على طول. التحديثات بتستنى زرار «حدّث» عشان الصفحة متتقفلش وانت بتكتب.
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('khotati-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // فتح الصفحة: من النسخة المحفوظة على طول، ومن النت لو مفيش نسخة
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = (await cache.match('./index.html')) || (await cache.match('./'));
      if (hit) return hit;
      try { return await fetch(req); } catch { return new Response('<h1 dir="rtl">مفيش نت، والبرنامج لسه متحفظش على الجهاز. افتحه مرة وانت متصل.</h1>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); }
    })());
    return;
  }

  // باقي الملفات: من النسخة المحفوظة، ولو مش موجودة تتجاب وتتحفظ
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && url.pathname.match(/\.(js|css|png|webmanifest|html)$/)) cache.put(req, res.clone());
    return res;
  })());
});
