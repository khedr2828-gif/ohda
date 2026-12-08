// Service worker — تطبيق مصروفات العهد (PWA)
// - صفحة التطبيق نفسها: من النت الأول دايماً (أي تحديث يوصل على طول)، ولو مفيش نت: آخر نسخة محفوظة.
// - المكتبات (jsDelivr) والخطوط: إصداراتها ثابتة، فبتتحفظ وتتجاب من الجهاز (أسرع).
// - طلبات السيرفر (Apps Script) ما بتعديش من هنا خالص — مفيش أي بيانات موظفين أو مصروفات بتتحفظ على الجهاز.
const VER = 'ohda-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];
const OFFLINE_HTML = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>مصروفات العهد</title><body style="font-family:system-ui,Tahoma;background:#F4F6F5;color:#0F1B2D;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;margin:0;padding:24px">' +
  '<div><h2 style="color:#0B6E4F">مفيش اتصال بالإنترنت</h2><p>اتأكد من النت وحاول تاني.</p>' +
  '<button onclick="location.reload()" style="min-height:48px;padding:0 24px;border:0;border-radius:14px;background:#0B6E4F;color:#fff;font:inherit;font-size:16px">إعادة المحاولة</button></div></body></html>';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VER).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VER).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const isLib = (u) => u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const same = u.origin === self.location.origin;
  if (!same && !isLib(u)) return; // السيرفر وأي حاجة تانية: من غير تدخل

  // المكتبات والخطوط: من الجهاز لو موجودة، وإلا من النت وتتحفظ
  if (isLib(u)) {
    e.respondWith(caches.open(VER).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
    return;
  }

  // ملفات التطبيق: من النت الأول، ولو فشل: المحفوظ
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VER).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit ||
    (req.mode === 'navigate' ? caches.match('./index.html').then((h) => h || new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })) : Response.error()))));
});
