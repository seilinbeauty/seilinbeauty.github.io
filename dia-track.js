/* 아카데미 전 페이지 방문 기록 (2026-12-26 커비)
   - 저장: course_views/aca_ev_v1 의 views.dYYYYMMDD.pg_<페이지>_pv / pg_<페이지>_uv / pg_<페이지>_ev_<이벤트>
     (documents:commit + increment 트랜스폼 · 동시 방문에도 덮어쓰기 없음 · 기존 보안규칙 views 맵 안에 저장)
   - 페이지 조회수(pv): 같은 기기·같은 페이지 30분에 1회(새로고침 중복 방지) · 방문자(uv): 기기당 하루 1회
   - 페이지 이벤트(이벤트 위임): board-charts.html 'PDF 받기' 클릭(pg_board_charts_html_ev_pdf),
     lash-lift-game.html '새로 시작'(ev_start)·'시술 완료'(ev_finish)·'다시 시술하기'(ev_again)
   - 로컬·자동화 브라우저(webdriver·HeadlessChrome 등)·?notrack=1(영구 플래그 sb_notrack=1) 기기·관리자/도현 님 본인 계정 로그인 기기,
     관리·미리보기 페이지(preview·*-ops·sb-* 등)는 세지 않습니다. (2026-12-31 제외 규칙 강화)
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
    return String(file).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }
  function kstDay(){ return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }

  /* 접속 집계 제외 공통 규칙 (2026-12-31 강화 · 커비)
     - 자동 검증 브라우저: navigator.webdriver=true · UA HeadlessChrome/Playwright/Puppeteer/PhantomJS/bot/crawl/spider
     - ?notrack=1 한 번 열면 이 기기는 영구 제외(localStorage sb_notrack=1 · 옛 키 dia_no_track=1 도 함께 기록) · ?notrack=0 이면 해제(sb_track_on=1)
     - 관리자·도현 님 본인 계정 흔적(dia_login_member·dia_login_member_bak·dia_sns_auth·dia_sns_user·dia_sns_linked_ig·운영센터 인증)이
       보이면 자동으로 sb_notrack=1 을 켜고 제외한다. dia-track.js·dia-pv.js·dia-fb.js·인라인 집계 블록이 같은 규칙을 쓴다. */
  var NT_OWNER_IDS = ['staff', '세이린뷰티', '문도현', '라현균', '쀼쀼쀼', 'seilin_beauty', 'seilin0_0', 'sei_lin0.0', 'rrkdwldl', 'seilin', 'test@gmail.com'];
  function ntOwnerText(v){
    var s = String(v == null ? '' : v).replace(/^@+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
    if(!s) return false;
    for(var i = 0; i < NT_OWNER_IDS.length; i++){
      var t = NT_OWNER_IDS[i];
      if(t === 'staff' || t === 'seilin' || t === 'test@gmail.com'){ if(s === t) return true; }
      else if(s.indexOf(t) !== -1) return true;
    }
    return false;
  }
  function ntOwnerScan(v, d){
    if(v == null) return false;
    if(typeof v === 'string'){
      var s = String(v).trim();
      if(s.charAt(0) === '{' || s.charAt(0) === '['){ try{ return ntOwnerScan(JSON.parse(s), (d || 0) + 1); }catch(e0){} }
      return ntOwnerText(s);
    }
    if(typeof v !== 'object' || (d || 0) > 2) return false;
    for(var k in v){ if(Object.prototype.hasOwnProperty.call(v, k) && ntOwnerScan(v[k], (d || 0) + 1)) return true; }
    return false;
  }
  function ntOwner(){
    try{
      var keys = ['dia_login_member', 'dia_login_member_bak', 'dia_sns_auth', 'dia_sns_user', 'dia_sns_linked_ig'];
      for(var i = 0; i < keys.length; i++){
        var a = null, b = null;
        try{ a = localStorage.getItem(keys[i]); }catch(e1){}
        if(a && ntOwnerScan(a, 0)) return true;
        try{ b = sessionStorage.getItem(keys[i]); }catch(e2){}
        if(b && ntOwnerScan(b, 0)) return true;
      }
      var ss = ['dia_ops_ss', 'dia_qna_admin', 'dia_staff_ok'];
      for(var j = 0; j < ss.length; j++){
        try{ if(sessionStorage.getItem(ss[j]) === '1') return true; }catch(e3){}
      }
    }catch(e4){}
    return false;
  }
  function ntOff(){
    try{
      if(!window.fetch) return true;
      if(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname || '')) return true;
      var q = location.search || '';
      if(/[?&]notrack=1(?:&|$)/.test(q)){
        try{ localStorage.setItem('sb_notrack', '1'); localStorage.setItem('dia_no_track', '1'); localStorage.removeItem('sb_track_on'); }catch(e0){}
        return true;
      }
      if(/[?&]notrack=0(?:&|$)/.test(q)){
        try{ localStorage.removeItem('sb_notrack'); localStorage.removeItem('dia_no_track'); localStorage.setItem('sb_track_on', '1'); }catch(e1){}
      }
      var force = false;
      try{
        if(localStorage.getItem('sb_notrack') === '1'){ try{ localStorage.setItem('dia_no_track', '1'); }catch(e2){} return true; }
        if(localStorage.getItem('dia_no_track') === '1'){ try{ localStorage.setItem('sb_notrack', '1'); }catch(e2b){} return true; }
        force = (localStorage.getItem('sb_track_on') === '1');
      }catch(e3){}
      if(!force && ntOwner()){
        try{ localStorage.setItem('sb_notrack', '1'); localStorage.setItem('dia_no_track', '1'); }catch(e4){}
        return true;
      }
      if(navigator.webdriver === true) return true;
      if(/HeadlessChrome|Playwright|Puppeteer|PhantomJS|\bbot\b|crawl|spider/i.test(navigator.userAgent || '')) return true;
    }catch(e9){ return true; }
    return false;
  }
  function trackOff(){ return ntOff(); }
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

  /* 광고 유입 IP 기록 (2026-12-30 · 커비 · 창고 mode=ip_log)
     - 광고 파라미터(n_media·n_query·n_keyword·NVKWD·NVADKWD·n_ad_group·NaPm·utm_source·gclid 등)로 들어오면 페이지마다 기록,
       일반 방문은 탭 세션의 첫 페이지만 1회 기록한다(시트 용량 절약).
     - 공인 IP 는 api64.ipify.org → api.ipify.org → cloudflare trace 순으로 3초 안에 조회하고,
       모두 실패하면 기록하지 않는다. 전부 비동기라 페이지 속도·기존 통계에는 영향이 없다.
     - 상태(정상/감시중/차단필요)와 차단후보 등재는 창고 Apps Script 가 같은 IP 누적 광고클릭으로 판정한다.
       (1회=정상 · 2~4회=감시중 · 5회 이상=차단필요) */
  try {
    if (!trackOff() && window.fetch) {
      var ipFile = fileName();
      if (!SKIPF.test(ipFile)) {
        (function(){
          var EXEC_IP = 'https://script.google.com/macros/s/AKfycbxLu7nD0RH1FkCKdmgQkP7AybLKit34KN9ISnuW_pHwYrLW7EaqsWddNWBSGWfJ0S-V5A/exec';
          var ADKEYS = ['n_media', 'n_query', 'n_rank', 'n_ad_group', 'n_ad', 'n_keyword', 'nvkwd', 'nvadkwd', 'nvar', 'napm', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'gclid'];
          var q = {};
          var parts = String(location.search || '').replace(/^\?/, '').split('&');
          for (var i = 0; i < parts.length; i++) {
            if (!parts[i]) continue;
            var kv = parts[i].split('=');
            var k = '';
            var v = '';
            try { k = decodeURIComponent((kv[0] || '').replace(/\+/g, ' ')).toLowerCase(); } catch(e0){ k = String(kv[0] || '').toLowerCase(); }
            try { v = decodeURIComponent((kv.slice(1).join('=') || '').replace(/\+/g, ' ')); } catch(e1){ v = kv.slice(1).join('='); }
            if (k && !q[k]) q[k] = v;
          }
          var ad = false;
          for (var j = 0; j < ADKEYS.length; j++) { if (q[ADKEYS[j]]) { ad = true; break; } }
          var kw = q['n_query'] || q['n_keyword'] || q['nvkwd'] || q['nvadkwd'] || q['utm_term'] || '';
          var media = '';
          if (q['n_media']) media = q['n_media'];
          else if (q['nvkwd'] || q['nvadkwd'] || q['nvar'] || q['napm'] || q['n_query'] || q['n_ad_group'] || q['n_ad'] || q['n_keyword'] || q['n_rank']) media = 'naver';
          else if (q['gclid']) media = 'google';
          else if (q['utm_source']) media = q['utm_source'];
          var grp = q['n_ad_group'] || q['utm_medium'] || '';
          var mediaStr = media ? (media + (grp ? (' / ' + grp) : '')) : (grp || '');

          if (!ad) {
            /* 일반 방문: 탭 세션당 1회(첫 페이지만) */
            try {
              if (sessionStorage.getItem('dia_iplog_s') === '1') return;
            } catch(e2){}
          }

          function trimIp(s) {
            s = String(s || '').trim();
            if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(s)) return s;
            if (s.length <= 64 && s.indexOf(':') !== -1 && /^[0-9a-fA-F:.]+$/.test(s)) return s;
            return '';
          }
          function timeout(ms, p) {
            return Promise.race([p, new Promise(function(res){ setTimeout(function(){ res(null); }, ms); })]);
          }
          function fromIpify(u) {
            return timeout(3000, fetch(u, { cache: 'no-store' }).then(function(r){ return r.json(); }).then(function(j){ return trimIp(j && j.ip); })).catch(function(){ return ''; });
          }
          function fromCf() {
            return timeout(3000, fetch('https://www.cloudflare.com/cdn-cgi/trace', { cache: 'no-store' }).then(function(r){ return r.text(); }).then(function(t){
              var m = /(?:^|\n)ip=([^\n]+)/.exec(t || '');
              return m ? trimIp(m[1]) : '';
            })).catch(function(){ return ''; });
          }
          function finish(ip) {
            if (!ip) return;
            try { sessionStorage.setItem('dia_iplog_s', '1'); } catch(e3){}
            var pg = String(location.pathname || '/').slice(0, 120) || '/';
            var url = EXEC_IP + '?mode=ip_log'
              + '&ip=' + encodeURIComponent(ip)
              + '&ad=' + (ad ? 'Y' : 'N')
              + '&kw=' + encodeURIComponent(kw)
              + '&page=' + encodeURIComponent(pg)
              + '&media=' + encodeURIComponent(mediaStr)
              + '&ua=' + encodeURIComponent(String(navigator.userAgent || ''))
              + '&ref=' + encodeURIComponent(String(document.referrer || ''));
            fetch(url, { mode: 'no-cors', keepalive: true, cache: 'no-store' }).catch(function(){});
          }
          fromIpify('https://api64.ipify.org?format=json').then(function(ip){
            if (ip) return ip;
            return fromIpify('https://api.ipify.org?format=json').then(function(ip2){
              if (ip2) return ip2;
              return fromCf();
            });
          }).then(finish).catch(function(){});
        })();
      }
    }
  } catch(e){}

  /* 회원별 페이지 방문 · 체류 시간 트래커 (course_views/dia_user_trace_v1) */
  try {
    if (trackOff()) return;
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
