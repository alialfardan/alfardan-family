self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {});

// إشعار حقيقي من Firebase Cloud Messaging (يصل والموقع مغلق). رسائلنا «بيانات فقط»:
// { data: { title, body, url, tag } } ونعرضها هنا بأنفسنا بشعار الموقع واتجاه عربي.
self.addEventListener('push', (event) => {
  let d = {};
  try {
    const j = event.data ? event.data.json() : {};
    d = j.data || j.notification || j || {};
  } catch {
    d = { body: event.data ? event.data.text() : '' };
  }
  const title = String(d.title || 'عائلة الفردان').slice(0, 120);
  event.waitUntil(
    self.registration.showNotification(title, {
      body: String(d.body || '').slice(0, 500),
      icon: '/notification-icon.png',
      badge: '/notification-badge.png',
      dir: 'rtl',
      lang: 'ar',
      tag: d.tag || undefined,
      data: { url: typeof d.url === 'string' && /^\/(?![/\\])/.test(d.url) ? d.url : '/' }
    })
  );
});

// الضغط على إشعار العائلة: ينتقل إلى نافذة الموقع المفتوحة أو يفتحه على الصفحة المطلوبة
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          if (url !== '/' && 'navigate' in c) c.navigate(url).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
