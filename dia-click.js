/* 뷰티수강 카드 클릭 기록
   - 원장님 카드의 인스타그램·네이버·홈페이지 버튼과 작품 사진을 누르면 창고에 한 줄 남깁니다.
   - 저장하는 값: 원장님 인스타 아이디, 누른 곳, 익명 기기 번호. 이름·연락처는 보내지 않습니다.
   - 링크 이동과 사진 보기는 막지 않고, 저장에 실패해도 조용히 넘어갑니다.
   - 작업용 접속(?notrack=1, dia_no_track, 자동화 브라우저, 내 컴퓨터 미리보기)은 기록하지 않습니다. */
(function(){
  var EXEC = 'https://script.google.com/macros/s/AKfycbxLu7nD0RH1FkCKdmgQkP7AybLKit34KN9ISnuW_pHwYrLW7EaqsWddNWBSGWfJ0S-V5A/exec';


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
  function isLocal(){ return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname); }
  function isOff(){ return ntOff(); }
  function deviceId(){
    var v = '';
    try{ v = localStorage.getItem('dia_vid') || ''; }catch(e){}
    if(!v){
      v = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      try{ localStorage.setItem('dia_vid', v); }catch(e){}
    }
    return v;
  }
  function targetOf(el){
    if(el.matches('.crs-ph')) return 'photo';
    if(el.matches('.crs-act-map')) return 'naver';
    if(el.matches('.crs-act-home')) return 'homepage';
    if(el.matches('.crs-act-ig, .crs-ig')) return 'instagram';
    return '';
  }
  function instaOf(el){
    var card = el.closest('.crs-card');
    var own = el.getAttribute('data-insta') || (card && card.getAttribute('data-insta')) || '';
    if(!own && card){
      var inner = card.querySelector('[data-insta]');
      if(inner) own = inner.getAttribute('data-insta') || '';
    }
    return String(own).replace(/^@+/, '').trim();
  }
  function save(insta, target){
    // 내 컴퓨터 시험 때만 실제 저장 대신 시험 함수로 받는다
    if(isLocal() && typeof window.__DIA_CLICK_SINK__ === 'function'){
      window.__DIA_CLICK_SINK__({insta: insta, target: target, u: deviceId()});
      return;
    }
    if(isOff() || !window.fetch) return;
    if(window.DiaFB && DiaFB.hitClick){ try{ DiaFB.hitClick(insta); }catch(e){} }
    var url = EXEC + '?mode=click&insta=' + encodeURIComponent(insta) + '&target=' + target + '&u=' + encodeURIComponent(deviceId());
    fetch(url, {mode: 'no-cors', keepalive: true, cache: 'no-store'}).catch(function(){});
  }

  // 기존 인스타 이동 코드보다 먼저 기록만 하고, 이동은 그대로 둔다
  document.addEventListener('click', function(e){
    try{
      if(!e.target || !e.target.closest) return;
      var el = e.target.closest('.crs-card a.crs-ph, .crs-card a.crs-act, .crs-card a.crs-ig');
      if(!el) return;
      var target = targetOf(el), insta = instaOf(el);
      if(target && insta) save(insta, target);
    }catch(err){}
  }, true);
})();
