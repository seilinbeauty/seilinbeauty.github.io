/* 전 페이지 카테고리/페이지별 방문자·조회수 집계 (2026-11-28 커비) */
(function(){
  try {
    if (!window.fetch) return;
    if (/[?&]notrack=1/.test(location.search)) {
      try { localStorage.setItem('dia_no_track', '1'); } catch(e){}
      return;
    }
    try {
      if (localStorage.getItem('dia_no_track') === '1') return;
    } catch(e){}
    if (navigator.webdriver) return;

    var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    var MAP = {
      'dia.html': 'dia_home',
      'dia-shop.html': 'dia_shop',
      'dia-shop-write.html': 'dia_shop',
      'dia-course.html': 'dia_course',
      'dia-my-course.html': 'dia_course',
      'dia-tools.html': 'dia_tools',
      'dia-guide.html': 'dia_guide',
      'dia-qna.html': 'dia_qna',
      'dia-mypage.html': 'dia_mypage',
      'dia-notice.html': 'dia_notice',
      'dia-board-notice.html': 'dia_notice',
      'dia-pass.html': 'dia_pass',
      'dia-rest.html': 'dia_rest',
      'dia-link.html': 'dia_link',
      'dia-info.html': 'dia_info',
      'index.html': 'academy_home',
      'parking.html': 'parking'
    };
    var pKey = MAP[file] || file.replace(/[^a-z0-9]/g, '_');

    var now = new Date();
    var kst = new Date(now.getTime() + 9 * 3600000);
    var day = kst.toISOString().slice(0, 10);

    var ssKey = 'dia_pt_' + day + '_' + pKey;
    var alreadyView = false;
    try {
      if (sessionStorage.getItem(ssKey)) alreadyView = true;
      else sessionStorage.setItem(ssKey, '1');
    } catch(e){}
    if (alreadyView) return;

    var visKey = 'dia_pv_' + day + '_' + pKey;
    var isNewVisitor = false;
    try {
      if (!localStorage.getItem(visKey)) {
        isNewVisitor = true;
        localStorage.setItem(visKey, '1');
      }
    } catch(e){}

    var FB_DOC = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/documents/course_views/dia_page_stats_v1';
    var FB_KEY = 'AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';

    fetch(FB_DOC + '?key=' + FB_KEY)
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(doc){
        var cur = 0, curU = 0;
        try {
          var dMap = doc && doc.fields && doc.fields.days && doc.fields.days.mapValue && doc.fields.days.mapValue.fields;
          var pMap = dMap && dMap[day] && dMap[day].mapValue && dMap[day].mapValue.fields;
          var item = pMap && pMap[pKey] && pMap[pKey].mapValue && pMap[pKey].mapValue.fields;
          if (item) {
            cur = parseInt((item.v && item.v.integerValue) || '0', 10) || 0;
            curU = parseInt((item.u && item.u.integerValue) || '0', 10) || 0;
          }
        } catch(e){}

        var nextV = cur + 1;
        var nextU = curU + (isNewVisitor ? 1 : 0);
        if (nextU < 1) nextU = 1;

        var body = { fields: { days: { mapValue: { fields: {} } } } };
        body.fields.days.mapValue.fields[day] = { mapValue: { fields: {} } };
        body.fields.days.mapValue.fields[day].mapValue.fields[pKey] = {
          mapValue: {
            fields: {
              v: { integerValue: String(nextV) },
              u: { integerValue: String(nextU) }
            }
          }
        };
        var mask = 'updateMask.fieldPaths=' + encodeURIComponent('days.' + day + '.' + pKey);
        return fetch(FB_DOC + '?' + mask + '&key=' + FB_KEY, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
      })
      .catch(function(){});
  } catch (e) {}

  /* 회원별 페이지 방문 · 체류 시간 트래커 (course_views/dia_user_trace_v1) */
  try {
    if (!window.fetch) return;
    if (localStorage.getItem('dia_no_track') === '1') return;
    if (navigator.webdriver) return;
    var uNick = '';
    try { uNick = String(localStorage.getItem('dia_login_member') || localStorage.getItem('dia_login_member_bak') || '').trim(); } catch(e){}
    if (!uNick) {
      try {
        var sa = JSON.parse(localStorage.getItem('dia_sns_auth') || 'null');
        if (sa && (sa.nick || sa.name)) uNick = String(sa.nick || sa.name).trim();
      } catch(e){}
    }
    if (!uNick || uNick === 'guest') return;

    var file2 = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    var TRACE_URL = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/documents/course_views/dia_channels_v1';
    var TRACE_KEY = 'AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';
    var uKey = '__trace__' + uNick.replace(/[^a-zA-Z0-9가-힣_.]/g, '_');
    var startMs = Date.now();
    var kstNow = new Date(startMs + 9 * 3600000);
    var atStr = kstNow.toISOString().slice(5, 16).replace('T', ' ');
    var recId = String(startMs) + '_' + Math.random().toString(36).slice(2, 6);
    var savedOnce = false;
    var existingList = [];

    function pushTrace(secVal, useKeepalive){
      var list = existingList.slice();
      var found = false;
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === recId) { list[i].sec = secVal; found = true; break; }
      }
      if (!found) {
        list.unshift({ id: recId, at: atStr, p: file2, sec: secVal });
        if (list.length > 30) list = list.slice(0, 30);
      }
      var body = { fields: { views: { mapValue: { fields: {} } } } };
      body.fields.views.mapValue.fields[uKey] = {
        mapValue: {
          fields: {
            nick: { stringValue: uNick },
            logs: { stringValue: JSON.stringify(list) }
          }
        }
      };
      var mask = 'updateMask.fieldPaths=' + encodeURIComponent('views.' + uKey);
      fetch(TRACE_URL + '?' + mask + '&key=' + TRACE_KEY, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: !!useKeepalive
      }).catch(function(){});
    }

    fetch(TRACE_URL + '?key=' + TRACE_KEY, { cache: 'no-store' })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(doc){
        try {
          var uMap = doc && doc.fields && doc.fields.views && doc.fields.views.mapValue && doc.fields.views.mapValue.fields;
          var rawLogs = uMap && uMap[uKey] && uMap[uKey].mapValue && uMap[uKey].mapValue.fields && uMap[uKey].mapValue.fields.logs && uMap[uKey].mapValue.fields.logs.stringValue;
          if (rawLogs) existingList = JSON.parse(rawLogs) || [];
        } catch(e){ existingList = []; }
        savedOnce = true;
        pushTrace(1, false);
      })
      .catch(function(){});

    function flushStay(){
      if (!savedOnce) return;
      var sec = Math.max(1, Math.min(3600, Math.round((Date.now() - startMs) / 1000)));
      pushTrace(sec, true);
    }
    document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'hidden') flushStay(); });
    window.addEventListener('pagehide', flushStay);
  } catch(e){}
})();
