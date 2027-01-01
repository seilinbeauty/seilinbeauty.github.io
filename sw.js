self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function(e){
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).catch(function(){ return new Response(''); }));
});

/* ── 웹 푸시 알림 (2027-01-01) — 다이아 채팅·완료패스 지급 소식 ──
   Worker 가 보낸 { title, body, badge, url } 를 폰 상단 알림과 앱 아이콘 숫자 배지로 띄운다. */
self.addEventListener('push', function(e){
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  if (!d || typeof d !== 'object') d = {};
  var title = String(d.title || '다이아 커뮤니티');
  var opts = {
    body: String(d.body || ''),
    icon: '/dia-icon-192.png?v=1',
    badge: '/dia-icon-192.png?v=1',
    data: { url: String(d.url || '/dia-chat.html') }
  };
  var jobs = [self.registration.showNotification(title, opts)];
  var n = parseInt(d.badge, 10);
  try {
    if (isFinite(n) && n > 0) {
      if (self.registration.setAppBadge) jobs.push(self.registration.setAppBadge(n));
      else if (self.navigator && self.navigator.setAppBadge) jobs.push(self.navigator.setAppBadge(n));
    } else {
      if (self.registration.clearAppBadge) jobs.push(self.registration.clearAppBadge());
      else if (self.navigator && self.navigator.clearAppBadge) jobs.push(self.navigator.clearAppBadge());
    }
  } catch (err) {}
  e.waitUntil(Promise.all(jobs.map(function(p){ return Promise.resolve(p).then(function(){}, function(){}); })));
});

/* 알림을 누르면: 열려 있는 채팅 화면이 있으면 그 창을 앞으로(다른 대화면 그 대화로 이동), 없으면 새로 연다 */
self.addEventListener('notificationclick', function(e){
  try { if (e.notification) e.notification.close(); } catch (err) {}
  var data = e.notification ? e.notification.data : null;
  var url = (data && data.url) || '/dia-chat.html';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list){
      var hit = null;
      (list || []).forEach(function(c){
        if (hit) return;
        try {
          var u = new URL(c.url);
          if (u.origin === self.location.origin && u.pathname.indexOf('dia-chat') > -1) hit = c;
        } catch (err) {}
      });
      if (hit) {
        var target = '';
        try { target = new URL(url, self.location.origin).href; } catch (err) {}
        if (target && hit.url !== target && hit.navigate) {
          return hit.navigate(target).then(function(c){ return (c || hit).focus(); }, function(){ return hit.focus(); });
        }
        return hit.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
