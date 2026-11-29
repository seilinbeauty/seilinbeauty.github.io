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
  function skip(){
    if(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return true;
    if(navigator.webdriver === true) return true;
    try{ if(localStorage.getItem('dia_no_track') === '1') return true; }catch(e){}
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
    var body = { writes: [{
      update: { name: 'projects/seilindia/databases/(default)/documents/' + COLL + '/pv_' + kstDay(), fields: {} },
      updateMask: { fieldPaths: [] },
      updateTransforms: [{ fieldPath: 'views.`' + k.replace(/`/g, '') + '`', increment: { integerValue: '1' } }]
    }] };
    try{
      fetch(BASE + 'documents:commit?key=' + KEY, {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).catch(function(){});
    }catch(e){}
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hit);
  else hit();
})();
