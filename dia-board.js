/* 알림장 게시판 — 운영 센터에서 쓴 글을 파이어스토어(board_posts)에서 읽어 옵니다. (2026-11-26 커비)
   · 글쓰기·지우기는 운영 센터(비밀번호 0423)에서만 — dia-fb.js 의 addBoardPost · delBoardPost
   · 문서 모양: board_posts/{id} = { id, title, body, date:'YYYY-MM-DD', createdAt, chk, chkDel }
   · 목록은 최신순(createdAt 내림차순). 글이 없으면 '새 소식이 없습니다'.
   · 완료패스·휴식·가이드 안내 3건은 알림장 목록에 넣지 않습니다(kind 로 걸러 냅니다).
   · 홈 PC 패널(dia.html) · 공지사항 하단(dia-notice.html) · 게시판 페이지(dia-board-notice.html) · 운영 센터(dia-info.html)가 함께 씁니다. */
(function(){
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

  var BASE = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/';
  var KEY = 'AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';
  var COLL = 'board_posts';
  var CACHE_KEY = 'dia_board_cache_v2';
  var HIDE = { '완료패스': 1, '휴식': 1, '가이드': 1 };

  var posts = [];       // 전체 글 (최신순)
  var loaded = false;   // 한 번 읽었거나 읽기 실패로 결론냈으면 true (되풀이 요청 금지)
  var pLoad = null;
  var waiters = [];
  var LIMIT = 12000;    // 12초 안에 응답이 없으면 읽기 실패로 본다

  function esc(s){
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function sv(f, k){ return (f && f[k] && f[k].stringValue) || ''; }

  function parseDoc(doc){
    var f = doc.fields || {};
    var id = sv(f, 'id') || String(doc.name || '').split('/').pop();
    var createdAt = (f.createdAt && f.createdAt.timestampValue) || '';
    return {
      id: id,
      title: sv(f, 'title'),
      body: sv(f, 'body'),
      date: sv(f, 'date'),
      kind: sv(f, 'kind'),
      chkDel: sv(f, 'chkDel'),
      createdAt: createdAt,
      ts: Date.parse(createdAt) || 0
    };
  }
  function newer(a, b){
    if (b.ts !== a.ts) return b.ts - a.ts;
    return a.id < b.id ? 1 : (a.id > b.id ? -1 : 0);
  }
  // 알림장에 보이는 글 (완료패스·휴식·가이드 3건 제외)
  function visible(){ return posts.filter(function(p){ return !HIDE[p.kind]; }); }

  function notify(){
    var now = visible();
    var list = waiters.slice();
    waiters = [];
    for (var i = 0; i < list.length; i++){
      try{ list[i](now); }catch(e){}
    }
  }

  function load(force){
    if (loaded && !force) return Promise.resolve(visible());
    if (pLoad && !force) return pLoad;
    var url = BASE + 'documents/' + COLL + '?pageSize=300&key=' + KEY;
    var opt = { cache: 'no-store' };
    var ctl = window.AbortController ? new AbortController() : null;
    if (ctl) opt.signal = ctl.signal;
    var timer = setTimeout(function(){ if (ctl){ try{ ctl.abort(); }catch(e){} } }, LIMIT);
    pLoad = fetch(url, opt).then(function(r){
      clearTimeout(timer);
      if (!r.ok) throw new Error('fb');
      return r.json();
    }).then(function(d){
      var arr = ((d && d.documents) || []).map(parseDoc);
      arr.sort(newer);
      posts = arr;
      loaded = true;
      pLoad = null;
      try{ localStorage.setItem(CACHE_KEY, JSON.stringify(arr.slice(0, 300))); }catch(e){}
      notify();
      return visible();
    }, function(){
      clearTimeout(timer);
      pLoad = null;
      if (!loaded){
        try{
          var c = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
          if (c && c.length) posts = c;
        }catch(e){}
        loaded = true;   // 실패해도 다시 되풀이해 요청하지 않는다 (다음에 force 로 다시 읽음)
      }
      notify();
      return visible();
    });
    return pLoad;
  }

  // 글이 준비되면 cb(목록)을 부릅니다. 이미 읽었으면 바로.
  function ready(cb){
    if (loaded) { cb(visible()); return; }
    waiters.push(cb);
    load();
  }

  // 게시판 페이지 — 10줄씩, 줄을 누르면 내용이 그 자리에서 펼쳐집니다.
  // opt.onEdit(글, 버튼)·opt.onDelete(글, 버튼) 을 넣으면 각 글 아래에 '수정'·'삭제' 버튼이 붙습니다(스태프 전용).
  function hitView(pid){
    var id = String(pid || '').replace(/`/g, '').trim();
    if (!id) return Promise.resolve(false);
    if (ntOff()) return Promise.resolve(false);
    var ck = 'dia_bv_' + id;
    try{
      var last = Number(sessionStorage.getItem(ck) || 0);
      if (last && (Date.now() - last) < 1800000) return Promise.resolve(false);
      sessionStorage.setItem(ck, String(Date.now()));
    }catch(e){}
    return fetch(BASE + 'documents:commit?key=' + KEY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        writes: [{
          update: { name: 'projects/seilindia/databases/(default)/documents/board_views/counts', fields: {} },
          updateMask: { fieldPaths: [] },
          updateTransforms: [{ fieldPath: 'views.`' + id + '`', increment: { integerValue: '1' } }]
        }]
      })
    }).then(function(r){ return r.ok; }, function(){ return false; });
  }

  function getViews(){
    return fetch(BASE + 'documents/board_views/counts?key=' + KEY, { cache: 'no-store' })
      .then(function(r){ return r.ok ? r.json() : null; }, function(){ return null; })
      .then(function(d){
        var out = {};
        var vm = (d && d.fields && d.fields.views && d.fields.views.mapValue && d.fields.views.mapValue.fields) || {};
        for (var k in vm){
          out[k] = Number(vm[k].integerValue || vm[k].doubleValue || 0) || 0;
        }
        return out;
      }, function(){ return {}; });
  }

  function renderBoard(el, pager, page, opt){
    if (!el) return;
    if (!loaded){
      el.innerHTML = '<div class="bd-empty">불러오는 중…</div>';
      load().then(function(){ renderBoard(el, pager, page, opt); });
      return;
    }
    var canEdit = !!(opt && typeof opt.onEdit === 'function');
    var canDel = !!(opt && typeof opt.onDelete === 'function');
    var src = visible();
    var size = 10, total = src.length;
    var pages = Math.max(1, Math.ceil(total / size));
    page = Math.min(Math.max(1, page || 1), pages);
    var start = (page - 1) * size;
    var list = src.slice(start, start + size);

    if (!list.length){
      el.innerHTML = '<div class="bd-empty">새 소식이 없습니다</div>';
    } else {
      el.innerHTML = list.map(function(p, i){
        var no = total - (start + i);
        var vid = 'bdBody_' + p.id.replace(/[^A-Za-z0-9_-]/g, '');
        var pid = esc(p.id);
        return '<div class="bd-item">'
          + '<button type="button" class="bd-row" aria-expanded="false" data-body="' + vid + '" data-pid="' + pid + '">'
          + '<span class="bd-no">' + no + '</span>'
          + '<span class="bd-tt">' + esc(p.title) + '</span>'
          + '<span class="bd-dt">' + esc(p.date) + '</span>'
          + '</button>'
          + '<div class="bd-body" id="' + vid + '" hidden><div class="bd-body-in">' + esc(p.body) + '</div></div>'
          + ((canEdit || canDel) ? '<div class="bd-staff">'
              + (canEdit ? '<button type="button" class="bd-edit" data-edit="' + pid + '">수정</button>' : '')
              + (canDel ? '<button type="button" class="bd-del" data-del="' + pid + '">삭제</button>' : '')
              + '</div>' : '')
          + '</div>';
      }).join('');
      var btns = el.querySelectorAll('.bd-row');
      for (var i = 0; i < btns.length; i++){
        btns[i].addEventListener('click', function(){
          var body = document.getElementById(this.getAttribute('data-body'));
          if (!body) return;
          var open = !body.hidden;
          body.hidden = open;
          this.setAttribute('aria-expanded', open ? 'false' : 'true');
          if (!open) hitView(this.getAttribute('data-pid'));
        });
      }
      if (canEdit || canDel){
        var pick = function(id){
          for (var m = 0; m < list.length; m++){ if (list[m].id === id) return list[m]; }
          return null;
        };
        var ebtns = el.querySelectorAll('.bd-edit');
        for (var k = 0; k < ebtns.length; k++){
          ebtns[k].addEventListener('click', function(){
            var post = pick(this.getAttribute('data-edit'));
            if (post) opt.onEdit(post, this);
          });
        }
        var dbtns = el.querySelectorAll('.bd-del');
        for (var d = 0; d < dbtns.length; d++){
          dbtns[d].addEventListener('click', function(){
            var post = pick(this.getAttribute('data-del'));
            if (post) opt.onDelete(post, this);
          });
        }
      }
    }

    if (pager){
      var h = '';
      for (var p = 1; p <= pages; p++){
        h += '<button type="button" class="bd-pg' + (p === page ? ' is-on' : '') + '" data-pg="' + p + '">' + p + '</button>';
      }
      pager.innerHTML = pages > 1 ? h : '';
      var pbtns = pager.querySelectorAll('.bd-pg');
      for (var j = 0; j < pbtns.length; j++){
        pbtns[j].addEventListener('click', function(){
          renderBoard(el, pager, Number(this.getAttribute('data-pg')), opt);
        });
      }
    }
  }

  window.DiaBoard = {
    load: load,
    ready: ready,
    renderBoard: renderBoard,
    getViews: getViews,
    hitView: hitView,
    esc: esc,
    all: function(){ return posts.slice(); },
    get list(){ return visible(); }
  };
})();
