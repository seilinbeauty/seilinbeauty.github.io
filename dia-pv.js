/* 다이아 페이지별 방문 집계 (2026-11-29 커비)
   - 페이지마다 course_views/pv_{YYYY-MM-DD} 문서의 views.<페이지이름> 을 1 올립니다.
   - 같은 기기·같은 페이지는 30분에 1회만 셉니다(새로고침 중복 방지).
   - 로컬 테스트·자동화 브라우저, sb_notrack=1·dia_no_track=1 기기(영구 제외), 관리자·도현 님 본인 계정 로그인 기기는 세지 않습니다. (2026-12-31 강화)
   - 보안 규칙은 기존 course_views 규칙(views 맵만 허용)을 그대로 씁니다. */
(function(){
  var BASE = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/';
  var KEY = 'AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';
  var COLL = 'course_views';

  function kstDay(){ return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
  function slug(){
    var p = String(location.pathname || '').split('/').pop().toLowerCase();
    if(!p || p === 'index.html') return 'academy';
    if(p.indexOf('dia') !== 0) return 'etc';
    return p.replace(/\.html$/, '');
  }
  function vid(){
    try{
      var v = localStorage.getItem('dia_vid');
      if(v && /^[a-z0-9]{8,32}$/i.test(v)) return v;
      var r = '';
      try{ r = (crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g,'') : ''; }catch(e){}
      if(!r){
        var c = 'abcdef0123456789';
        for(var i=0;i<16;i++) r += c.charAt(Math.floor(Math.random()*c.length));
      }
      localStorage.setItem('dia_vid', r);
      return r;
    }catch(e){ return ''; }
  }
  var TEST_ACCOUNTS = {
    'test_join_salon': 1, 'test': 1, 'guest': 1,
    'seilin_beauty': 1, 'seilin_beauty.dia': 1,
    'seilin_beauty.pr': 1, 'seilin_beauty.chu': 1
  };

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
  function skip(){
    if(ntOff()) return true;
    try{
      var raw = localStorage.getItem('dia_login_member');
      if(raw){
        var m = null;
        try{ m = JSON.parse(raw); }catch(e0){ m = { insta: raw, id: raw, name: raw }; }
        var id = String((m && (m.insta || m.id || m.name || m.n)) || '').trim().toLowerCase().replace(/^@+/, '');
        if(TEST_ACCOUNTS[id] || /^test[_\-]/i.test(id)) return true;
      }
    }catch(e){}
    return false;
  }
  function hit(){
    if(skip() || !window.fetch) return;
    var k = slug();
    var ck = 'dia_pv_' + k;
    try{
      var last = Number(sessionStorage.getItem(ck) || 0);
      if(last && (Date.now() - last) < 1800000) return;
      sessionStorage.setItem(ck, String(Date.now()));
    }catch(e){}
    function commit(fields){
      var body = { writes: [{
        update: { name: 'projects/seilindia/databases/(default)/documents/' + COLL + '/pv_' + kstDay(), fields: {} },
        updateMask: { fieldPaths: [] },
        updateTransforms: fields
      }] };
      return fetch(BASE + 'documents:commit?key=' + KEY, {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    }
    var pageKey = k.replace(/[`~*\[\]\/]/g, '');
    try{
      commit([{ fieldPath: 'views.`' + pageKey + '`', increment: { integerValue: '1' } }]).catch(function(){});
      /* 익명 방문자(uv) — 기기당 하루 1회만 기록. 보안 규칙에서 uv 맵을 허용하기 전에는 403으로 조용히 무시됩니다. */
      var id = vid();
      var uvk = 'dia_uv_' + kstDay() + '_' + k;
      var isNew = false;
      try{
        if(id && !localStorage.getItem(uvk)){ localStorage.setItem(uvk, '1'); isNew = true; }
      }catch(e){}
      if(isNew){
        var vkey = 'v' + id.slice(0, 12).toLowerCase();
        commit([{ fieldPath: 'uv.`' + pageKey + '`.`' + vkey + '`', increment: { integerValue: '1' } }]).catch(function(){});
      }
    }catch(e){}
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hit);
  else hit();

  /* 유입 환경(카톡 인앱·인스타 인앱·홈화면 실행·일반 브라우저) 기록 (2026-12-23)
     - 다이아 페이지(dia*.html) 진입 시 세션당 1회만 셉니다(sessionStorage).
     - course_views/dia_channels_v1 의 views.__src__YYYYMMDD.<종류> 를 increment 트랜스폼으로 1 올립니다(동시 접속에도 덮어쓰기 없음).
     - 필드 이름은 Firestore 예약어 규칙(앞뒤를 __ 로 감싼 이름 금지) 때문에 __src__YYYYMMDD 형태를 씁니다(2026-12-23).
     - 로컬 테스트·자동화 브라우저·notrack 기기(skip)와 관리자·미리보기 페이지는 세지 않습니다. */
  function entryEnvOf(){
    try{
      var standalone = false;
      try{ standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }catch(e){}
      if(standalone) return 'standalone';
      var ua = navigator.userAgent || '';
      if(/KAKAOTALK/i.test(ua)) return 'kakao';
      if(/Instagram/i.test(ua)) return 'insta';
      return 'browser';
    }catch(e){ return 'browser'; }
  }
  function recordEntryEnv(){
    try{
      if(skip() || !window.fetch) return;
      var page = String(location.pathname || '').split('/').pop().toLowerCase() || 'index.html';
      if(page.indexOf('dia') !== 0 || !/\.html$/.test(page)) return;
      if(/^(dia-info|dia-pro-ops|dia-academy-ops|dia-editor|dia-pages-admin|dia-preview.*|dia-real-preview)\.html$/.test(page)) return;
      try{ if(sessionStorage.getItem('dia_entry_env_v1')) return; }catch(e){}
      var env = entryEnvOf();
      try{ sessionStorage.setItem('dia_entry_env_v1', env); }catch(e){}
      var dkey = '__src__' + kstDay().replace(/-/g, '');
      var body = { writes: [{
        update: { name: 'projects/seilindia/databases/(default)/documents/' + COLL + '/dia_channels_v1', fields: {} },
        updateMask: { fieldPaths: [] },
        updateTransforms: [
          { fieldPath: 'views.`' + dkey + '`.' + env, increment: { integerValue: '1' } },
          { fieldPath: 'views.`' + dkey + '`.at', setToServerValue: 'REQUEST_TIME' }
        ]
      }] };
      fetch(BASE + 'documents:commit?key=' + KEY, {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).catch(function(){});
      try{ if(typeof window.gtag === 'function'){ window.gtag('event', 'dia_entry_env', { entry_env: env }); } }catch(e){}
    }catch(e){}
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', recordEntryEnv);
  else recordEntryEnv();

  /* 아카데미 하위 페이지(지역·수강 안내 등) 수강 문의 클릭 집계 (2026-12-24)
     - 다이아 페이지(dia*.html)와 아카데미 홈(index.html — 자체 정밀 스크립트가 따로 있음)은 제외합니다.
     - 그 외 아카데미 페이지에서 카톡 문의 링크(pf.kakao.com)를 누르면 course_views/aca_ev_v1 의
       views.dYYYYMMDD.inq / inq_etc / inq_mo(pc) / inq_<유입> 을 1 올립니다(위치 분류는 index.html 스크립트 담당). */
  (function(){
    try{
      var page = String(location.pathname || '').split('/').pop().toLowerCase();
      if(!page || page === 'index.html' || !/\.html$/.test(page)) return;
      if(page.indexOf('dia') === 0) return;
      if(typeof window.fetch !== 'function') return;
      function acaChannel(){
        try{
          var q = String(location.search || '');
          var m = /[?&](?:utm_source|src|ref)=([^&#]*)/i.exec(q);
          var src = m ? decodeURIComponent(m[1]).toLowerCase() : '';
          var ref = String(document.referrer || '').toLowerCase();
          var host = ref.replace(/^https?:\/\//, '').split('/')[0];
          var own = String(location.hostname || '').toLowerCase();
          var ua = String(navigator.userAgent || '');
          if(/kakaotalk/i.test(ua)) return 'kakao';
          if(/instagram/i.test(ua)) return 'insta';
          if(/kakao|kakaotalk/.test(src) || /(^|\.)kakao\.com$/.test(host)) return 'kakao';
          if(/insta|ig\.me/.test(src) || /instagram\.com$/.test(host) || host === 'ig.me') return 'insta';
          if(/naver/.test(src) || /naver\.com$/.test(host)) return 'naver';
          if(/google/.test(src) || /google\./.test(host) || host === 'g.co') return 'google';
          if(src) return 'other';
          if(!host || host === own) return 'direct';
          return 'other';
        }catch(e){ return 'direct'; }
      }
      document.addEventListener('click', function(e){
        try{
          if(skip() || !window.fetch) return;
          var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
          if(!a) return;
          var href = a.getAttribute('href') || '';
          if(href.indexOf('pf.kakao.com') === -1) return;
          var dk = 'd' + kstDay().replace(/-/g, '');
          var ua = String(navigator.userAgent || '');
          var dv = /Mobi|Android|iPhone|iPad|iPod|Windows Phone/i.test(ua) ? 'mo' : 'pc';
          var ch = acaChannel();
          var p = 'views.' + dk + '.';
          var body = { writes: [{
            update: { name: 'projects/seilindia/databases/(default)/documents/' + COLL + '/aca_ev_v1', fields: {} },
            updateMask: { fieldPaths: [] },
            updateTransforms: [
              { fieldPath: p + 'inq', increment: { integerValue: '1' } },
              { fieldPath: p + 'inq_etc', increment: { integerValue: '1' } },
              { fieldPath: p + 'inq_' + dv, increment: { integerValue: '1' } },
              { fieldPath: p + 'inq_' + ch, increment: { integerValue: '1' } }
            ]
          }] };
          fetch(BASE + 'documents:commit?key=' + KEY, {
            method: 'POST', cache: 'no-store', keepalive: true,
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
          }).catch(function(){});
        }catch(ex){}
      }, true);
    }catch(e){}
  })();

  /* 아카데미 하위 페이지 모든 버튼·링크 클릭 집계 (2026-12-24 2차)
     - 다이아 페이지(dia*.html)와 아카데미 홈(index.html — index.html 자체 스크립트가 담당)은 제외합니다.
     - a, button, [role=button] 클릭을 course_views/aca_ev_v1 의 views.dYYYYMMDD 에 increment 로 기록:
       btn_all / btn_mo·pc · b_<카테고리> · bl_<고정 키(id·class·파일명 기반, 자유텍스트 없음)> */
  (function(){
    try{
      var page = String(location.pathname || '').split('/').pop().toLowerCase();
      if(!page || page === 'index.html' || !/\.html$/.test(page)) return;
      if(page.indexOf('dia') === 0) return;
      if(typeof window.fetch !== 'function') return;
      var dev = /Mobi|Android|iPhone|iPad|iPod|Windows Phone/i.test(String(navigator.userAgent || '')) ? 'mo' : 'pc';
      function catOf(t){
        var href = (t.getAttribute && t.getAttribute('href')) || '';
        var cl = (typeof t.className === 'string') ? t.className : '';
        if (href.indexOf('pf.kakao.com') !== -1) return 'kakao_inquiry';
        if (href.indexOf('curriculum.html') !== -1) return 'curriculum';
        if (href.indexOf('tel:') === 0) return 'ext_tel';
        if (/instagram\.com|ig\.me/i.test(href)) return 'ext_insta';
        if (/naver\.com|naver\.me/i.test(href)) return 'ext_naver';
        if (/^dia[^\/]*\.html/i.test(href)) return 'ext_dia';
        if (cl.indexOf('diag-opt') !== -1 || cl.indexOf('diag-copy') !== -1 || cl.indexOf('diag-reset') !== -1) return 'diag_btn';
        if (href.charAt(0) === '#' || (t.closest && t.closest('header, nav'))) return 'nav_menu';
        if (/^(?:\/(?:index\.html)?|index\.html)(?:[?#].*)?$/i.test(href)) return 'subpage_link';
        if (/\.html($|[?#])/i.test(href) || href.indexOf('/news/') === 0 || href.indexOf('news/') === 0) return 'subpage_link';
        if (t.closest && t.closest('.review-card, .review-item, .gallery-item, .gallery-grid')) return 'review_media';
        return 'etc_btn';
      }
      function keyOf(t){
        try{
          var id = String(t.id || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
          if (id) return id.slice(0, 22);
          var cl = (typeof t.className === 'string') ? t.className : '';
          var href = (t.getAttribute && t.getAttribute('href')) || '';
          var base = href.replace(/^https?:\/\/[^\/]+/i, '').split('?')[0].split('#')[0];
          if (href.indexOf('pf.kakao.com') !== -1) return 'kakao_btn';
          if (href.indexOf('curriculum.html') !== -1) return 'curriculum_link';
          if (href.charAt(0) === '#') return ('a_' + href.slice(1)).replace(/[^A-Za-z0-9_]/g, '').toLowerCase().slice(0, 20);
          var m = /(?:^|\/)([a-z0-9-]+)\.html/i.exec(base);
          if (m) return ('p_' + m[1]).replace(/-/g, '_').toLowerCase().slice(0, 22);
          if (cl) { var c = cl.split(/\s+/)[0].replace(/[^A-Za-z0-9]/g, '').toLowerCase(); if (c) return c.slice(0, 22); }
          return '';
        }catch(e){ return ''; }
      }
      document.addEventListener('click', function(e){
        try{
          if (skip() || !window.fetch) return;
          var t = e.target && e.target.closest ? e.target.closest('a, button, [role="button"]') : null;
          if (!t) return;
          var dk = 'd' + kstDay().replace(/-/g, '');
          var p = 'views.' + dk + '.';
          var cat = catOf(t);
          var keys = ['btn_all', 'btn_' + dev, 'b_' + cat];
          var k = keyOf(t);
          if (k) keys.push('bl_' + k);
          var ts = [];
          for (var i = 0; i < keys.length; i++) ts.push({ fieldPath: p + keys[i], increment: { integerValue: '1' } });
          var body = { writes: [{
            update: { name: 'projects/seilindia/databases/(default)/documents/' + COLL + '/aca_ev_v1', fields: {} },
            updateMask: { fieldPaths: [] },
            updateTransforms: ts
          }] };
          fetch(BASE + 'documents:commit?key=' + KEY, {
            method: 'POST', cache: 'no-store', keepalive: true,
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
          }).catch(function(){});
        }catch(ex){}
      }, true);
    }catch(e){}
  })();

  /* 전역 클릭 트래커 (2026-12-11) — 로그인 회원이 어떤 페이지에서 무엇을 눌렀는지 기록 */
  var _ckQueue = Promise.resolve();
  var _ckLast = '';
  var _ckLastAt = 0;
  function trackClick(e){
    try{
      if(skip() || !window.fetch) return;
      var page = String(location.pathname || '').split('/').pop() || 'index.html';
      if(page === 'dia-tools.html' || page === 'dia-course.html') return;
      var t = e.target;
      var el = t && t.closest ? t.closest('a, button, [role="button"], .crs-card, .shop-card, [data-view], summary, .tab, .nav-btn') : null;
      if(!el) return;
      var mem = '';
      try{
        var raw = localStorage.getItem('dia_login_member') || '';
        if(raw.charAt(0) === '{'){ var mo = JSON.parse(raw); mem = String((mo && (mo.insta || mo.id || mo.name)) || '').trim(); }
        else mem = raw.trim();
      }catch(ex){}
      if(!mem || mem === 'guest' || /세이린뷰티|seilin_beauty|test_join|layoutcheck|쀼쀼쀼/i.test(mem)) return;
      var label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-nick') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
      if(!label) label = el.tagName.toLowerCase();
      var sig = page + '|' + label;
      if(sig === _ckLast && (Date.now() - _ckLastAt) < 1200) return;
      _ckLast = sig; _ckLastAt = Date.now();
      var uKey = '__tool_logs__' + mem.replace(/[^a-zA-Z0-9가-힣_.]/g, '_');
      var FB_CH = BASE + 'documents/course_views/dia_channels_v1';
      var d = new Date(Date.now() + 9 * 3600000);
      var at = d.toISOString().slice(5, 10) + ' ' + d.toISOString().slice(11, 16);
      var entry = { at: at, t: 'page_click', a: page, q: label };
      _ckQueue = _ckQueue.then(function(){
        return fetch(FB_CH + '?key=' + KEY, { cache: 'no-store' })
          .then(function(r){ return r.ok ? r.json() : null; })
          .then(function(doc){
            var vf = doc && doc.fields && doc.fields.views && doc.fields.views.mapValue && doc.fields.views.mapValue.fields;
            var rawL = vf && vf[uKey] && vf[uKey].mapValue && vf[uKey].mapValue.fields && vf[uKey].mapValue.fields.logs && vf[uKey].mapValue.fields.logs.stringValue;
            var arr = [];
            try{ if(rawL) arr = JSON.parse(rawL) || []; }catch(ex){}
            if(!Array.isArray(arr)) arr = [];
            arr.unshift(entry);
            if(arr.length > 40) arr.length = 40;
            var fp = 'views.`' + uKey + '`';
            var fieldsObj = { views: { mapValue: { fields: {} } } };
            fieldsObj.views.mapValue.fields[uKey] = { mapValue: { fields: { logs: { stringValue: JSON.stringify(arr) }, at: { stringValue: at } } } };
            return fetch(FB_CH + '?updateMask.fieldPaths=' + encodeURIComponent(fp) + '&key=' + KEY, {
              method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: fieldsObj })
            });
          }).catch(function(){});
      }).catch(function(){});
    }catch(ex){}
  }
  document.addEventListener('click', trackClick, true);

  /* Microsoft Clarity (2026-12-22) — 프로젝트 zwoqofovmg
     - 이 스크립트(dia-pv.js)를 넣은 페이지에서 세션·히트맵을 함께 수집합니다.
     - index.html은 <head>에 공식 스니펫이 있어 window.clarity가 이미 정의되어 있으므로 중복으로 넣지 않습니다.
     - 내부 관리·업무방 페이지(dia-info, dia-pro-ops, dia-academy-ops, dia-editor, dia-pages-admin, messenger, parking, cd-test)에서는 실행하지 않습니다.
     - 로컬 테스트·notrack=1·자동화 브라우저·시험 계정은 위 skip() 규칙을 따라 수집하지 않습니다. */
  function initClarity(){
    try{
      if(window.clarity) return;
      var p = String(location.pathname || '').split('/').pop().toLowerCase() || 'index.html';
      if(/^(dia-info|dia-pro-ops|dia-academy-ops|dia-editor|dia-pages-admin|messenger|parking|cd-test)\.html$/.test(p)) return;
      if(skip()) return;
      (function(c,l,a,r,i,t,y){
          c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
          t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
          y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
      })(window, document, "clarity", "script", "zwoqofovmg");
    }catch(e){}
  }
  initClarity();
})();

/* Speculation Rules API (2026-12-22) — 내부 동일 도메인 .html 링크를 미리 불러와 페이지 이동을 빠르게 합니다.
   - HTMLScriptElement.supports('speculationrules')를 지원하는 브라우저에서만 삽입합니다.
   - 외부 링크(다른 도메인)·로그아웃 링크·관리자/비공개 페이지는 제외합니다.
   - dia*.html(커뮤니티 앱 페이지)은 페이지 조회 기록·Firestore 요청이 미리 실행되지 않도록 prerender에서 빼고 prefetch만 적용합니다. */
(function(){
  try{
    if(!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules'))) return;
    if(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname || '')) return;
    var page = (String(location.pathname || '').split('/').pop() || 'index.html').toLowerCase();
    /* 관리자·비공개 페이지에서는 규칙을 넣지 않습니다. */
    if(/^(dia-info|dia-pro-ops|dia-academy-ops|dia-editor|dia-pages-admin|parking|messenger|cd-test)\.html$/.test(page)) return;
    if(!document.head && !document.documentElement) return;
    var skipSelector = 'a[href="#logout"], a[href*="logout"], a[href*="signout"], a[data-no-speculation], a.no-prerender';
    var common = [
      { href_matches: '/*.html' },
      { not: { href_matches: '/dia-info.html*' } },
      { not: { href_matches: '/dia-pro-ops.html*' } },
      { not: { href_matches: '/dia-academy-ops.html*' } },
      { not: { href_matches: '/dia-editor.html*' } },
      { not: { href_matches: '/dia-pages-admin.html*' } },
      { not: { href_matches: '/parking.html*' } },
      { not: { href_matches: '/messenger.html*' } },
      { not: { href_matches: '/cd-test.html*' } },
      { not: { selector_matches: skipSelector } }
    ];
    var rules = {
      prefetch: [{
        source: 'document',
        where: { and: common },
        eagerness: 'moderate'
      }],
      prerender: [{
        source: 'document',
        where: { and: common.concat([{ not: { href_matches: '/dia*.html' } }]) },
        eagerness: 'moderate'
      }]
    };
    var s = document.createElement('script');
    s.type = 'speculationrules';
    s.textContent = JSON.stringify(rules);
    (document.head || document.documentElement).appendChild(s);
  }catch(e){}
})();

/* Cross-Document View Transitions API (2026-12-22) — 같은 출처 페이지 이동 시 화면을 부드럽게 전환합니다.
   - @view-transition { navigation: auto; } 규칙을 <style>로 주입합니다.
   - 같은 스타일이 이미 있으면(중복 로드·기존 스타일 포함) 다시 넣지 않습니다. */
(function(){
  try{
    if(document.getElementById('dia-view-transition')) return;
    var head = document.head || document.documentElement;
    if(!head) return;
    var styles = document.querySelectorAll ? document.querySelectorAll('style') : [];
    for(var i=0;i<styles.length;i++){
      if(styles[i] && styles[i].textContent && styles[i].textContent.indexOf('@view-transition') !== -1) return;
    }
    var st = document.createElement('style');
    st.id = 'dia-view-transition';
    st.textContent = '@view-transition { navigation: auto; }';
    head.appendChild(st);
  }catch(e){}
})();

/* 다중 탭 실시간 동기화 (BroadcastChannel API, 2026-12-22)
   - 다이아 페이지(dia*.html)에서 열린 탭끼리 로그인·계정 상태와 오늘 품앗이 참여/완료 상태를 맞춥니다.
   - 채널: 'dia_tab_sync_v1' · 메시지: { type: 'sync', reason: 'login' | 'today' | ... }
   - 한 탭에서 localStorage의 추적 키가 실제로 바뀌면(setItem/removeItem/clear 또는 storage 이벤트) 다른 탭으로 sync 메시지를 보냅니다.
   - 받은 탭은 값 서명(로그인 JSON의 at 같은 시각 값 제외)이 실제로 달라졌을 때만 1.5초 쿨다운으로 화면을 최신 상태로 다시 엽니다(location.reload).
     · input/textarea/select/contenteditable에 포커스가 있으면(작성 중) 포커스가 빠질 때까지 미룹니다.
     · 페이지가 열릴 때는 방송하지 않고, 다시 열린 뒤에도 값 서명이 그대로면 아무것도 하지 않으므로 A→B→A 무한 새로고침이 생기지 않습니다.
   - 관리자·미리보기 페이지(dia-info·dia-pro-ops·dia-academy-ops·dia-editor·dia-pages-admin·dia-preview*·dia-real-preview)는 제외합니다. */
(function(){
  try{
    if(window.__diaTabSyncV1) return;
    var page = String(location.pathname || '').split('/').pop().toLowerCase() || '';
    if(!/^dia.*\.html$/.test(page)) return;
    if(/^(dia-info|dia-pro-ops|dia-academy-ops|dia-editor|dia-pages-admin|dia-preview.*|dia-real-preview)\.html$/.test(page)) return;
    window.__diaTabSyncV1 = true;

    var CHANNEL_NAME = 'dia_tab_sync_v1';
    var COOLDOWN = 1500;
    var KEYS = ['dia_login_member', 'dia_login_member_bak', 'dia_sns_auth', 'dia_sns_linked_ig', 'dia_sns_need_ig', 'dia_sns_joined_ts', 'dia_sns_user', 'dia_link_done'];

    function isTracked(k){ return typeof k === 'string' && KEYS.indexOf(k) >= 0; }
    function reasonFor(k){
      if(k === null || typeof k === 'undefined') return 'clear';
      if(k === 'dia_link_done') return 'today';
      return 'login';
    }
    /* 저장 값 비교용 서명 — 로그인 JSON의 at 같은 시각 값은 빼서, 새로고침할 때마다 값이 바뀐 것처럼 보이지 않게 한다 */
    function sigOf(k, v){
      if(v === null || typeof v === 'undefined') return '';
      var s = String(v);
      if(k === 'dia_login_member' || k === 'dia_login_member_bak'){
        var t = s.trim();
        if(t.charAt(0) === '{'){
          try{
            var o = JSON.parse(t);
            if(o && typeof o === 'object') return 'j|' + String(o.n || o.nick || '') + '|' + String(o.i || o.insta || '');
          }catch(e){}
        }
        return 's|' + t;
      }
      if(k === 'dia_sns_auth' || k === 'dia_sns_user'){
        try{
          var sn = JSON.parse(s);
          if(sn && typeof sn === 'object'){
            var ks = Object.keys(sn).sort(), out = [];
            for(var i = 0; i < ks.length; i++){
              var kk = ks[i];
              if(/^(at|ts|time|updated|updatedat|exp|expires|expiresat)$/i.test(kk)) continue;
              var vv = sn[kk];
              if(vv === null || typeof vv === 'undefined') continue;
              out.push(kk + '=' + (typeof vv === 'object' ? JSON.stringify(vv) : String(vv)));
            }
            return out.join('&');
          }
        }catch(e2){}
        return s;
      }
      if(k === 'dia_link_done'){
        try{ return JSON.stringify(JSON.parse(s)); }catch(e3){ return s; }
      }
      return s;
    }
    function snap(){
      var out = [];
      for(var i = 0; i < KEYS.length; i++){
        var v = null;
        try{ v = localStorage.getItem(KEYS[i]); }catch(e){}
        out.push(KEYS[i] + '=' + sigOf(KEYS[i], v));
      }
      return out.join('\u0001');
    }

    var lastSnap = snap();
    var lastRefreshAt = 0;
    var pendingReason = null;
    var retryTimer = null;

    var bc = null;
    try{ if('BroadcastChannel' in window) bc = new BroadcastChannel(CHANNEL_NAME); }catch(e){ bc = null; }

    function sendSync(reason){
      if(!bc) return;
      try{ bc.postMessage({ type: 'sync', reason: reason || 'state', from: page, at: Date.now() }); }catch(e){}
    }
    function selfChanged(k){
      try{ lastSnap = snap(); }catch(e){}
      sendSync(reasonFor(k));
    }
    function isTyping(){
      try{
        var el = document.activeElement;
        if(!el || el === document.body || el === document.documentElement) return false;
        var tag = String(el.tagName || '').toUpperCase();
        if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if(el.isContentEditable) return true;
      }catch(e){}
      return false;
    }
    function refreshPage(reason){
      /* 페이지가 자체 갱신 함수를 제공하면 그것을 먼저 쓴다(없으면 새로고침) */
      try{
        if(typeof window.diaTabSyncRefresh === 'function'){ window.diaTabSyncRefresh(reason); return; }
      }catch(e){}
      try{ location.reload(); }catch(e2){}
    }
    function tryApply(reason){
      try{
        var cur = snap();
        if(cur === lastSnap){ pendingReason = null; return; }   /* 실제 값이 그대로면 아무것도 하지 않는다 */
        if(isTyping()){ pendingReason = reason || pendingReason || 'state'; return; } /* 입력 중이면 미룬다 */
        var now = Date.now();
        if(now - lastRefreshAt < COOLDOWN){                      /* 짧은 간격의 중복 메시지는 한 번만 처리 */
          pendingReason = reason || pendingReason || 'state';
          if(!retryTimer){
            retryTimer = setTimeout(function(){ retryTimer = null; if(pendingReason) tryApply(pendingReason); }, COOLDOWN - (now - lastRefreshAt) + 50);
          }
          return;
        }
        lastRefreshAt = now;
        pendingReason = null;
        lastSnap = cur;
        refreshPage(reason);
      }catch(e){}
    }

    if(bc){
      try{
        bc.onmessage = function(ev){
          try{
            var d = ev && ev.data;
            if(!d || d.type !== 'sync') return;
            tryApply(d.reason || 'sync');
          }catch(e){}
        };
      }catch(e){}
    }

    /* 같은 탭의 저장 변경 감지 — 브라우저 storage 이벤트는 다른 탭에서만 오므로, 쓰는 탭에서 직접 알린다 */
    try{
      var proto = window.Storage && window.Storage.prototype;
      if(proto){
        var origSet = proto.setItem, origRemove = proto.removeItem, origClear = proto.clear;
        proto.setItem = function(key, val){
          var changed = false;
          try{
            if(this === window.localStorage && isTracked(key)){
              var oldV = this.getItem(key);
              changed = (sigOf(key, oldV) !== sigOf(key, String(val)));
            }
          }catch(e){}
          var r = origSet.apply(this, arguments);
          if(changed) selfChanged(key);
          return r;
        };
        proto.removeItem = function(key){
          var had = false;
          try{
            if(this === window.localStorage && isTracked(key)) had = (this.getItem(key) !== null);
          }catch(e){}
          var r = origRemove.apply(this, arguments);
          if(had) selfChanged(key);
          return r;
        };
        proto.clear = function(){
          var had = false;
          try{
            if(this === window.localStorage){
              for(var i = 0; i < KEYS.length; i++){ if(this.getItem(KEYS[i]) !== null){ had = true; break; } }
            }
          }catch(e){}
          var r = origClear.apply(this, arguments);
          if(had) selfChanged(null);
          return r;
        };
      }
    }catch(e){}

    /* 다른 탭이 바꾼 저장 변경(storage 이벤트) — 값이 실제로 달라졌을 때만 다른 탭에도 알리고 화면을 맞춘다 */
    try{
      window.addEventListener('storage', function(e){
        try{
          if(!e) return;
          var k = e.key;
          if(k !== null && !isTracked(k)) return;
          if(snap() === lastSnap) return;   /* at 같은 시각 값만 바뀐 경우 등 — 실제 상태가 그대로면 무시 */
          sendSync(reasonFor(k));
          tryApply(reasonFor(k));
        }catch(err){}
      });
    }catch(e){}

    /* 입력 중이었다면 포커스가 빠질 때 미뤄 둔 동기화를 적용 */
    try{
      document.addEventListener('focusout', function(){
        if(!pendingReason) return;
        setTimeout(function(){ if(pendingReason && !isTyping()) tryApply(pendingReason); }, 80);
      }, true);
    }catch(e){}
    try{
      document.addEventListener('visibilitychange', function(){
        if(document.visibilityState === 'visible' && pendingReason && !isTyping()) tryApply(pendingReason);
      });
    }catch(e){}
    try{
      window.addEventListener('pageshow', function(e){ if(e && e.persisted) tryApply('pageshow'); });
    }catch(e){}
  }catch(e){}
})();
