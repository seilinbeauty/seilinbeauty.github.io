/* 다이아 페이지별 방문 집계 (2026-11-29 커비)
   - 페이지마다 course_views/pv_{YYYY-MM-DD} 문서의 views.<페이지이름> 을 1 올립니다.
   - 같은 기기·같은 페이지는 30분에 1회만 셉니다(새로고침 중복 방지).
   - 로컬 테스트·자동화 브라우저, dia_no_track=1 기기는 세지 않습니다.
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
  function skip(){
    if(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return true;
    if(navigator.webdriver === true) return true;
    if(/HeadlessChrome|Playwright|Puppeteer|PhantomJS|bot|crawler|spider/i.test(navigator.userAgent || '')) return true;
    try{
      if(/[?&]notrack=1(?:&|$)/.test(location.search || '')){
        localStorage.setItem('dia_no_track', '1');
        return true;
      }
      if(localStorage.getItem('dia_no_track') === '1') return true;
      var raw = localStorage.getItem('dia_login_member');
      if(raw){
        var m = JSON.parse(raw);
        var id = String((m && (m.insta || m.id || m.name)) || '').trim().toLowerCase().replace(/^@+/, '');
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
