/* SB 매니저 공용 모듈 (2026-12-24)
   - sb-manager.html(회원용) · sb-manager-ops.html(운영진용) 이 함께 씁니다.
   - 저장소: Firestore course_views (익명 읽기·views 맵 쓰기만 허용된 기존 규칙 그대로 사용)
       · 승인 목록 : course_views/sb_mgr_access_v1  → views.a_<safeKey>=1/0, views.r_<safeKey>=1/0
       · 회원 기록 : course_views/sbmgr_<safeKey>   → views.d(업무일지·출퇴근 JSON) · views.c(진단서 신청 JSON) · views.at
       · 공통 지시 : course_views/sb_mgr_common_v1   → views.rules(규칙 JSON 배열 문자열) · views.at
   - safeKey 규칙은 sb-manager.html 과 sb-manager-ops.html 이 이 파일 하나를 같이 쓰므로 항상 같습니다. */
(function(){
  var BASE = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/';
  var FSKEY = 'AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';
  var ACCESS_DOC = 'sb_mgr_access_v1';
  var PREFIX = 'sbmgr_';

  /* 업무 카테고리 (색상 칩) */
  var CATS = [
    { k: 'dr', n: '지시 업무',  c: '#b83260', bg: '#fdeef3', focus: 1 },
    { k: 'mk', n: '마케팅',     c: '#2563eb', bg: '#eaf2fd', focus: 1 },
    { k: 'cs', n: '상담·응대',  c: '#7c3aed', bg: '#f1ecfe', focus: 1 },
    { k: 'op', n: '운영·행정',  c: '#334155', bg: '#eef1f6', focus: 0 },
    { k: 'ed', n: '교육·학습',  c: '#059669', bg: '#e7f6ef', focus: 0 },
    { k: 'cl', n: '정리·휴식',  c: '#6b7280', bg: '#f1f3f5', focus: 0 }
  ];
  var CATMAP = {};
  CATS.forEach(function(x){ CATMAP[x.k] = x; });
  /* 예전 분류(정리·준비·휴식 등)로 저장된 기록은 새 분류로 이어 표시 (신규 선택은 위 6종만) */
  var LEGACY = { tx: 'op', pr: 'cl', rs: 'cl', '상담': 'cs', '교육·공부': 'ed', '정리·준비': 'cl', '휴식': 'cl' };
  function catOf(k){ return CATMAP[k] || CATMAP[LEGACY[k]] || CATMAP.op; }

  /* 빠른 템플릿 (개인 업무일지 기본 루틴) */
  var TPLS = [
    { t: '블로그 작성·발행',    c: 'mk', d: 60 },
    { t: 'SNS·콘텐츠 업로드',  c: 'mk', d: 30 },
    { t: '지시 업무',          c: 'dr', d: 60 },
    { t: '상담·응대',          c: 'cs', d: 30 },
    { t: '업무 보고',          c: 'op', d: 30 },
    { t: '마감 정리',          c: 'cl', d: 30 }
  ];

  /* 진단서 제출 사유 */
  var REASONS = ['병가', '결근', '지각·조퇴', '기타'];

  /* ── 공통 지시(운영진이 내려주는 일일·주기 업무) ──
     저장소: course_views/sb_mgr_common_v1 → views.rules(JSON 배열 문자열) · views.at
     규칙: { id, title, s, e, cat, repeat:'daily'|'every3'|'weekly', startDate:'YYYY-MM-DD', dow:0..6, on:true, note:'' }
     s·e 는 'HH:MM' 또는 빈 문자열(시간 없이 '하루 안에 하면 되는 일'). dow 0=일 .. 6=토 */
  var COMMON_DOC = 'sb_mgr_common_v1';
  var COMMON_LS = 'sb_common_rules_v1';
  var DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var DEFAULT_COMMON_TASKS = [
    { id: 'cd01', title: '블로그 1번 작성·발행', s: '', e: '', cat: 'mk', repeat: 'daily', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'cd02', title: '블로그 2번 작성·발행', s: '', e: '', cat: 'mk', repeat: 'daily', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'cd03', title: '블로그 3번 작성·발행', s: '', e: '', cat: 'mk', repeat: 'daily', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'cd04', title: '인스타 피드 1번 제작·업로드', s: '', e: '', cat: 'mk', repeat: 'daily', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'cd05', title: '인스타 피드 2번 제작·업로드', s: '', e: '', cat: 'mk', repeat: 'daily', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'cd07', title: '인스타 스토리 2장 업로드', s: '', e: '', cat: 'mk', repeat: 'daily', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'cd08', title: '다이아 품앗이 진행·완료 인증', s: '', e: '', cat: 'dr', repeat: 'daily', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'ce01', title: '네이버 플레이스 소식 1개 발행', s: '', e: '', cat: 'mk', repeat: 'every3', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'ce02', title: '당근 소식 1개 발행', s: '', e: '', cat: 'mk', repeat: 'every3', startDate: '2026-12-24', dow: 0, on: true, note: '' },
    { id: 'cw_ad_tue', title: '광고 성과 점검', s: '', e: '', cat: 'mk', repeat: 'weekly', startDate: '2026-12-24', dow: 2, on: true, note: '' },
    { id: 'cw_wed1', title: '재료 확인·주문 및 재고 정리', s: '', e: '', cat: 'op', repeat: 'weekly', startDate: '2026-12-24', dow: 3, on: true, note: '' },
    { id: 'cw_wed2', title: '릴스·네이버 클립 1개 동시 업로드', s: '', e: '', cat: 'mk', repeat: 'weekly', startDate: '2026-12-24', dow: 3, on: true, note: '' },
    { id: 'cw_thu',  title: '네이버 플레이스 점검 · 리뷰 답글', s: '', e: '', cat: 'mk', repeat: 'weekly', startDate: '2026-12-24', dow: 4, on: true, note: '' },
    { id: 'cw_ad_thu', title: '광고 성과 점검', s: '', e: '', cat: 'mk', repeat: 'weekly', startDate: '2026-12-24', dow: 4, on: true, note: '' },
    { id: 'cw_sat',  title: '주간 매출·정산 마감', s: '', e: '', cat: 'op', repeat: 'weekly', startDate: '2026-12-24', dow: 6, on: true, note: '' },
    { id: 'cw_ad_sun', title: '광고 성과 점검', s: '', e: '', cat: 'mk', repeat: 'weekly', startDate: '2026-12-24', dow: 0, on: true, note: '' }
  ];

  function pad(n){ return (n < 10 ? '0' : '') + n; }
  function kstDate(){ return new Date(Date.now() + 9 * 3600 * 1000); }
  function todayKST(){ return kstDate().toISOString().slice(0, 10); }
  function nowMin(){ var d = kstDate(); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
  function nowHM(){ var m = nowMin(); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function shiftDate(date, n){
    var t = Date.parse(String(date) + 'T00:00:00Z');
    if(isNaN(t)) return date;
    return new Date(t + n * 86400000).toISOString().slice(0, 10);
  }
  function dow(date){
    var t = Date.parse(String(date) + 'T00:00:00Z');
    return isNaN(t) ? '' : '일월화수목금토'[new Date(t).getUTCDay()];
  }
  function labelDate(date){
    var p = String(date || '').split('-');
    return p.length === 3 ? (p[0] + '.' + p[1] + '.' + p[2] + ' (' + dow(date) + ')') : String(date || '');
  }
  function toMin(hm){
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim());
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }
  function fmtDur(min){
    min = Math.max(0, Math.round(Number(min) || 0));
    var h = Math.floor(min / 60), m = min % 60;
    if(!h) return m + '분';
    return h + '시간' + (m ? ' ' + m + '분' : '');
  }
  function esc(s){
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function(c){
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 안전 열쇠 — 닉네임 → [0-9A-Za-z가-힣_] 만 남긴다 (Firestore 맵 필드 이름·문서 번호에 모두 안전) */
  function sbKey(nick){
    var s = String(nick === undefined || nick === null ? '' : nick).trim().replace(/^@+/, '');
    s = s.replace(/[^0-9A-Za-z가-힣]+/g, '_').replace(/^_+|_+$/g, '');
    return s || 'guest';
  }

  /* 관리자(운영진) 판별 — dia-members.js 명부의 방장(STAFF·세이린뷰티 본점). 부방장은 제외 */
  function isAdmin(nick){
    var n = String(nick || '').trim();
    if(!n) return false;
    if(n === 'STAFF') return true;
    var M = window.DIA_MEMBERS || [];
    for(var i = 0; i < M.length; i++){
      if(M[i] && String(M[i].n || '').trim() === n){
        return String(M[i].o || '').indexOf('방장') === 0;
      }
    }
    return false;
  }

  /* ── Firestore ── */
  function docUrl(id){ return BASE + 'documents/course_views/' + encodeURIComponent(id) + '?key=' + FSKEY; }
  function fsGet(id){
    return fetch(docUrl(id), { cache: 'no-store' }).then(function(r){
      if(r.status === 404) return null;
      if(!r.ok) throw new Error('fs ' + r.status);
      return r.json();
    });
  }
  /* views 맵 안의 원하는 칸만 골라 저장 (다른 칸은 건드리지 않음) */
  function fsPatchViews(id, fields, paths){
    var url = docUrl(id) + paths.map(function(p){ return '&updateMask.fieldPaths=' + encodeURIComponent('views.' + p); }).join('');
    var body = { fields: { views: { mapValue: { fields: fields } } } };
    return fetch(url, { method: 'PATCH', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function(r){
        return r.text().then(function(t){
          var d = {}; try{ d = t ? JSON.parse(t) : {}; }catch(e){}
          if(r.ok) return d;
          var e = new Error('fs ' + r.status); e.status = r.status; e.body = d; throw e;
        });
      });
  }
  function fsPatchField(id, key, val){
    var f = {};
    f[key] = (typeof val === 'number') ? { integerValue: String(val) } : { stringValue: String(val) };
    return fsPatchViews(id, f, ['`' + key + '`']);
  }
  function viewsOf(doc){
    var v = doc && doc.fields && doc.fields.views && doc.fields.views.mapValue && doc.fields.views.mapValue.fields;
    return v || {};
  }
  function strOf(node){ return (node && node.stringValue !== undefined) ? String(node.stringValue) : ''; }
  function intOf(node){ return node && node.integerValue !== undefined ? (parseInt(node.integerValue, 10) || 0) : 0; }

  /* 승인 목록 문서 읽기 → { 'a_키': 1, 'r_키': 1, ... } */
  function getAccess(){
    return fsGet(ACCESS_DOC).then(function(doc){
      var v = viewsOf(doc), out = {};
      Object.keys(v).forEach(function(k){ out[k] = intOf(v[k]); });
      return out;
    });
  }
  function setAccess(key, aVal, rVal){
    var fields = {}, paths = [];
    if(aVal !== undefined && aVal !== null){ fields['a_' + key] = { integerValue: String(aVal) }; paths.push('`a_' + key + '`'); }
    if(rVal !== undefined && rVal !== null){ fields['r_' + key] = { integerValue: String(rVal) }; paths.push('`r_' + key + '`'); }
    return fsPatchViews(ACCESS_DOC, fields, paths);
  }

  /* 회원 기록 문서 읽기 → { days:{}, certs:[], at:0 } */
  function decodeDiary(doc){
    var out = { days: {}, certs: [], at: 0 };
    var v = viewsOf(doc);
    try{
      var d = JSON.parse(strOf(v.d) || 'null');
      if(d && d.days && typeof d.days === 'object') out.days = d.days;
    }catch(e){}
    try{
      var c = JSON.parse(strOf(v.c) || 'null');
      if(Array.isArray(c)) out.certs = c;
    }catch(e){}
    out.at = Number(strOf(v.at)) || 0;
    return out;
  }
  function encodeDays(days){ return JSON.stringify({ v: 1, days: days || {} }); }
  function encodeCerts(certs){ return JSON.stringify(certs || []); }

  /* sbmgr_ 로 시작하는 회원 기록 문서 전부 (운영진용) */
  function queryAllMembers(){
    var parent = 'projects/seilindia/databases/(default)/documents/course_views';
    var q = { structuredQuery: {
      from: [{ collectionId: 'course_views' }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: '__name__' }, op: 'GREATER_THAN_OR_EQUAL', value: { referenceValue: parent + '/' + PREFIX } } },
        { fieldFilter: { field: { fieldPath: '__name__' }, op: 'LESS_THAN', value: { referenceValue: parent + '/' + PREFIX.slice(0, -1) + '`' } } }
      ] } }
    } };
    return fetch(BASE + 'documents:runQuery?key=' + FSKEY, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) })
      .then(function(r){ if(!r.ok) throw new Error('fs ' + r.status); return r.json(); })
      .then(function(arr){
        var out = [];
        (arr || []).forEach(function(item){
          if(!item || !item.document) return;
          var id = String(item.document.name || '').split('/').pop() || '';
          if(id.indexOf(PREFIX) !== 0) return;
          out.push({ key: id.slice(PREFIX.length), doc: item.document });
        });
        return out;
      });
  }

  /* ── 공통 지시 규칙 · 날짜별 적용 ── */
  function normalizeCommonRules(arr){
    if(!Array.isArray(arr)) return null;
    var out = [];
    arr.forEach(function(r, i){
      if(!r || typeof r !== 'object') return;
      var id = String(r.id || ('cr' + (i + 1)));
      var rep = (r.repeat === 'every3' || r.repeat === 'weekly') ? r.repeat : 'daily';
      var dw = parseInt(r.dow, 10);
      out.push({
        id: id,
        title: String(r.title === undefined || r.title === null ? '' : r.title),
        s: String(r.s === undefined || r.s === null ? '' : r.s).trim(),
        e: String(r.e === undefined || r.e === null ? '' : r.e).trim(),
        cat: String(r.cat || 'mk'), repeat: rep,
        startDate: String(r.startDate || '2026-12-24'),
        dow: (isNaN(dw) || dw < 0 || dw > 6) ? 0 : dw,
        on: r.on !== false,
        note: String(r.note === undefined || r.note === null ? '' : r.note)
      });
    });
    return out;
  }
  function defaultCommonRules(){
    return normalizeCommonRules(JSON.parse(JSON.stringify(DEFAULT_COMMON_TASKS)));
  }
  function loadCommonRules(){
    return fsGet(COMMON_DOC).then(function(doc){
      var v = viewsOf(doc), parsed = null;
      try{ parsed = JSON.parse(strOf(v.rules) || 'null'); }catch(e){}
      var out = normalizeCommonRules(parsed);
      if(!out) out = defaultCommonRules();
      try{ localStorage.setItem(COMMON_LS, JSON.stringify(out)); }catch(e){}
      return out;
    }).catch(function(){
      try{
        var c = normalizeCommonRules(JSON.parse(localStorage.getItem(COMMON_LS) || 'null'));
        if(c) return c;
      }catch(e){}
      return defaultCommonRules();
    });
  }
  function saveCommonRules(rules){
    var arr = normalizeCommonRules(rules);
    if(!arr) arr = defaultCommonRules();
    var json = JSON.stringify(arr);
    try{ localStorage.setItem(COMMON_LS, json); }catch(e){}
    return fsPatchViews(COMMON_DOC, {
      rules: { stringValue: json },
      at: { stringValue: String(Date.now()) }
    }, ['rules', 'at']).then(function(){ return arr; });
  }
  function daysBetween(fromDate, toDate){
    var a = Date.parse(String(fromDate) + 'T00:00:00Z'), b = Date.parse(String(toDate) + 'T00:00:00Z');
    if(isNaN(a) || isNaN(b)) return null;
    return Math.round((b - a) / 86400000);
  }
  /* 그 날짜에 적용되는 공통 지시 규칙 (on 이 꺼진 규칙은 뺀다) */
  function commonRulesForDate(rules, dateStr){
    var list = Array.isArray(rules) ? rules : [];
    var t = Date.parse(String(dateStr) + 'T00:00:00Z');
    if(isNaN(t)) return [];
    var wd = new Date(t).getUTCDay();
    var out = list.filter(function(r){
      if(!r || r.on === false) return false;
      var rep = r.repeat || 'daily';
      if(rep === 'daily') return true;
      if(rep === 'every3'){
        var d = daysBetween(r.startDate || '2026-12-24', dateStr);
        return d !== null && d >= 0 && (d % 3) === 0;
      }
      if(rep === 'weekly') return (Number(r.dow) || 0) === wd;
      return false;
    });
    return out.sort(function(a, b){
      var as = a.s ? toMin(a.s) : null, bs = b.s ? toMin(b.s) : null;
      if(as === null && bs === null) return 0;
      if(as === null) return 1;
      if(bs === null) return -1;
      return as - bs;
    });
  }
  function hasTime(x){ return !!(x && typeof x.s === 'number' && typeof x.e === 'number' && x.e > x.s); }
  /* 그 날짜에 적용되는 규칙 중 아직 day.b 에 없는 것(같은 cid 없음 · 지운 기록 day.rc 에 없음)만 자동 추가.
     반대로, 이미 들어 있는 공통 지시(cid 있음) 중 그 날짜의 활성 규칙(적용 목록)에 없는 cid 는
     미완료(!dn)일 때만 자동 제거한다 — 완료 체크한 기록은 이력으로 남긴다.
     이미 완료 체크·메모·수정된 블록은 그대로 둔다. 추가한 건수를 돌려준다. */
  function syncCommonBlocks(dayObj, dateStr, rules){
    if(!dayObj) return 0;
    if(!Array.isArray(dayObj.b)) dayObj.b = [];
    if(!Array.isArray(rules)) return 0;
    var cands = commonRulesForDate(rules, dateStr);
    var active = {};
    cands.forEach(function(r){ if(r && r.id) active[r.id] = 1; });
    /* 규칙에서 삭제·중지(또는 그 날짜에 해당 안 함)된 공통 지시는 미완료분만 정리 */
    var kept = [];
    dayObj.b.forEach(function(x){
      if(x && x.cid && !x.dn && !active[x.cid]) return;
      kept.push(x);
    });
    if(kept.length !== dayObj.b.length) dayObj.b = kept;
    if(!cands.length) return 0;
    var has = {}, gone = {};
    dayObj.b.forEach(function(x){ if(x && x.cid) has[x.cid] = 1; });
    (Array.isArray(dayObj.rc) ? dayObj.rc : []).forEach(function(c){ gone[c] = 1; });
    var added = 0;
    cands.forEach(function(r){
      if(!r || !r.id || has[r.id] || gone[r.id]) return;
      var s = r.s ? toMin(r.s) : null, e = r.e ? toMin(r.e) : null;
      if(s !== null || e !== null){
        if(s === null || e === null || e <= s) return;   /* 시간이 반쪽만 있거나 뒤집힌 규칙은 건너뛴다 */
      }
      var id = 'c_' + r.id, n = 1;
      while(dayObj.b.some(function(x){ return x && x.id === id; })){ n++; id = 'c_' + r.id + '_' + n; }
      dayObj.b.push({
        id: id, cid: r.id, t: String(r.title || ''), s: s, e: e,
        c: catOf(r.cat).k, m: String(r.note || ''), dn: 0, common: true
      });
      has[r.id] = 1; added++;
    });
    return added;
  }

  /* ── 하루 데이터·효율 계산 ── */
  function emptyDay(){ return { b: [], att: { i: '', o: '' } }; }
  /* 출퇴근 기록 정규화 — 기존 1회 { i, o } 도 배열 [{ i, o }] 로 읽는다.
     저장 모양: { i: 첫 출근, o: 마지막 구간의 퇴근(열려 있으면 ''), s: [{ i, o }, ...] } */
  function attFromSegs(segs){
    var out = [];
    (Array.isArray(segs) ? segs : []).forEach(function(x){
      if(!x || typeof x !== 'object') return;
      var i = String(x.i === undefined || x.i === null ? '' : x.i).trim();
      var o = String(x.o === undefined || x.o === null ? '' : x.o).trim();
      if(toMin(i) === null && toMin(o) === null) return;
      out.push({ i: i, o: o });
    });
    var firstIn = '';
    for(var k = 0; k < out.length; k++){ if(toMin(out[k].i) !== null){ firstIn = out[k].i; break; } }
    var last = out.length ? out[out.length - 1] : null;
    var lastOut = (last && toMin(last.o) !== null) ? last.o : '';
    return { i: firstIn, o: lastOut, s: out };
  }
  function normAtt(att){
    var a = (att && typeof att === 'object') ? att : {};
    if(Array.isArray(a.s)) return attFromSegs(a.s);
    if(toMin(a.i) !== null || toMin(a.o) !== null) return attFromSegs([{ i: a.i || '', o: a.o || '' }]);
    return { i: '', o: '', s: [] };
  }
  function segMin(x){
    var i = toMin(x && x.i), o = toMin(x && x.o);
    if(i === null || o === null) return null;
    if(o >= i) return o - i;
    return o + 1440 - i;   /* 자정을 넘긴 기존 1회 기록 호환 */
  }
  /* before: 기록 없음 / working: 마지막 구간에 퇴근 시각 없음 / done: 모든 구간 닫힘 */
  function attState(att){
    var a = normAtt(att), s = a.s;
    if(!s.length) return { k: 'before', att: a, segs: [] };
    var last = s[s.length - 1];
    if(toMin(last.i) === null) return { k: 'before', att: a, segs: [] };
    if(toMin(last.o) === null) return { k: 'working', att: a, segs: s, openFrom: toMin(last.i) };
    return { k: 'done', att: a, segs: s };
  }
  function getDay(days, date){
    var d = (days && days[date]) || null;
    if(!d) return emptyDay();
    return { b: Array.isArray(d.b) ? d.b : [], att: normAtt(d.att) };
  }
  /* 완료된 구간(퇴근 시각까지 있는 구간)의 합산 분. 기록이 없으면 null */
  function workMinOf(att){
    var a = normAtt(att);
    if(!a.s.length) return null;
    var total = 0, any = false;
    a.s.forEach(function(x){
      if(toMin(x.i) !== null && toMin(x.o) !== null){ total += segMin(x); any = true; }
    });
    return any ? total : null;
  }
  /* 근무 중인 열린 구간은 지금 시각까지 합산 */
  function liveWorkMinOf(att, now){
    now = (now === undefined || now === null) ? nowMin() : Number(now);
    var a = normAtt(att), total = 0;
    a.s.forEach(function(x){
      var i = toMin(x.i), o = toMin(x.o);
      if(i === null) return;
      if(o !== null){ total += segMin(x); return; }
      var el = now - i; if(el < 0) el += 1440;
      total += el;
    });
    return total;
  }
  function attRangesText(att){
    var a = normAtt(att);
    return a.s.map(function(x){
      if(toMin(x.i) === null) return '';
      return x.i + '–' + (toMin(x.o) !== null ? x.o : '진행 중');
    }).filter(function(t){ return t; }).join(', ');
  }
  function attCount(att){ return normAtt(att).s.length; }
  /* 출근 기록은 있는데 퇴근 시각이 비어 있는 채 날짜가 지난 상태 = '퇴근 누락'.
     오늘(근무 중)은 누락이 아니고, 어제 이전 날짜만 누락으로 본다. */
  function isMissedOut(att, date, today){
    today = today || todayKST();
    if(!date || String(date) >= today) return false;
    return attState(att).k === 'working';
  }
  /* 퇴근 누락이 있는 지난 날짜 목록 (오래된 순) */
  function missedDates(days, today){
    today = today || todayKST();
    var out = [];
    Object.keys(days || {}).forEach(function(d){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      if(isMissedOut(days[d] && days[d].att, d, today)) out.push(d);
    });
    return out.sort();
  }
  function calcDay(days, date){
    var day = getDay(days, date), blks = day.b;
    var plan = blks.length, done = 0, mins = 0, focus = 0, byCat = {};
    blks.forEach(function(x){
      var d = Math.max(0, (Number(x.e) || 0) - (Number(x.s) || 0));
      mins += d;
      if(x.dn) done++;
      var c = catOf(x.c);
      if(c.focus) focus += d;
      byCat[c.k] = (byCat[c.k] || 0) + d;
    });
    var cats = CATS.map(function(c){ return { k: c.k, n: c.n, c: c.c, bg: c.bg, mins: byCat[c.k] || 0, pct: mins ? Math.round((byCat[c.k] || 0) * 100 / mins) : 0 }; })
      .sort(function(a, b){ return b.mins - a.mins; });
    var st = attState(day.att);
    var work = (st.k === 'done') ? workMinOf(day.att) : null; /* 근무 중이면 퇴근 후 확정 */
    var live = (st.k === 'working') ? liveWorkMinOf(day.att, nowMin()) : work;
    return {
      date: date, plan: plan, done: done,
      rate: plan ? Math.round(done * 100 / plan) : 0,
      mins: mins, focus: focus,
      focusPct: mins ? Math.round(focus * 100 / mins) : 0,
      cats: cats, att: day.att, work: work, live: live, k: st.k, segs: st.segs,
      blank: (work !== null) ? Math.max(0, work - mins) : null
    };
  }
  function calcRange(days, endDate, n){
    var out = { plan: 0, done: 0, mins: 0, focus: 0, work: 0, days: [] };
    for(var i = n - 1; i >= 0; i--){
      var d = shiftDate(endDate, -i);
      var c = calcDay(days, d);
      out.plan += c.plan; out.done += c.done; out.mins += c.mins; out.focus += c.focus;
      if(c.work !== null) out.work += c.work;
      out.days.push({ date: d, dow: dow(d), plan: c.plan, done: c.done, rate: c.rate, mins: c.mins, work: c.work, blank: c.blank, att: c.att, focusPct: c.focusPct });
    }
    out.rate = out.plan ? Math.round(out.done * 100 / out.plan) : 0;
    out.focusPct = out.mins ? Math.round(out.focus * 100 / out.mins) : 0;
    out.blank = Math.max(0, out.work - out.mins);
    return out;
  }

  /* ── 타임라인 그리기 ── */
  function timelineHTML(days, date, unit, range, opts){
    unit = (unit === 15 || unit === 30 || unit === 60) ? unit : 30;
    var day = getDay(days, date);
    var blks = day.b.filter(function(x){ return hasTime(x); });   /* 시간 없는 공통 지시는 타임라인에 그리지 않는다 */
    var checkMode = !!(opts && opts.check);
    var R0 = (range && range[0]) || 480, R1 = (range && range[1]) || 1380;
    var minS = R0, maxE = R1;
    blks.forEach(function(x){
      if(x.s < minS) minS = Math.max(0, Math.floor(x.s / 60) * 60);
      if(x.e > maxE) maxE = Math.min(1440, Math.ceil(x.e / 60) * 60);
    });
    if(maxE <= minS) maxE = minS + 60;
    var slotH = unit === 15 ? 24 : (unit === 30 ? 40 : 64);
    var rows = '';
    for(var m = minS; m < maxE; m += unit){
      var lab = (m % 60 === 0) ? (pad(Math.floor(m / 60)) + ':00') : '';
      rows += '<div class="tl-row" data-s="' + m + '" style="height:' + slotH + 'px">'
        + '<div class="tl-t">' + lab + '</div>'
        + '<div class="tl-c' + (m % 60 === 0 ? ' hr' : '') + '"></div></div>';
    }
    var sorted = blks.slice().sort(function(a, b){ return (a.s - b.s) || (a.e - b.e); });
    var laneEnds = [];
    sorted.forEach(function(x){
      var ln = 0;
      while(ln < laneEnds.length && laneEnds[ln] > x.s) ln++;
      x._ln = ln; laneEnds[ln] = x.e;
    });
    function lanesOf(x){
      var mx = x._ln;
      sorted.forEach(function(y){ if(y !== x && y.s < x.e && y.e > x.s) mx = Math.max(mx, y._ln); });
      return mx + 1;
    }
    var bhtml = '';
    sorted.forEach(function(x){
      var cat = catOf(x.c);
      var top = (x.s - minS) / unit * slotH;
      var h = Math.max(20, (x.e - x.s) / unit * slotH);
      var n = lanesOf(x), w = 100 / n;
      var pos = 'top:' + (top + 1) + 'px;height:' + (h - 2) + 'px;left:calc(' + (x._ln * w) + '% + 2px);width:calc(' + w + '% - 4px);background:' + cat.bg + ';border-left:3px solid ' + cat.c + ';color:' + cat.c + ';';
      var tm = pad(Math.floor(x.s / 60)) + ':' + pad(x.s % 60) + '–' + pad(Math.floor(x.e / 60)) + ':' + pad(x.e % 60);
      var cmBadge = x.common ? '<span class="blk-cm">공통</span>' : '';
      if(x.common && checkMode){
        /* 회원 일지: 공통 지시는 블록(또는 체크 버튼)을 한 번 누르면 바로 완료 토글, ✎ 는 메모 */
        bhtml += '<div class="blk cm' + (x.dn ? ' done' : '') + '" data-id="' + esc(x.id) + '" data-cid="' + esc(x.cid || '') + '" role="button" tabindex="0" style="' + pos + '">'
          + '<button type="button" class="blk-ck" data-tg="' + esc(x.id) + '" aria-pressed="' + (x.dn ? 'true' : 'false') + '" aria-label="' + esc(x.t) + ' 완료">' + (x.dn ? '✓' : '') + '</button>'
          + '<div class="blk-bd">'
          + '<div class="blk-t">' + esc(x.t) + cmBadge + '</div>'
          + '<div class="blk-s">' + tm + ' · ' + cat.n + (x.m ? ' · ' + esc(x.m) : '') + '</div>'
          + (x.ad ? '<div class="blk-ad">운영 코멘트 · ' + esc(x.ad) + '</div>' : '')
          + '</div>'
          + '<button type="button" class="blk-memo" data-memo="' + esc(x.id) + '" aria-label="메모">✎</button>'
          + '</div>';
      } else {
        bhtml += '<div class="blk' + (x.dn ? ' done' : '') + '" data-id="' + esc(x.id) + '" role="button" tabindex="0"'
          + ' style="' + pos + '">'
          + '<div class="blk-t">' + (x.dn ? '✓ ' : '') + esc(x.t) + cmBadge + '</div>'
          + '<div class="blk-s">' + tm + ' · ' + cat.n + (x.m ? ' · ' + esc(x.m) : '') + '</div>'
          + (x.ad ? '<div class="blk-ad">운영 코멘트 · ' + esc(x.ad) + '</div>' : '')
          + '</div>';
      }
    });
    return {
      minS: minS, maxE: maxE, slotH: slotH,
      html: '<div class="tl" data-unit="' + unit + '"><div class="tl-slots">' + rows + '</div><div class="tl-blocks">' + bhtml + '</div></div>'
    };
  }

  /* 타임라인 공용 CSS */
  function injectCSS(){
    if(document.getElementById('sbCoreCss')) return;
    var st = document.createElement('style');
    st.id = 'sbCoreCss';
    st.textContent =
      '.tl{position:relative;border:1px solid #f0e2e7;border-radius:12px;background:#fff;overflow:hidden}' +
      '.tl-slots{padding:0}' +
      '.tl-row{display:flex;align-items:stretch}' +
      '.tl-t{width:50px;flex:0 0 50px;font-size:10.5px;color:#9a8a90;font-weight:700;display:flex;align-items:flex-start;justify-content:flex-end;padding:2px 6px 0 0;box-sizing:border-box;background:#fcfafb;border-right:1px solid #f4e8ed;font-variant-numeric:tabular-nums}' +
      '.tl-c{flex:1;border-top:1px solid #f6edf1;box-sizing:border-box}' +
      '.tl-c.hr{border-top-color:#ead9e0}' +
      '.tl-blocks{position:absolute;top:0;bottom:0;left:50px;right:0;pointer-events:none}' +
      '.blk{position:absolute;pointer-events:auto;border-radius:8px;padding:3px 7px;box-sizing:border-box;overflow:hidden;cursor:pointer;box-shadow:0 1px 2px rgba(140,80,100,.1)}' +
      '.blk-t{font-size:12px;font-weight:800;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.blk-s{font-size:10.5px;font-weight:600;opacity:.86;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}' +
      '.blk-ad{font-size:10px;font-weight:700;color:#8a5a2b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.blk.done{opacity:.72}' +
      '.blk.cm{display:flex;align-items:center;gap:4px;padding:2px 4px 2px 3px}' +
      '.blk.cm .blk-bd{flex:1 1 auto;min-width:0}' +
      '.blk-ck{flex:0 0 24px;width:24px;height:24px;border-radius:8px;border:1.5px solid currentColor;background:#fff;color:inherit;font-size:13px;font-weight:800;line-height:1;padding:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}' +
      '.blk.cm.done .blk-ck{background:#b83260;border-color:#b83260;color:#fff}' +
      '.blk-memo{flex:0 0 22px;width:22px;height:22px;border:0;background:none;color:inherit;opacity:.65;font-size:11px;padding:0;cursor:pointer;border-radius:6px}' +
      '.blk-cm{display:inline-block;font-size:9px;font-weight:800;line-height:1.5;padding:0 4px;border-radius:999px;background:#b83260;color:#fff;margin-left:4px;vertical-align:1px;letter-spacing:0}' +
      '@media (min-width:768px){.tl-t{width:56px;flex-basis:56px;font-size:11px}.tl-blocks{left:56px}}';
    document.head.appendChild(st);
  }

  window.SBCore = {
    BASE: BASE, FSKEY: FSKEY, ACCESS_DOC: ACCESS_DOC, PREFIX: PREFIX,
    CATS: CATS, TPLS: TPLS, REASONS: REASONS, catOf: catOf, esc: esc,
    pad: pad, todayKST: todayKST, nowMin: nowMin, nowHM: nowHM, shiftDate: shiftDate, dow: dow, labelDate: labelDate,
    toMin: toMin, fmtDur: fmtDur, sbKey: sbKey, isAdmin: isAdmin,
    fsGet: fsGet, fsPatchField: fsPatchField, fsPatchViews: fsPatchViews, viewsOf: viewsOf, strOf: strOf, intOf: intOf,
    getAccess: getAccess, setAccess: setAccess, decodeDiary: decodeDiary, encodeDays: encodeDays, encodeCerts: encodeCerts, queryAllMembers: queryAllMembers,
    COMMON_DOC: COMMON_DOC, COMMON_LS: COMMON_LS, DOW_KO: DOW_KO, DEFAULT_COMMON_TASKS: DEFAULT_COMMON_TASKS,
    normalizeCommonRules: normalizeCommonRules, defaultCommonRules: defaultCommonRules, loadCommonRules: loadCommonRules, saveCommonRules: saveCommonRules,
    commonRulesForDate: commonRulesForDate, syncCommonBlocks: syncCommonBlocks, hasTime: hasTime,
    emptyDay: emptyDay, getDay: getDay, workMinOf: workMinOf, calcDay: calcDay, calcRange: calcRange,
    attFromSegs: attFromSegs, normAtt: normAtt, segMin: segMin, attState: attState, liveWorkMinOf: liveWorkMinOf, attRangesText: attRangesText, attCount: attCount,
    isMissedOut: isMissedOut, missedDates: missedDates,
    timelineHTML: timelineHTML, injectCSS: injectCSS
  };
})();
