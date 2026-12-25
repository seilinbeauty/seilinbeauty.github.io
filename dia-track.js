/* 아카데미 전 페이지 방문 기록 (2026-12-26 커비)
   - 저장: course_views/aca_ev_v1 의 views.dYYYYMMDD.pg_<페이지>_pv / pg_<페이지>_uv / pg_<페이지>_ev_<이벤트>
     (documents:commit + increment 트랜스폼 · 동시 방문에도 덮어쓰기 없음 · 기존 보안규칙 views 맵 안에 저장)
   - 페이지 조회수(pv): 같은 기기·같은 페이지 30분에 1회(새로고침 중복 방지) · 방문자(uv): 기기당 하루 1회
   - 페이지 이벤트(이벤트 위임): board-charts.html 'PDF 받기' 클릭(pg_board_charts_html_ev_pdf),
     lash-lift-game.html '새로 시작'(ev_start)·'시술 완료'(ev_finish)·'다시 시술하기'(ev_again)
   - 로컬·자동화 브라우저·?notrack=1·dia_no_track 기기, 관리·미리보기 페이지(preview·*-ops·sb-* 등)는 세지 않습니다.
   - 페이지 이름(pg_ 키)은 파일 이름을 영문 슬러그로 바꾼 것이고, 한글 표시명은 dia-academy-ops.html 이 담당합니다. */
(function(){
  var BASE = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/';
  var KEY = 'AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';
  var EV_DOC = 'projects/seilindia/databases/(default)/documents/course_views/aca_ev_v1';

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
  var SKIPF = /^(dia-info|dia-editor|dia-preview.*|dia-real-preview|dia-academy-ops|dia-pro-ops|dia-pages-admin|dia-workspace|sb-.*|cd-test|messenger|preview-.*|index-v124.*|naverfc.*)\.html$/;

  function fileName(){
    return (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  }
  function slugOf(file){
    if (Object.prototype.hasOwnProperty.call(MAP, file)) return MAP[file];
    return String(file).replace(/\.html$/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }
  function kstDay(){ return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
  function trackOff(){
    try {
      if (!window.fetch) return true;
      if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname || '')) return true;
      if (navigator.webdriver === true) return true;
      if (/HeadlessChrome|Playwright|Puppeteer|PhantomJS|\bbot\b|crawler|spider/i.test(navigator.userAgent || '')) return true;
      if (/[?&]notrack=1(?:&|$)/.test(location.search || '')) {
        try { localStorage.setItem('dia_no_track', '1'); } catch(e){}
        return true;
      }
      try { if (localStorage.getItem('dia_no_track') === '1') return true; } catch(e){}
    } catch(e){ return true; }
    return false;
  }
  function send(keys){
    try {
      if (!keys || !keys.length) return;
      var ts = [];
      for (var i = 0; i < keys.length; i++) ts.push({ fieldPath: keys[i], increment: { integerValue: '1' } });
      var body = { writes: [{
        update: { name: EV_DOC, fields: {} },
        updateMask: { fieldPaths: [] },
        updateTransforms: ts
      }] };
      fetch(BASE + 'documents:commit?key=' + KEY, {
        method: 'POST', cache: 'no-store', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).catch(function(){});
    } catch(e){}
  }

  /* 페이지뷰(pv) · 방문자(uv) */
  try {
    if (!trackOff()) {
      var file = fileName();
      if (!SKIPF.test(file)) {
        var slug = slugOf(file);
        var day = kstDay();
        var dkey = 'd' + day.replace(/-/g, '');
        var prefix = 'views.' + dkey + '.pg_' + slug;
        var keys = [];
        var doPv = true;
        try {
          var last = Number(sessionStorage.getItem('dia_pg_pv_' + day + '_' + slug) || 0);
          if (last && (Date.now() - last) < 1800000) doPv = false;
          else sessionStorage.setItem('dia_pg_pv_' + day + '_' + slug, String(Date.now()));
        } catch(e){}
        if (doPv) keys.push(prefix + '_pv');
        try {
          if (!localStorage.getItem('dia_pg_uv_' + day + '_' + slug)) {
            localStorage.setItem('dia_pg_uv_' + day + '_' + slug, '1');
            keys.push(prefix + '_uv');
          }
        } catch(e){ keys.push(prefix + '_uv'); }
        if (keys.length) send(keys);
      }
    }
  } catch(e){}

  /* 페이지별 주요 행동 (이벤트 위임 · 기존 동작을 막지 않도록 캡처 단계에서 읽기만 함) */
  try {
    document.addEventListener('click', function(e){
      try {
        if (trackOff()) return;
        var f = fileName();
        if (SKIPF.test(f)) return;
        if (f !== 'board-charts.html' && f !== 'lash-lift-game.html') return;
        var t = e.target && e.target.closest ? e.target.closest('a, button') : null;
        if (!t) return;
        var ev = '';
        if (f === 'board-charts.html') {
          var href = (t.getAttribute && t.getAttribute('href')) || '';
          if ((typeof t.className === 'string' && t.className.indexOf('chart-btn-dl') !== -1) || /\.pdf($|[?#])/i.test(href)) ev = 'pdf';
        } else if (f === 'lash-lift-game.html') {
          if (t.id === 'resetBtn') ev = 'start';
          else if (t.id === 'againBtn') ev = 'again';
          else if (t.id === 'finishBtn') ev = 'finish';
        }
        if (!ev) return;
        var dkey2 = 'd' + kstDay().replace(/-/g, '');
        send(['views.' + dkey2 + '.pg_' + slugOf(f) + '_ev_' + ev]);
      } catch(ex){}
    }, true);
  } catch(e){}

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
