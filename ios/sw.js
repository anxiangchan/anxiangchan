/* 安祥禅 · 电子书 网页版 Service Worker —— 预缓存全部资源，离线可用 */
var CACHE = 'anxiang-ebook-web-1.11.11-558eee57';
var FILES = ["app.css", "app.js", "apple-touch-icon.png", "ask_index.json", "audio_dabeizhou_teacher.mp3", "audio_xinjing_teacher.mp3", "books_airen.json", "books_axc1.json", "books_axc2.json", "books_axc3.json", "books_dabeizhou.json", "books_gc.json", "books_jiehuo.json", "books_jingang.json", "books_shixiu.json", "books_shujian.json", "books_tanjing.json", "books_xinjing.json", "books_xinyao.json", "books_zaahan.json", "books_zhengfa.json", "catalog.json", "daily.json", "diary_art_bamboo.jpg", "diary_art_gold.jpg", "diary_art_lotus.jpg", "diary_art_moon.jpg", "diary_art_plum.jpg", "diary_art_qingshi.jpg", "diary_art_xuan.jpg", "fonts_LXGWWenKaiLite-Regular.woff2", "icon-192.png", "icon-512.png", "img_bg_default.jpg", "index.html", "manifest.webmanifest", "pinyin_map.js", "trad_map.js", "web-shim.js"];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    var core = ["index.html", "app.css", "app.js", "web-shim.js", "catalog.json", "pinyin_map.js", "trad_map.js", "daily.json", "ask_index.json", "manifest.webmanifest"];
    return c.addAll(core).then(function () {
      return Promise.all(FILES.filter(function (f) { return core.indexOf(f) < 0; }).map(function (f) {
        return c.add(f).catch(function () {});
      }));
    });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.map(function (k) { return k !== CACHE ? caches.delete(k) : null; }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u; try { u = new URL(req.url); } catch (err) { return; }
  if (u.origin !== self.location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic') {
        var cp = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, cp); });
      }
      return res;
    }).catch(function () {
      return caches.match('index.html');
    });
  }));
});
