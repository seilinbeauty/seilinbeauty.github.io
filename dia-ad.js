/* ============================================================================
   dia-ad.js (2026-12-01 · 커비) — 다이아 마케팅 프로 · '플레이스 광고' 탭
   네이버 검색광고 API(api.searchad.naver.com)를 창고 Apps Script 프록시
   (mode=naver_ad_proxy)로 불러 실제 광고 데이터만 다룬다.
   · 2026-12-01 본인 키 필수 잠금: 키가 없으면 프록시를 아예 부르지 않고 안내만 표시
   · 수동 계산기·가짜 시뮬레이터 없음. 못 읽은 값은 '확인 필요'로 표시
   ============================================================================ */
(function () {
  'use strict';
  var GAS = "https://script.google.com/macros/s/AKfycbxLu7nD0RH1FkCKdmgQkP7AybLKit34KN9ISnuW_pHwYrLW7EaqsWddNWBSGWfJ0S-V5A/exec";
  var LS_KEY = 'dia_ad_keys_v1';
  var LS_NEG = 'dia_ad_neg_v1';
  var LS_BLUE = 'dia_ad_blue_v1';
  var F_KW = '["impCnt","clkCnt","salesAmt","ctr","cpc","avgRnk","ccnt","convAmt","cpConv"]';
  var F_SMALL = '["impCnt","clkCnt","salesAmt","ctr","cpc","ccnt","convAmt"]';

  /* ---------- 공통 도우미 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function won(n) {
    n = Math.round(+n || 0);
    return n.toLocaleString('ko-KR') + '원';
  }
  function num(n) {
    return Math.round(+n || 0).toLocaleString('ko-KR');
  }
  function pct(n, d) {
    return (Math.round((+n || 0) * 100) / 100).toFixed(d == null ? 2 : d) + '%';
  }
  function actor() {
    var a = '';
    try { a = String(localStorage.getItem('dia_login_member') || '').trim(); } catch (e) {}
    if (!a) {
      try {
        var su = JSON.parse(localStorage.getItem('dia_sns_user') || 'null');
        if (su && (su.name || su.email || su.id)) a = String(su.name || su.email || su.id);
      } catch (e2) {}
    }
    return (a || 'guest').replace(/^@+/, '').replace(/[^a-zA-Z0-9가-힣_.-]/g, '_').slice(0, 32);
  }
  function scoped(base) { return base + '__' + actor(); }
  function toast(msg) {
    var el = document.getElementById('tlToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(el.__t);
    el.__t = setTimeout(function () { el.classList.remove('is-on'); }, 2200);
  }

  /* ---------- API 연동 키 ---------- */
  var keys = { customer: '', lic: '', secret: '' };
  function loadKeys() {
    try {
      var o = JSON.parse(localStorage.getItem(scoped(LS_KEY)) || '{}');
      keys.customer = String(o.customer || '');
      keys.lic = String(o.lic || '');
      keys.secret = String(o.secret || '');
    } catch (e) { keys = { customer: '', lic: '', secret: '' }; }
  }
  function saveKeys() {
    try {
      if (keys.customer || keys.lic || keys.secret) localStorage.setItem(scoped(LS_KEY), JSON.stringify(keys));
      else localStorage.removeItem(scoped(LS_KEY));
    } catch (e) {}
  }
  function hasOwnKeys() { return !!(keys.customer && keys.lic && keys.secret); }

  /* ---------- 로그인 회원 신원 (2026-12-02) ----------
     기기마다 localStorage 에 키가 없어도, 로그인한 본인임을 4자리 PIN 으로 확인한 뒤
     서버에 보관된 본인 키로 조회·변경한다. 계정이 JSON 문자열로 저장된 경우도 이름을 꺼낸다. */
  function ident() {
    var raw = '';
    try { raw = String(localStorage.getItem('dia_login_member') || localStorage.getItem('dia_login_member_bak') || '').trim(); } catch (e) {}
    var name = raw, ig = '';
    if (raw.charAt(0) === '{') {
      try { var o = JSON.parse(raw); name = String(o.n || o.name || ''); ig = String(o.i || o.ig || ''); } catch (e2) {}
    }
    name = String(name || '').replace(/^@+/, '').trim();
    if (!ig) { try { ig = String(localStorage.getItem('dia_sns_linked_ig') || '').trim(); } catch (e3) {} }
    if (!ig && name) {
      try {
        var M = (window.DIA_MEMBERS || []).concat(window.DIA_LEFT_MEMBERS || []);
        for (var i = 0; i < M.length; i++) { if (String(M[i].n) === name) { ig = String(M[i].i || ''); break; } }
      } catch (e4) {}
    }
    ig = String(ig || '').replace(/^@+/, '');
    return { name: name, ig: ig, key: ig || name || '' };
  }
  function pinOf() {
    var n = ident().name;
    try { return (window.DiaPin && window.DiaPin.remembered && n) ? String(window.DiaPin.remembered(n) || '') : ''; } catch (e) { return ''; }
  }
  var link = { linked: false, customer: '', licMask: '', need: '', checked: false };
  function checkLink(force) {
    if (link.checked && !force) return Promise.resolve(link);
    link.checked = true;
    var id = ident(), pin = pinOf();
    if (!id.name || id.name === 'guest') { link.linked = false; link.need = 'guest'; return Promise.resolve(link); }
    if (!pin) { link.linked = false; link.need = 'pin'; return Promise.resolve(link); }
    var u = GAS + '?' + qsOf({ mode: 'naver_ad_my_status', user: id.name, ig: id.ig, pin: pin, _: Date.now() });
    return fetch(u, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.ok && j.linked) {
          link.linked = true; link.customer = String(j.customer || ''); link.licMask = String(j.licMask || ''); link.need = '';
        } else {
          link.linked = false; link.need = String((j && j.error) || 'none');
        }
        return link;
      })
      .catch(function () { link.linked = false; link.need = 'net'; return link; });
  }
  /* 이 기기에 내 키가 있거나, 서버에 보관된 본인 키가 확인되면 조회·실행이 가능하다 */
  function ready() { return hasOwnKeys() || link.linked; }

  /* ---------- 프록시 호출 ---------- */
  var cache = {};
  function qsOf(o) {
    var parts = [];
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && o[k] != null && o[k] !== '') parts.push(k + '=' + encodeURIComponent(o[k]));
    return parts.join('&');
  }
  var NEED_KEY_GUIDE = 'API 연동이 필요합니다 (고객 ID · Access License · Secret Key 입력)';

  function call(path, method, query, body, noCache) {
    method = method || 'GET';
    /* 내 키도 서버 연동도 없으면 프록시를 호출하지 않는다 — 매장 기본 키 폴백 없음 */
    if (!ready()) return Promise.reject(new Error('NEED_KEY'));
    var ck = method + ' ' + path + '?' + (query || '') + '#' + JSON.stringify(body || '');
    if (method === 'GET' && !noCache && cache[ck] && (Date.now() - cache[ck].t < 5 * 60 * 1000)) {
      return Promise.resolve(cache[ck].v);
    }
    var own = hasOwnKeys();
    var payload = { mode: own ? 'naver_ad_proxy' : 'naver_ad_self', path: path, method: method, query: query || '', body: body ? JSON.stringify(body) : '' };
    if (own) {
      payload.customer = keys.customer; payload.lic = keys.lic; payload.secret = keys.secret;
    } else {
      var me = ident();
      payload.user = me.name; payload.ig = me.ig; payload.pin = pinOf();
      if (method !== 'GET') payload.logopt = '1';
    }
    var p;
    if (method === 'GET') {
      var u = GAS + '?' + qsOf(payload);
      p = fetch(u, { method: 'GET' });
    } else {
      p = fetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
    }
    return p.then(function (r) { return r.text(); }).then(function (t) {
      var j;
      try { j = JSON.parse(t); } catch (e) { throw new Error('프록시 응답을 읽지 못했습니다'); }
      if (j.ok === false) {
        if (j.error === 'need_key') throw new Error('NEED_KEY');
        if (j.error === 'unauthorized') throw new Error('프록시 인증 실패');
        /* 네이버 오류는 ok:false + code/body 로 온다 — body의 detail·message·title을 그대로 보여 준다 */
        var emsg0 = '';
        try {
          var eb0 = typeof j.body === 'string' ? JSON.parse(j.body) : j.body;
          emsg0 = (eb0 && (eb0.detail || eb0.message || eb0.title || eb0.errorMessage)) || '';
        } catch (e3) { emsg0 = ''; }
        if (!emsg0) emsg0 = String(j.message || j.error || 'API 오류');
        var e0 = new Error(((j.code || '') + ' ' + emsg0).trim());
        e0.code = j.code;
        e0.body = j.body;
        throw e0;
      }
      if (!j.ok) {
        var msg = '';
        try {
          var b = typeof j.body === 'string' ? JSON.parse(j.body) : j.body;
          msg = (b && (b.detail || b.message || b.title)) || j.error || '';
        } catch (e) { msg = String(j.body || j.error || '').slice(0, 120); }
        var err = new Error(((j.code || '') + ' ' + (msg || 'API 오류')).trim());
        err.code = j.code;
        err.body = j.body;
        throw err;
      }
      var out = null;
      try { out = j.body ? JSON.parse(j.body) : null; } catch (e) { out = j.body; }
      if (method === 'GET') cache[ck] = { t: Date.now(), v: out };
      return out;
    });
  }
  function apiGet(path, query) { return call(path, 'GET', query || ''); }
  function apiSend(path, method, query, body) { return call(path, method, query || '', body); }
  function chunks(arr, n) {
    var out = [];
    for (var i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
    return out;
  }

  /* ---------- 상태 ---------- */
  var S = {
    biz: null, campaigns: [], groups: [], keywords: [], ads: [], exts: [], extsFor: '', extsErr: '', negs: [], targets: [],
    kwStats: {}, adStats: {}, campStatsToday: {}, campStats7: {}, campStats30: {},
    pcMbl: null, dayw: null, hh24: null, groupStats: null,
    est: {}, plan: [], report: null, tracking: false, analyzed: false,
    campaignId: '', adgroupId: '', adsFor: '', busy: false
  };

  function $(id) { return document.getElementById(id); }
  function setText(id, s) { var e = $(id); if (e) e.textContent = s; }
  function setHtml(id, s) { var e = $(id); if (e) e.innerHTML = s; }
  function state(id, s, kind) {
    var e = $(id);
    if (!e) return;
    e.textContent = s;
    e.className = 'ad-state' + (kind ? ' is-' + kind : '');
  }

  /* ---------- 화면: 키 상태 ---------- */
  function renderKeyState() {
    var el = $('adKeyState');
    if (!el) return;
    if (hasOwnKeys()) { el.textContent = '내 키 연결됨'; el.className = 'ad-chip is-own'; }
    else if (link.linked) { el.textContent = '연동 중 · 서버 키'; el.className = 'ad-chip is-own'; }
    else { el.textContent = 'API 연동 필요'; el.className = 'ad-chip'; }
    var ow = !ready();
    document.querySelectorAll('[data-ad-needkey]').forEach(function (b) { b.disabled = false; b.setAttribute('title', ow ? '내 키를 등록해야 실제 반영됩니다' : ''); });
    var nk = $('adKeyWarn');
    if (nk) nk.style.display = ow ? 'block' : 'none';
  }

  /* ---------- 키 없음 상태 ---------- */
  function renderNoKey() {
    S.biz = null; S.campaigns = []; S.groups = []; S.keywords = []; S.ads = []; S.adsFor = ''; S.negs = []; S.blue = [];
    S.kwStats = {}; S.adStats = {}; S.pcMbl = null; S.dayw = null; S.hh24 = null; S.groupStats = null;
    S.plan = []; S.report = null; S.est = {}; S.analyzed = false; S.campaignId = ''; S.adgroupId = ''; S.tracking = false;
    renderCampaigns(); renderGroups();
    try { renderAll(); } catch (e) {}
    ['adKpiBiz', 'adKpiSpend7', 'adKpiCtr', 'adKpiCpc'].forEach(function (id) { setText(id, '-'); });
    ['adKpiBizSub', 'adKpiSpend7Sub', 'adKpiCtrSub', 'adKpiCpcSub'].forEach(function (id) { setText(id, ''); });
    ['adSumOff', 'adSumDown', 'adSumUp', 'adSumAdOff'].forEach(function (id) { setText(id, '-'); });
    ['adSumSave', 'adSumNet'].forEach(function (id) { setText(id, '-'); });
    ['adIntentHigh', 'adIntentMid', 'adIntentLow', 'adIntentNeg'].forEach(function (id) { setText(id, '-'); });
    setText('adLeakCount', '-'); setText('adLeakSpend', '-');
    var bt = $('adBlueBody'); if (bt) bt.innerHTML = '<tr><td colspan="6" class="ad-empty">API 키를 입력하면 표시됩니다.</td></tr>';
    var warn = $('adKeyWarn');
    if (warn) {
      warn.style.display = 'block';
      var tip = (link.need === 'none')
        ? '아직 네이버 검색광고 API가 연동되지 않았습니다. <a href="dia-mypage.html" style="color:#a2546a;font-weight:700;text-decoration:underline;">마이페이지</a>에서 한 번만 연동하면 모바일·PC 어디서든 그대로 씁니다.'
        : (link.need === 'pin')
          ? '모바일에서 연동한 키를 이 기기로 불러오려면 로그인 비밀번호 4자리가 필요합니다. <a href="dia-mypage.html" style="color:#a2546a;font-weight:700;text-decoration:underline;">마이페이지</a>에서 불러와 주세요.'
          : '네이버 검색광고 API는 회원님 본인 키로만 조회됩니다. <a href="dia-mypage.html" style="color:#a2546a;font-weight:700;text-decoration:underline;">마이페이지</a>에서 연동하거나, 위 <b>API 연동</b> 탭에 입력해 주세요.';
      warn.innerHTML = '<b>' + NEED_KEY_GUIDE + '</b><br>' + tip;
    }
    state('adOverviewState', '');
    state('adAnalyzeState', '');
    state('adGroupState', '');
  }

  /* ---------- 운영센터 표시용 요약 (2026-12-01) ----------
     회원이 본인 키로 조회·분석·최적화하면 요약만 창고 스크립트(mode=naver_ad_member_log)로 보냅니다.
     API 키·시크릿은 어떤 경우에도 이 요약에 넣지 않습니다. */
  var LS_LOGAT = 'dia_ad_logat_v1';

  function avgCtrPct() {
    var g = S.groupStats || {};
    var imp = +g.impCnt || 0, clk = +g.clkCnt || 0;
    if (imp > 0) return clk / imp * 100;
    if ((+S.kwStats.__imp30 || 0) > 0) return (+S.kwStats.__clk30 || 0) / S.kwStats.__imp30 * 100;
    return null;
  }

  function leakSum() {
    var words = negWords(), n = 0, spend = 0;
    S.keywords.forEach(function (k) {
      var w = String(k.keyword || ''), hit = false;
      for (var i = 0; i < words.length; i++) { if (words[i] && w.indexOf(words[i]) >= 0) { hit = true; break; } }
      if (!hit) return;
      n++;
      spend += +(S.kwStats[k.nccKeywordId] || {}).salesAmt || 0;
    });
    return { count: n, spend: Math.round(spend) };
  }

  /* 상위 10개 키워드 — 30일 소진 기준으로 고르고, 표시 값은 최근 7일 통계로 채운다 */
  function topKeywordList() {
    var list = S.keywords.map(function (k) {
      return { k: k, s: S.kwStats[k.nccKeywordId] || {} };
    }).filter(function (r) { return (+r.s.salesAmt || 0) > 0 || (+r.s.clkCnt || 0) > 0; })
      .sort(function (a, b) { return (+b.s.salesAmt || 0) - (+a.s.salesAmt || 0); })
      .slice(0, 10);
    if (!list.length) return Promise.resolve({ per: '7d', rows: [] });
    function from(d) {
      return list.map(function (r) {
        var x = d[r.k.nccKeywordId] || {};
        return {
          kw: String(r.k.keyword || '').slice(0, 40),
          bid: +r.k.bidAmt || 0,
          clk: +x.clkCnt || 0,
          cost: Math.round(+x.salesAmt || 0),
          ctr: Math.round((+x.ctr || 0) * 100) / 100,
          on: r.k.userLock ? 0 : 1
        };
      });
    }
    return statsFor(list.map(function (r) { return r.k.nccKeywordId; }), F_KW, 'last7days')
      .then(function (rows) {
        var map = {};
        (rows || []).forEach(function (r) { map[r.id] = r; });
        return { per: '7d', rows: from(map) };
      })
      .catch(function () { return { per: '30d', rows: from(S.kwStats) }; });
  }

  function logMember(opt, force) {
    if (!ready()) return;
    var nick = ident().name || actor();
    if (!nick || nick === 'guest') return;
    if (!opt && !force) {
      try {
        var last = Number(localStorage.getItem(scoped(LS_LOGAT)) || 0);
        if (last && (Date.now() - last) < 60000) return;
      } catch (e0) {}
    }
    var rep = S.report || {};
    var lk = leakSum();
    var base = {
      mode: 'naver_ad_member_log',
      nick: nick,
      campaigns: (S.campaigns || []).length,
      campaignNames: (S.campaigns || []).slice(0, 5).map(function (c) { return String(c.name || ''); }).join(' / ').slice(0, 200),
      bizmoney: (S.biz && S.biz.bizmoney != null) ? S.biz.bizmoney : '',
      cost7: (S.kwStats.__spend7 != null) ? S.kwStats.__spend7 : '',
      ctr: (avgCtrPct() != null ? Math.round(avgCtrPct() * 100) / 100 : ''),
      leakN: lk.count,
      leakSpend: lk.spend,
      planOff: rep.off || 0,
      planDown: rep.down || 0,
      planUp: rep.up || 0,
      planAdOff: rep.adOff || 0,
      planSave: Math.round(rep.saveTotal || 0),
      opt: opt ? 1 : 0
    };
    try { localStorage.setItem(scoped(LS_LOGAT), String(Date.now())); } catch (e1) {}
    var job = !S.analyzed ? Promise.resolve(null) : (S.logKw ? Promise.resolve(S.logKw) : topKeywordList());
    job.then(function (kwp) {
      if (kwp && !S.logKw) S.logKw = kwp;
      if (kwp && kwp.rows && kwp.rows.length) {
        base.keywords = JSON.stringify(kwp.rows);
        base.per = kwp.per;
      }
      fetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, cache: 'no-store', body: JSON.stringify(base) })
        .catch(function () {});
    });
  }

  /* 마이페이지와 같은 규칙으로 만든 회원 키에 맞춰, 동의한 경우에만 키를 창고에 보관합니다. */
  function syncKeysToServer() {
    var nick = ident().name || actor();
    if (!nick || nick === 'guest') return;
    var payload = { mode: 'naver_ad_save_key', nick: nick };
    if (!hasOwnKeys()) {
      payload.del = '1';
    } else {
      payload.customer = keys.customer;
      payload.lic = keys.lic;
      payload.secret = keys.secret;
      payload.agree = '1';
    }
    fetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, cache: 'no-store', body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) {
          state('adKeyState2', '저장 실패 · 다시 확인해 주세요', 'bad');
          return;
        }
        state('adKeyState2', j.deleted ? '키를 지웠습니다' : '저장 완료', 'ok');
      })
      .catch(function () {});
  }

  /* ---------- 1) 현황 ---------- */
  function loadOverview() {
    if (!ready()) { renderNoKey(); return Promise.resolve(); }
    state('adOverviewState', '불러오는 중…');
    S.campStatsToday = {}; S.campStats7 = {}; S.campStats30 = {};
    var jobs = [];
    jobs.push(apiGet('/billing/bizmoney').then(function (b) { S.biz = b; }).catch(function () { S.biz = null; }));
    jobs.push(apiGet('/ncc/campaigns').then(function (c) {
      S.campaigns = c || [];
      var campIds = S.campaigns.map(function (x) { return x.nccCampaignId; }).filter(Boolean);
      if (!campIds.length) return;
      var statJobs = [];
      chunks(campIds, 30).forEach(function (part) {
        statJobs.push(statsFor(part, F_SMALL, 'today').then(function (rows) {
          rows.forEach(function (r) { S.campStatsToday[r.id] = r; });
        }).catch(function () {}));
        statJobs.push(statsFor(part, F_SMALL, 'last7days').then(function (rows) {
          rows.forEach(function (r) { S.campStats7[r.id] = r; });
        }).catch(function () {}));
        statJobs.push(statsFor(part, F_SMALL, 'last30days').then(function (rows) {
          rows.forEach(function (r) { S.campStats30[r.id] = r; });
        }).catch(function () {}));
      });
      return Promise.all(statJobs);
    }).catch(function (e) { S.campaigns = []; throw e; }));
    return Promise.all(jobs).then(function () {
      renderKpis();
      renderCampaigns();
      renderCampaignSpend();
      state('adOverviewState', '');
      logMember(false, false);
    }).catch(function (e) {
      renderCampaignSpend();
      state('adOverviewState', e.message === 'NEED_KEY' ? '키를 확인해 주세요' : ('불러오지 못했습니다 · ' + e.message), 'bad');
    });
  }

  function campTypeLabel(tp) {
    return tp === 'PLACE' ? '플레이스' : (tp === 'SHOPPING' ? '쇼핑' : (tp === 'WEB_SITE' ? '파워링크' : tp));
  }

  /* 캠페인 정렬 — 켜진(ON) 캠페인을 위로, 꺼진(OFF) 캠페인을 아래로.
     같은 상태끼리는 최근 30일 지출 큰 순, 지출이 같으면 기존 순서를 지킨다. */
  function campSorted() {
    var list = (S.campaigns || []).slice();
    var idx = {};
    list.forEach(function (c, i) { idx[c.nccCampaignId] = i; });
    function amt(c) { var s = (S.campStats30 || {})[c.nccCampaignId]; return s ? (+s.salesAmt || 0) : 0; }
    return list.sort(function (a, b) {
      var oa = a.userLock ? 1 : 0, ob = b.userLock ? 1 : 0;
      if (oa !== ob) return oa - ob;
      var d = amt(b) - amt(a);
      if (d) return d;
      return (idx[a.nccCampaignId] || 0) - (idx[b.nccCampaignId] || 0);
    });
  }

  function renderCampaigns() {
    var sel = $('adCamp');
    if (!sel) return;
    var h = '<option value="">캠페인 선택</option>';
    campSorted().forEach(function (c) {
      var tp = campTypeLabel(c.campaignTp);
      var st = c.userLock ? 'OFF' : (c.status === 'ELIGIBLE' ? 'ON' : c.status);
      var s30 = S.campStats30[c.nccCampaignId];
      var spendTxt = s30 && s30.salesAmt != null ? (' · 30일 ' + won(s30.salesAmt)) : '';
      h += '<option value="' + esc(c.nccCampaignId) + '">' + esc(c.name) + ' · ' + esc(tp) + ' · ' + esc(st) + ' · 일 ' + won(c.dailyBudget) + spendTxt + '</option>';
    });
    sel.innerHTML = h;
    if (S.campaignId) sel.value = S.campaignId;
    syncTabsByCampaign();
  }

  function renderCampaignSpend() {
    var wrap = $('adCampSpendWrap'), body = $('adCampSpendBody'), totEl = $('adCampSpendTotal');
    if (!wrap || !body) return;
    if (!S.campaigns || !S.campaigns.length) {
      wrap.style.display = 'none';
      body.innerHTML = '';
      if (totEl) totEl.textContent = '';
      return;
    }
    var sumToday = 0, sum7 = 0, sum30 = 0, sumClk30 = 0;
    var rows = campSorted().map(function (c) {
      var id = c.nccCampaignId;
      var stT = S.campStatsToday[id] || {};
      var st7 = S.campStats7[id] || {};
      var st30 = S.campStats30[id] || {};
      var amtT = +stT.salesAmt || 0;
      var amt7 = +st7.salesAmt || 0;
      var amt30 = +st30.salesAmt || 0;
      var clk30 = +st30.clkCnt || 0;
      sumToday += amtT; sum7 += amt7; sum30 += amt30; sumClk30 += clk30;
      return { c: c, amtT: amtT, amt7: amt7, amt30: amt30, clk30: clk30 };
    }).sort(function (a, b) {
      return ((a.c.userLock ? 1 : 0) - (b.c.userLock ? 1 : 0)) || (b.amt30 - a.amt30) || (b.amt7 - a.amt7) || (b.amtT - a.amtT);
    });
    var curId = S.campaignId || ($('adCamp') ? $('adCamp').value : '');
    var html = rows.map(function (r) {
      var c = r.c;
      var on = !c.userLock && c.status === 'ELIGIBLE';
      var stLabel = c.userLock ? 'OFF' : (on ? 'ON' : c.status);
      var stCls = on ? 'is-green' : 'is-gray';
      var isSel = curId && curId === c.nccCampaignId;
      return '<tr data-camp-row="' + esc(c.nccCampaignId) + '" style="cursor:pointer;' + (isSel ? 'background:#f0fdf4;' : '') + '">' +
        '<td><b>' + esc(c.name) + '</b><div class="ad-dim">일 예산 ' + won(c.dailyBudget) + '</div></td>' +
        '<td><span class="ad-badge is-gray">' + esc(campTypeLabel(c.campaignTp)) + '</span> <span class="ad-badge ' + stCls + '">' + esc(stLabel) + '</span></td>' +
        '<td class="ad-num">' + won(r.amtT) + '</td>' +
        '<td class="ad-num">' + won(r.amt7) + '</td>' +
        '<td class="ad-num"><b>' + won(r.amt30) + '</b></td>' +
        '<td class="ad-num">' + num(r.clk30) + '건</td>' +
        '<td class="ad-center"><button type="button" class="' + (c.userLock ? 'btn-primary' : 'btn-ghost') + ' ad-mini ad-camp-toggle" data-cid="' + esc(c.nccCampaignId) + '" data-lock="' + (c.userLock ? '0' : '1') + '" data-ad-needkey style="padding:5px 10px;font-size:11.5px;">' + (c.userLock ? '켜기 (ON)' : '끄기 (OFF)') + '</button></td>' +
        '</tr>';
    }).join('');
    html += '<tr style="background:#f8fafc;font-weight:800;">' +
      '<td colspan="2">전체 합계 (' + rows.length + '개 캠페인)</td>' +
      '<td class="ad-num">' + won(sumToday) + '</td>' +
      '<td class="ad-num">' + won(sum7) + '</td>' +
      '<td class="ad-num">' + won(sum30) + '</td>' +
      '<td class="ad-num">' + num(sumClk30) + '건</td>' +
      '<td></td>' +
      '</tr>';
    body.innerHTML = html;
    if (totEl) totEl.textContent = '30일 합계 ' + won(sum30) + ' · 7일 ' + won(sum7) + ' · 오늘 ' + won(sumToday);
    wrap.style.display = 'block';
    body.querySelectorAll('tr[data-camp-row]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        var cid = tr.getAttribute('data-camp-row');
        var sel = $('adCamp');
        if (!sel || !cid) return;
        sel.value = cid;
        sel.dispatchEvent(new Event('change'));
      });
    });
    body.querySelectorAll('.ad-camp-toggle').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!ready()) { toast('API 연동이 필요합니다'); renderNoKey(); return; }
        var cid = btn.getAttribute('data-cid');
        var lock = btn.getAttribute('data-lock') === '1';
        var camp = null;
        S.campaigns.forEach(function (x) { if (x.nccCampaignId === cid) camp = x; });
        if (!cid || !camp) return;
        btn.disabled = true;
        btn.textContent = lock ? '끄는 중…' : '켜는 중…';
        apiSend('/ncc/campaigns/' + encodeURIComponent(cid), 'PUT', 'fields=userLock', { nccCampaignId: cid, userLock: lock }).then(function (res) {
          cache = {};
          camp.userLock = (res && res.userLock != null) ? !!res.userLock : lock;
          if (res && res.status) camp.status = res.status;
          else if (!camp.userLock) camp.status = 'ELIGIBLE';
          renderCampaigns();
          renderCampaignSpend();
          toast(camp.name + ' · ' + (camp.userLock ? 'OFF' : 'ON') + ' 변경 완료');
        }).catch(function (err) {
          btn.disabled = false;
          btn.textContent = camp.userLock ? '켜기 (ON)' : '끄기 (OFF)';
          toast('캠페인 상태 변경 실패 · ' + err.message);
        });
      });
    });
  }

  function renderKpis() {
    var b = S.biz || {};
    setText('adKpiBiz', b.bizmoney != null ? won(b.bizmoney) : '확인 필요');
    /* 예상 소진 D-Day: 최근 30일 일평균 소진으로 계산 */
    var daily = 0;
    if (S.kwStats.__spend30 > 0) daily = S.kwStats.__spend30 / 30;
    var dday = (b.bizmoney != null && daily > 0) ? (b.bizmoney / daily) : null;
    setText('adKpiBizSub', dday == null ? (b.bizmoney != null ? '소진 속도 계산 전' : '비즈머니를 읽지 못했습니다') : ('하루 ' + won(daily) + '씩 쓰면 약 ' + (Math.round(dday * 10) / 10) + '일'));
    var s7 = S.kwStats.__spend7, s30 = S.kwStats.__spend30;
    setText('adKpiSpend7', s7 != null ? won(s7) : '—');
    setText('adKpiSpend7Sub', s30 != null ? ('최근 30일 ' + won(s30)) : '분석 후 표시');
    var imp = S.kwStats.__imp30 || 0, clk = S.kwStats.__clk30 || 0;
    setText('adKpiCtr', imp > 0 ? pct(clk / imp * 100) : (s30 > 0 ? '0.00%' : '—'));
    setText('adKpiCtrSub', imp > 0 ? (num(clk) + '클릭 / ' + num(imp) + '노출') : (s30 > 0 ? '노출·클릭 0건' : '분석 후 표시'));
    setText('adKpiCpc', clk > 0 && s30 ? won(s30 / clk) : (s30 > 0 ? '0원' : '—'));
    setText('adKpiCpcSub', clk > 0 ? (num(clk) + '클릭 기준') : (s30 > 0 ? '클릭 0건' : '분석 후 표시'));
  }

  /* ---------- 광고그룹 선택 ---------- */
  function loadGroups(cid) {
    if (!cid) { S.groups = []; renderGroups(); return Promise.resolve(); }
    state('adGroupState', '광고그룹 불러오는 중…');
    return apiGet('/ncc/adgroups', 'nccCampaignId=' + encodeURIComponent(cid)).then(function (list) {
      S.groups = list || [];
      renderGroups();
      state('adGroupState', '');
    }).catch(function (e) { state('adGroupState', '광고그룹을 읽지 못했습니다 · ' + e.message, 'bad'); });
  }
  function renderGroups() {
    var sel = $('adGroup');
    if (!sel) return;
    var h = '<option value="">광고그룹 선택</option>';
    S.groups.forEach(function (g) {
      h += '<option value="' + esc(g.nccAdgroupId) + '">' + esc(g.name) + ' · 입찰 ' + won(g.bidAmt) + ' · ' + (g.userLock ? 'OFF' : 'ON') + '</option>';
    });
    sel.innerHTML = h;
    if (S.adgroupId) sel.value = S.adgroupId;
  }

  /* ---------- 2) 분석 ---------- */
  function statsFor(ids, fields, preset) {
    var q = 'ids=' + ids.join(',') + '&fields=' + fields + '&datePreset=' + preset + '&timeIncrement=allDays';
    return apiGet('/stats', q).then(function (r) { return (r && r.data) || []; });
  }
  function statsOne(id, fields, preset) {
    var q = 'id=' + id + '&fields=' + fields + '&datePreset=' + preset + '&timeIncrement=allDays';
    return apiGet('/stats', q);
  }
  function statsBreak(id, fields, preset, breakdown) {
    var q = 'id=' + id + '&fields=' + fields + '&datePreset=' + preset + '&breakdown=' + breakdown + '&timeIncrement=allDays';
    return apiGet('/stats', q);
  }

  function analyze() {
    if (S.busy) return;
    if (!ready()) { toast('API 연동이 필요합니다'); renderNoKey(); return; }
    var gid = $('adGroup') ? $('adGroup').value : '';
    var cid = $('adCamp') ? $('adCamp').value : '';
    S.campaignId = cid; S.adgroupId = gid;
    if (!gid) { toast('광고그룹을 먼저 선택하세요'); return; }
    S.busy = true;
    var btn = $('adBtnAnalyze');
    if (btn) { btn.disabled = true; btn.textContent = '분석 중…'; }
    state('adAnalyzeState', '키워드·통계를 읽는 중입니다 (10~20초)…');

    S.keywords = []; S.ads = []; S.adsFor = ''; S.exts = []; S.extsFor = ''; S.extsErr = ''; S.kwStats = {}; S.adStats = {}; S.plan = []; S.report = null; S.analyzed = false;

    apiGet('/ncc/keywords', 'nccAdgroupId=' + encodeURIComponent(gid)).then(function (kws) {
      S.keywords = (kws || []).filter(function (k) { return !k.delFlag; });
      return apiGet('/ncc/ads', 'nccAdgroupId=' + encodeURIComponent(gid));
    }).then(function (ads) {
      S.ads = (ads || []).filter(function (a) { return !a.delFlag; });
      S.adsFor = gid;
      state('adAnalyzeState', '통계를 집계하는 중입니다…');
      var kwIds = S.keywords.map(function (k) { return k.nccKeywordId; });
      var adIds = S.ads.map(function (a) { return a.nccAdId; });
      var jobs = [];
      var kwParts = chunks(kwIds, 30), i;
      kwParts.forEach(function (part) {
        jobs.push(statsFor(part, F_KW, 'last30days').then(function (rows) {
          rows.forEach(function (r) { S.kwStats[r.id] = r; });
        }));
      });
      if (adIds.length) {
        chunks(adIds, 30).forEach(function (part) {
          jobs.push(statsFor(part, F_SMALL, 'last30days').then(function (rows) {
            rows.forEach(function (r) { S.adStats[r.id] = r; });
          }));
        });
      }
      jobs.push(statsOne(gid, F_SMALL, 'last7days').then(function (r) {
        var row = (r && r.data && r.data[0]) || {};
        S.groupStats7 = row;
      }).catch(function () { S.groupStats7 = null; }));
      jobs.push(statsOne(gid, F_SMALL, 'last30days').then(function (r) {
        var row = (r && r.data && r.data[0]) || {};
        S.groupStats = row;
      }).catch(function () { S.groupStats = null; }));
      jobs.push(loadPcMbl(gid, cid).then(function (r) { S.pcMbl = r; }).catch(function () { S.pcMbl = null; }));
      jobs.push(statsBreak(gid, F_SMALL, 'last7days', 'dayw').then(function (r) { S.dayw = r; }).catch(function () { S.dayw = null; }));
      jobs.push(statsBreak(gid, F_SMALL, 'last7days', 'hh24').then(function (r) { S.hh24 = r; }).catch(function () { S.hh24 = null; }));
      jobs.push(apiGet('/ncc/adgroups/' + encodeURIComponent(gid) + '/restricted-keywords', 'type=KEYWORD_PLUS_RESTRICT').then(function (r) { S.negs = r || []; }).catch(function () { S.negs = []; }));
      jobs.push(loadExts(gid, true).catch(function () { return []; }));
      return Promise.all(jobs);
    }).then(function () {
      aggregate();
      state('adAnalyzeState', '입찰가 추정치를 확인하는 중입니다…');
      return estimateBids();
    }).then(function () {
      buildPlan();
      S.analyzed = true;
      renderAll();
      S.logKw = null;
      logMember(false, true);
      state('adAnalyzeState', '분석 완료 · 키워드 ' + num(S.keywords.length) + '개 · ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }));
      if (btn) { btn.disabled = false; btn.textContent = '다시 분석'; }
      S.busy = false;
    }).catch(function (e) {
      S.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = '분석 실행'; }
      state('adAnalyzeState', e.message === 'NEED_KEY' ? '키를 확인해 주세요' : ('분석 실패 · ' + e.message), 'bad');
    });
  }

  function aggregate() {
    var imp = 0, clk = 0, spend = 0, ccnt = 0, conv = 0;
    S.keywords.forEach(function (k) {
      var s = S.kwStats[k.nccKeywordId] || {};
      imp += +s.impCnt || 0; clk += +s.clkCnt || 0; spend += +s.salesAmt || 0;
      ccnt += +s.ccnt || 0; conv += +s.convAmt || 0;
    });
    var g = S.groupStats || {};
    var g7 = S.groupStats7 || {};
    /* 플레이스 캠페인처럼 키워드가 없거나 키워드 통계가 0인데 그룹 30일 통계가 있는 경우 그룹 통계로 채움 */
    if (imp === 0 && clk === 0 && (g.impCnt != null || g.salesAmt != null)) {
      imp = +g.impCnt || 0;
      clk = +g.clkCnt || 0;
      spend = +g.salesAmt || 0;
      ccnt = +g.ccnt || 0;
      conv = +g.convAmt || 0;
    }
    /* 소재 30일 통계도 합산 대조 */
    if (imp === 0 && clk === 0 && S.ads && S.ads.length) {
      var aImp = 0, aClk = 0, aSpend = 0;
      S.ads.forEach(function (a) {
        var as = S.adStats[a.nccAdId] || {};
        aImp += +as.impCnt || 0; aClk += +as.clkCnt || 0; aSpend += +as.salesAmt || 0;
      });
      if (aImp > 0 || aClk > 0 || aSpend > 0) {
        imp = aImp; clk = aClk; spend = aSpend;
      }
    }
    S.kwStats.__imp30 = imp; S.kwStats.__clk30 = clk; S.kwStats.__spend30 = spend;
    S.kwStats.__ccnt30 = ccnt; S.kwStats.__conv30 = conv;
    S.tracking = ccnt > 0;
    /* 7일 소진: 7일 그룹 통계 우선, 없으면 30일 그룹 통계 또는 30일 소진 */
    S.kwStats.__spend7 = g7.salesAmt != null ? +g7.salesAmt : (g.salesAmt != null ? +g.salesAmt : spend);
    renderKpis();
  }

  /* 평균순위·입찰가 추정 — 모바일 3위 도달 입찰가를 실제 API로 받는다 */
  function estimateBids() {
    var list = S.keywords.filter(function (k) {
      var s = S.kwStats[k.nccKeywordId] || {};
      return (+s.clkCnt || 0) >= 1 || (+s.impCnt || 0) >= 50;
    }).slice(0, 100);
    if (!list.length) return Promise.resolve();
    var parts = chunks(list.map(function (k) { return k.nccKeywordId; }), 80);
    var jobs = parts.map(function (ids) {
      var body = { device: 'MOBILE', items: ids.map(function (id) { return { key: id, position: 3 }; }) };
      return apiSend('/estimate/average-position-bid/id', 'POST', '', body).then(function (r) {
        (r && r.estimate || []).forEach(function (e) { S.est[e.nccKeywordId] = e.bid; });
      }).catch(function () {});
    });
    return Promise.all(jobs);
  }

  /* ---------- 3) 헛클릭/의도 분류 ---------- */
  var NEG_WORDS = ['셀프', '재료', '도매', '수강생', '무료', '부작용', '타지역', '키트', '제품', '롯드', '자격증', '알바', '구인', '중고', '판매', '하는법', '배우는', '학원비'];
  var LOW_WORDS = ['종류', '유지기간', '유지', '관리법', '관리', '뜻', '사진', '방법', '이유', '차이', '효과', '원리', '기간', '얼마나'];
  var HIGH_WORDS = ['예약', '추천', '잘하는곳', '잘하는', '가격', '비용', '위치', '근처', '주변', '할인', '이벤트', '후기'];
  var REGIONS = [];

  function loadRegions() {
    REGIONS = [];
    try {
      var ch = JSON.parse(localStorage.getItem(scoped('dia_ad_region')) || 'null');
      if (ch && ch.loc) REGIONS = String(ch.loc).split(/[,\s]+/).filter(Boolean);
    } catch (e) {}
    if (!REGIONS.length) {
      /* 마이페이지 채널 연동에 저장된 지역·매장명을 참고 */
      try {
        var su = JSON.parse(localStorage.getItem('dia_sns_user') || 'null');
        if (su && su.loc) REGIONS = String(su.loc).split(/[,\s]+/).filter(Boolean);
      } catch (e) {}
    }
  }
  function intentOf(word) {
    var w = String(word || '');
    var neg = false, low = false, high = false, r;
    NEG_WORDS.forEach(function (x) { if (w.indexOf(x) >= 0) neg = true; });
    LOW_WORDS.forEach(function (x) { if (w.indexOf(x) >= 0) low = true; });
    HIGH_WORDS.forEach(function (x) { if (w.indexOf(x) >= 0) high = true; });
    for (var i = 0; i < REGIONS.length; i++) { if (w.indexOf(REGIONS[i]) >= 0) { high = true; break; } }
    if (/(역|동|구)\s*[가-힣]*(펌|연장|브로우|왁싱|네일|속눈썹)/.test(w)) high = true;
    if (neg) return 'neg';
    if (high) return 'high';
    if (low) return 'low';
    return 'mid';
  }
  var INTENT_LABEL = { high: '방문·예약 의도', mid: '일반 검색', low: '정보성', neg: '헛클릭 위험' };

  /* ---------- 4) 최적화 계획 ---------- */
  function floorBid() { return 70; }
  function round10(n) { return Math.max(floorBid(), Math.round((+n || 0) / 10) * 10); }

  function buildPlan() {
    var plan = [];
    var avgCtr = S.kwStats.__imp30 > 0 ? (S.kwStats.__clk30 / S.kwStats.__imp30) * 100 : 0;
    var tracking = S.tracking;

    S.keywords.forEach(function (k) {
      var s = S.kwStats[k.nccKeywordId] || {};
      var imp = +s.impCnt || 0, clk = +s.clkCnt || 0, spend = +s.salesAmt || 0;
      var ctr = +s.ctr || 0, rnk = +s.avgRnk || 0, cc = +s.ccnt || 0;
      var intent = intentOf(k.keyword);
      var bid = +k.bidAmt || 0;
      var pos3 = S.est[k.nccKeywordId] || 0;
      var kk = { id: k.nccKeywordId, gid: k.nccAdgroupId, keyword: k.keyword, intent: intent, bid: bid, pos3: pos3,
        imp: imp, clk: clk, spend: spend, ctr: ctr, rnk: rnk, ccnt: cc, cc: cc, locked: !!k.userLock, tracking: tracking };

      /* ① 실제 전환이 있는 효자 키워드는 보호 */
      if (tracking && cc >= 1) { kk.verdict = 'protect'; kk.why = '전환 ' + cc + '건 — 보호(변경 없음)'; plan.push(kk); return; }

      /* ② 누수(돈 먹는 하마) */
      var lowEff = tracking ? (cc === 0) : (ctr < avgCtr * 0.6 || (rnk > 5 && intent !== 'high'));
      if (spend >= 3000 && clk >= 3 && lowEff && intent !== 'high') {
        if ((spend >= 5000 && clk >= 5) || intent === 'neg') {
          kk.verdict = 'off'; kk.after = 0;
          kk.why = '30일 ' + won(spend) + ' 소진 · 클릭 ' + clk + ' · ' + (tracking ? '전환 0' : 'CTR ' + pct(ctr) + '로 그룹 평균(' + pct(avgCtr) + ') 미달') + ' → 일시중지';
          plan.push(kk); return;
        }
        kk.verdict = 'down'; kk.after = floorBid();
        kk.why = '30일 ' + won(spend) + ' 소진 · ' + (tracking ? '전환 0' : '효율 낮음') + ' → 최저 입찰';
        plan.push(kk); return;
      }

      /* ③ 헛클릭 위험은 소액이라도 즉시 하향 */
      if (intent === 'neg' && clk >= 2 && cc === 0) {
        kk.verdict = spend >= 3000 ? 'off' : 'down'; kk.after = kk.verdict === 'off' ? 0 : floorBid();
        kk.why = '헛클릭 위험 단어 포함 · 클릭 ' + clk + ' · ' + won(spend);
        plan.push(kk); return;
      }

      /* ④ 정보성 키워드는 최저 입찰 */
      if (intent === 'low' && clk >= 2 && cc === 0 && bid > floorBid()) {
        kk.verdict = 'down'; kk.after = floorBid();
        kk.why = '정보성 검색어 · 방문 의도 낮음 → 최저 입찰';
        plan.push(kk); return;
      }

      /* ⑤ 황금 키워드: 3~8위 턱걸이인데 방문 의도 높음 → 3위 도달 입찰까지 상향 */
      if (pos3 > 0 && intent !== 'neg' && (intent === 'high' || ctr >= avgCtr) && rnk >= 3.2 && rnk <= 8 && clk >= 1) {
        if (pos3 > bid * 1.02) {
          var up = Math.min(round10(pos3), Math.round(bid * 1.3 / 10) * 10);
          if (up > bid) {
            kk.verdict = 'up'; kk.after = up;
            kk.why = '평균 ' + (Math.round(rnk * 10) / 10) + '위 · 3위 도달 입찰 ' + won(pos3) + ' → ' + won(up) + '까지 상향';
            plan.push(kk); return;
          }
        }
      }

      /* ⑥ 1위 과입찰 → 3위 도달 입찰로 하향 */
      if (pos3 > 0 && rnk > 0 && rnk <= 1.6 && bid >= pos3 * 1.25 && cc === 0) {
        kk.verdict = 'down'; kk.after = round10(pos3);
        kk.why = '평균 ' + (Math.round(rnk * 10) / 10) + '위로 1위 유지 중 · 3위 도달 입찰 ' + won(pos3) + ' → ' + won(round10(pos3)) + '로 하향(과입찰)';
        plan.push(kk); return;
      }

      /* ⑤-2 3위 도달 입찰가를 못 받은 경우(조회 전용 키) — 실제 CPC 기준으로 보수적 상향 */
      if (!pos3 && (intent === 'high' || (avgCtr > 0 && ctr >= avgCtr)) && rnk >= 3.2 && rnk <= 8 && clk >= 2 && bid > 0) {
        var cap = Math.round(bid * 1.15 / 10) * 10;
        var up2 = round10(Math.min(cap, Math.max(bid + 30, (+s.cpc || 0) * 1.2)));
        if (up2 > bid) {
          kk.verdict = 'up'; kk.after = up2;
          kk.why = '평균 ' + (Math.round(rnk * 10) / 10) + '위 턱걸이 · 방문 의도 · 현재 CPC ' + won(s.cpc) + ' 기준 +' + Math.round((up2 / bid - 1) * 100) + '% 보수적 상향';
          plan.push(kk); return;
        }
      }

      kk.verdict = 'keep';
      kk.why = clk > 0 ? ('클릭 ' + clk + ' · CTR ' + pct(ctr) + ' — 유지') : '노출 적음 — 유지';
      plan.push(kk);
    });

    /* ⑦ 패자 소재 OFF */
    var adBest = 0;
    S.ads.forEach(function (a) { var s = S.adStats[a.nccAdId] || {}; adBest = Math.max(adBest, +s.ctr || 0); });
    S.ads.forEach(function (a) {
      var s = S.adStats[a.nccAdId] || {};
      var ctr = +s.ctr || 0, imp = +s.impCnt || 0;
      if (imp >= 300 && adBest > 0 && ctr < adBest * 0.7) {
        plan.push({ id: a.nccAdId, keyword: (a.ad && a.ad.headline) || a.nccAdId, intent: 'ad', verdict: 'ad_off', why: 'CTR ' + pct(ctr) + ' · 최고 소재 ' + pct(adBest) + ' → 패자 소재 OFF', spend: +s.salesAmt || 0 });
      }
    });

    /* ⑧ PC/모바일 가중치 */
    var devRows = breakdownRows(S.pcMbl);
    if (devRows.length === 2) {
      var pc = devRows.filter(function (r) { return r.name === 'PC'; })[0];
      var mo = devRows.filter(function (r) { return r.name === '모바일'; })[0];
      if (pc && mo && mo.clkCnt > 0 && pc.clkCnt > 0) {
        var pcCtr = pc.impCnt ? pc.clkCnt / pc.impCnt * 100 : 0;
        var moCtr = mo.impCnt ? mo.clkCnt / mo.impCnt * 100 : 0;
        if (pcCtr < moCtr * 0.6 && pc.cpc > mo.cpc * 2) {
          plan.push({ verdict: 'weight', intent: 'device', keyword: 'PC/모바일 입찰 가중치', why: 'PC CTR ' + pct(pcCtr) + '(CPC ' + won(pc.cpc) + ') vs 모바일 CTR ' + pct(moCtr) + '(CPC ' + won(mo.cpc) + ') → PC 70%·모바일 110% 제안', pcW: 70, moW: 110 });
        }
      }
    }

    S.plan = plan;
    S.report = buildReport(plan);
  }

  function breakdownRows(res) {
    var d = (res && res.data && res.data[0] && res.data[0].breakdowns) || [];
    return d.map(function (x) {
      return { name: x.name, impCnt: +x.impCnt || 0, clkCnt: +x.clkCnt || 0, salesAmt: +x.salesAmt || 0, ctr: +x.ctr || 0, cpc: +x.cpc || 0 };
    });
  }

  function buildReport(plan) {
    var off = plan.filter(function (p) { return p.verdict === 'off'; });
    var down = plan.filter(function (p) { return p.verdict === 'down'; });
    var up = plan.filter(function (p) { return p.verdict === 'up'; });
    var adOff = plan.filter(function (p) { return p.verdict === 'ad_off'; });
    var w = plan.filter(function (p) { return p.verdict === 'weight'; });
    var protect = plan.filter(function (p) { return p.verdict === 'protect'; });
    var saveOff = off.reduce(function (a, p) { return a + (p.spend || 0); }, 0);
    var saveDown = down.reduce(function (a, p) {
      if (!p.bid || !p.after) return a;
      var ratio = Math.max(0, (p.bid - p.after) / p.bid);
      return a + (p.spend || 0) * ratio;
    }, 0);
    var addUp = up.reduce(function (a, p) {
      if (!p.bid || !p.after) return a;
      var ratio = (p.after - p.bid) / p.bid;
      return a + (p.spend || 0) * ratio * 0.5;
    }, 0);
    return {
      off: off.length, down: down.length, up: up.length, adOff: adOff.length, weight: w.length, protect: protect.length,
      keep: plan.filter(function (p) { return p.verdict === 'keep'; }).length,
      saveOff: saveOff, saveDown: saveDown, addUp: addUp,
      saveTotal: saveOff + saveDown,
      net: saveOff + saveDown - addUp
    };
  }

  /* ---------- 5) 렌더 ---------- */
  function renderAll() {
    renderTrackingBanner();
    renderPlan();
    renderIntentTable();
    renderLeak();
    renderTime();
    renderDevices();
    renderAb();
    renderNegList();
  }

  function renderTrackingBanner() {
    var el = $('adTrackNote');
    if (!el) return;
    if (!S.analyzed) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    if (S.tracking) {
      el.className = 'ad-note is-ok';
      el.innerHTML = '<b>전환 추적 정상</b> — 최근 30일 전환 ' + num(S.kwStats.__ccnt30) + '건(전환매출 ' + won(S.kwStats.__conv30) + '). 전환수·CPA 기준으로 가짜 효자를 가려냅니다.';
    } else {
      el.className = 'ad-note is-warn';
      el.innerHTML = '<b>이 계정은 전환 추적이 설정돼 있지 않습니다</b> — 예약이 실제로 일어나도 전환수(ccnt)가 0으로 내려오는 계정입니다. 그래서 <b>ccnt 0을 이유로 효자 키워드를 정지하지 않았습니다.</b> 대신 클릭률·평균순위·검색 의도(예약/정보성/헛클릭)로만 안전하게 판정했습니다. <span class="ad-dim">(네이버 광고관리 > 도구 > 전환 추적 설정 시 이 계정도 전환 기반 판정으로 바뀝니다)</span>';
    }
  }

  var V_BADGE = {
    off: ['일시중지', 'red'], down: ['입찰 하향', 'amber'], up: ['입찰 상향', 'green'],
    keep: ['유지', 'gray'], protect: ['보호', 'blue'], ad_off: ['소재 OFF', 'red'], weight: ['기기 가중치', 'violet']
  };

  function renderPlan() {
    var r = S.report;
    if (!r) return;
    setText('adSumOff', num(r.off));
    setText('adSumDown', num(r.down));
    setText('adSumUp', num(r.up));
    setText('adSumAdOff', num(r.adOff));
    setText('adSumSave', won(r.saveTotal));
    setText('adSumNet', (r.net >= 0 ? '월 약 ' + won(r.net) : '월 약 -' + won(-r.net)));

    var rows = S.plan.filter(function (p) { return p.verdict !== 'keep'; });
    if (!rows.length) {
      setHtml('adPlanBody', '<tr><td colspan="6" class="ad-empty">바꿀 곳이 없습니다 — 지금 구조가 효율 기준을 넘겼습니다.</td></tr>');
    } else {
      setHtml('adPlanBody', rows.map(function (p) {
        var b = V_BADGE[p.verdict] || ['—', 'gray'];
        var cur = p.verdict === 'weight' ? 'PC ' + (p.pcW || 100) + '% / 모바일 100%' : (p.verdict === 'ad_off' ? 'ON' : won(p.bid));
        var nxt = p.verdict === 'weight' ? 'PC ' + p.pcW + '% / 모바일 ' + p.moW + '%' : (p.verdict === 'off' || p.verdict === 'ad_off' ? 'OFF' : won(p.after));
        var name = p.verdict === 'ad_off' ? ('소재 · ' + p.keyword) : ('<b>' + esc(p.keyword) + '</b>' + (p.intent && INTENT_LABEL[p.intent] ? ' <span class="ad-intent is-' + p.intent + '">' + INTENT_LABEL[p.intent] + '</span>' : ''));
        return '<tr><td>' + name + '</td><td class="ad-num">' + cur + '</td><td class="ad-num">' + nxt + '</td>' +
          '<td>' + esc(p.why) + '</td><td class="ad-center"><span class="ad-badge is-' + b[1] + '">' + b[0] + '</span></td>' +
          '<td class="ad-num">' + (p.spend ? won(p.spend) : '—') + '</td></tr>';
      }).join(''));
    }
    renderReportBox();
  }

  function renderReportBox() {
    var r = S.report;
    var el = $('adReport');
    if (!el || !r) return;
    var lines = [];
    lines.push('<div class="ad-rep-hd">광고 최적화 리포트 <span>' + new Date().toLocaleString('ko-KR') + '</span></div>');
    lines.push('<div class="ad-rep-grid">' +
      repCell('일시중지', r.off + '개', 'red') +
      repCell('입찰 하향', r.down + '개', 'amber') +
      repCell('입찰 상향', r.up + '개', 'green') +
      repCell('패자 소재 OFF', r.adOff + '개', 'red') +
      repCell('보호(전환 효자)', r.protect + '개', 'blue') +
      repCell('예상 절감', won(r.saveTotal), 'violet') +
      '</div>');
    lines.push('<div class="ad-rep-sum">한 달 예상 절감 <b>' + won(r.saveTotal) + '</b> ' +
      (r.addUp > 0 ? '(상향 1건당 추가 예상 ' + won(r.addUp) + ' 차감 반영 시 순절감 <b>' + won(r.net) + '</b>)' : '') +
      ' · 판정 기준: 최근 30일 키워드 통계 + 모바일 3위 도달 입찰가 + 7일 기기·요일·시간대 분해</div>');
    if (!S.tracking) lines.push('<div class="ad-rep-warn">전환 추적 미설정 계정이라 전환수 기반 판정은 적용하지 않았습니다.</div>');
    el.innerHTML = lines.join('');
  }
  function repCell(l, v, c) { return '<div class="ad-rep-cell"><span class="ad-rep-l">' + l + '</span><b class="is-' + c + '">' + v + '</b></div>'; }

  function renderIntentTable() {
    var t = $('adIntentBody');
    if (!t) return;
    var rows = S.keywords.map(function (k) {
      var s = S.kwStats[k.nccKeywordId] || {};
      return { k: k, s: s, intent: intentOf(k.keyword) };
    });
    var cnt = { high: 0, mid: 0, low: 0, neg: 0 };
    rows.forEach(function (r) { cnt[r.intent]++; });
    setText('adIntentHigh', cnt.high); setText('adIntentMid', cnt.mid); setText('adIntentLow', cnt.low); setText('adIntentNeg', cnt.neg);
    var show = rows.filter(function (r) { return (+r.s.clkCnt || 0) > 0 || (+r.s.impCnt || 0) > 0; })
      .sort(function (a, b) { return (+b.s.salesAmt || 0) - (+a.s.salesAmt || 0); }).slice(0, 30);
    if (!show.length) { t.innerHTML = '<tr><td colspan="8" class="ad-empty">통계가 있는 키워드가 없습니다.</td></tr>'; return; }
    t.innerHTML = show.map(function (r) {
      var s = r.s;
      return '<tr><td><b>' + esc(r.k.keyword) + '</b></td>' +
        '<td class="ad-center"><span class="ad-intent is-' + r.intent + '">' + INTENT_LABEL[r.intent] + '</span></td>' +
        '<td class="ad-num">' + num(s.impCnt) + '</td><td class="ad-num">' + num(s.clkCnt) + '</td>' +
        '<td class="ad-num">' + pct(s.ctr) + '</td><td class="ad-num">' + won(s.cpc) + '</td>' +
        '<td class="ad-num">' + won(s.salesAmt) + '</td><td class="ad-num">' + (s.avgRnk ? (Math.round(s.avgRnk * 10) / 10) + '위' : '—') + '</td></tr>';
    }).join('');
  }

  /* 헛클릭 방어 */
  function negWords() {
    try {
      var v = localStorage.getItem(scoped(LS_NEG));
      if (v) return String(v).split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    } catch (e) {}
    return NEG_WORDS.slice();
  }
  function renderLeak() {
    var ta = $('adNegWords');
    if (ta && !ta.value) ta.value = negWords().join(', ');
    var t = $('adLeakBody');
    if (!t) return;
    var words = negWords();
    var hits = S.keywords.map(function (k) {
      var w = k.keyword, hit = '';
      words.forEach(function (x) { if (w.indexOf(x) >= 0) hit = x; });
      if (!hit) return null;
      var s = S.kwStats[k.nccKeywordId] || {};
      return { k: k, s: s, hit: hit };
    }).filter(Boolean).sort(function (a, b) { return (+b.s.salesAmt || 0) - (+a.s.salesAmt || 0); });
    setText('adLeakCount', hits.length + '개');
    setText('adLeakSpend', won(hits.reduce(function (a, h) { return a + (+h.s.salesAmt || 0); }, 0)));
    if (!hits.length) {
      t.innerHTML = '<tr><td colspan="6" class="ad-empty">제외 단어에 걸리는 키워드가 없습니다. (문구를 직접 추가해 다시 확인할 수 있습니다)</td></tr>';
    } else {
      t.innerHTML = hits.map(function (h) {
        var s = h.s;
        return '<tr><td><b>' + esc(h.k.keyword) + '</b></td><td class="ad-center"><span class="ad-intent is-neg">' + esc(h.hit) + '</span></td>' +
          '<td class="ad-num">' + num(s.clkCnt) + '</td><td class="ad-num">' + won(s.salesAmt) + '</td>' +
          '<td class="ad-num">' + pct(s.ctr) + '</td><td class="ad-num">' + (h.k.userLock ? 'OFF' : 'ON') + '</td></tr>';
      }).join('');
    }
  }

  /* 요일·시간대 */
  function renderTime() {
    var dayRows = breakdownRows(S.dayw);
    var dt = $('adDayBody');
    if (dt) {
      if (!dayRows.length) dt.innerHTML = '<tr><td colspan="5" class="ad-empty">요일 통계를 읽지 못했습니다(최근 7일 기준만 제공).</td></tr>';
      else {
        var totC = dayRows.reduce(function (a, r) { return a + r.clkCnt; }, 0) || 1;
        dt.innerHTML = dayRows.map(function (r) {
          return '<tr><td>' + esc(r.name) + '</td><td class="ad-num">' + num(r.clkCnt) + '</td><td class="ad-num">' + won(r.salesAmt) + '</td>' +
            '<td class="ad-num">' + pct(r.ctr) + '</td><td><div class="ad-bar"><i style="width:' + Math.round(r.clkCnt / totC * 100) + '%"></i></div></td></tr>';
        }).join('');
      }
    }
    var hh = breakdownRows(S.hh24);
    var box = $('adHourBars');
    if (box) {
      if (!hh.length) box.innerHTML = '<div class="ad-empty">시간대 통계를 읽지 못했습니다.</div>';
      else {
        var maxC = Math.max.apply(null, hh.map(function (r) { return r.clkCnt; }).concat([1]));
        box.innerHTML = hh.map(function (r) {
          var h = Math.round(r.clkCnt / maxC * 100);
          var night = /^0[0-6]시/.test(r.name) || /^0[0-5]시/.test(r.name);
          return '<div class="ad-hbar' + (night ? ' is-night' : '') + '"><span>' + esc(r.name.replace('시~', '~').replace('시', '')) + '</span><div><i style="height:' + Math.max(2, h) + '%"></i></div><em>' + (r.clkCnt || '') + '</em></div>';
        }).join('');
      }
    }
    /* 진단 */
    var note = $('adTimeNote');
    if (note) {
      if (!hh.length) { note.innerHTML = ''; }
      else {
        var nightRows = hh.filter(function (r) { return /^(0[0-6])시/.test(r.name); });
        var nightClk = nightRows.reduce(function (a, r) { return a + r.clkCnt; }, 0);
        var nightCost = nightRows.reduce(function (a, r) { return a + r.salesAmt; }, 0);
        var allClk = hh.reduce(function (a, r) { return a + r.clkCnt; }, 0) || 1;
        var peak = hh.slice().sort(function (a, b) { return b.clkCnt - a.clkCnt; }).slice(0, 3).filter(function (r) { return r.clkCnt > 0; });
        var html = '';
        html += '<div class="ad-note ' + (nightClk >= 2 && nightCost >= 300 ? 'is-warn' : 'is-ok') + '">';
        html += '<b>새벽(00~06시) ' + (nightClk >= 2 && nightCost >= 300 ? '헛클릭 의심' : '특이 없음') + '</b> — 클릭 ' + num(nightClk) + '건 · ' + won(nightCost) +
          ' (전체 클릭의 ' + pct(nightClk / allClk * 100, 0) + ')';
        html += nightClk >= 2 && nightCost >= 300 ? ' · 광고관리 > 광고그룹 > 요일·시간대 설정에서 00~06시 노출을 끄면 이만큼이 바로 아껴집니다.' : ' · 지금은 새벽 노출을 건드리지 않아도 됩니다.';
        html += '</div>';
        if (peak.length) {
          html += '<div class="ad-note is-ok"><b>예약 문의 피크</b> — ' + peak.map(function (r) { return esc(r.name) + ' ' + num(r.clkCnt) + '클릭'; }).join(' · ') +
            ' 에 클릭이 몰립니다. 이 시간대엔 입찰가를 낮추지 말고 유지하세요.</div>';
        }
        note.innerHTML = html;
      }
    }
  }

  function renderDevices() {
    var t = $('adDevBody'), note = $('adDevNote');
    if (!t) return;
    var rows = breakdownRows(S.pcMbl);
    var pre = (S.pcMbl && S.pcMbl.__preset) || 'last7days';
    var preTxt = pre === 'last30days' ? '최근 30일' : '최근 7일';
    if (note) note.textContent = '';
    if (!rows.length) {
      t.innerHTML = '<tr><td colspan="5" class="ad-empty">' + preTxt + ' 기기별 노출·클릭이 없습니다.</td></tr>';
      return;
    }
    function norm(n) { return String(n == null ? '' : n).replace(/\s+/g, '').toLowerCase(); }
    var pc = null, mo = null;
    rows.forEach(function (r) {
      var n = norm(r.name);
      if (!pc && n === 'pc') pc = r;
      else if (!mo && (n.indexOf('모바일') >= 0 || n.indexOf('mobile') >= 0 || n === 'mo')) mo = r;
    });
    if (!pc && !mo && rows.length >= 2) { renderDevRows(t, rows); return; }
    var zero = function (n) { return { name: n, impCnt: 0, clkCnt: 0, salesAmt: 0, ctr: 0, cpc: 0 }; };
    var list = [pc || zero('PC'), mo || zero('모바일')];
    var tot = list[0].clkCnt + list[1].clkCnt;
    t.innerHTML = list.map(function (r) {
      return '<tr><td>' + esc(r.name) + '</td><td class="ad-num">' + num(r.clkCnt) + '</td><td class="ad-num">' + won(r.salesAmt) + '</td>' +
        '<td class="ad-num">' + pct(r.ctr) + '</td><td class="ad-num">' + (tot ? Math.round(r.clkCnt / tot * 100) : 0) + '%</td></tr>';
    }).join('');
    if (note && pre !== 'last7days') note.textContent = preTxt + ' 기준으로 표시합니다 (최근 7일 데이터 없음).';
  }
  function renderDevRows(t, rows) {
    var totC = rows.reduce(function (a, r) { return a + r.clkCnt; }, 0) || 1;
    t.innerHTML = rows.map(function (r) {
      return '<tr><td>' + esc(r.name) + '</td><td class="ad-num">' + num(r.clkCnt) + '</td><td class="ad-num">' + won(r.salesAmt) + '</td>' +
        '<td class="ad-num">' + pct(r.ctr) + '</td><td class="ad-num">' + Math.round(r.clkCnt / totC * 100) + '%</td></tr>';
    }).join('');
  }
  /* 기기별 통계: 7일 그룹 → 30일 그룹 → 7일 캠페인 → 30일 캠페인 순으로 비어 있지 않은 것을 쓴다 */
  function loadPcMbl(gid, cid) {
    var tries = [[gid, 'last7days'], [gid, 'last30days'], [cid, 'last7days'], [cid, 'last30days']];
    function step(i) {
      if (i >= tries.length) return Promise.resolve(null);
      var id = tries[i][0];
      if (!id) return step(i + 1);
      return statsBreak(id, F_SMALL, tries[i][1], 'pcMblTp').then(function (r) {
        if (breakdownRows(r).length) { r.__preset = tries[i][1]; return r; }
        return step(i + 1);
      }).catch(function () { return step(i + 1); });
    }
    return step(0);
  }

  /* 소재 A/B · 유전자 진화 */
  /* ── 판정 파라미터 (창고 abauto.gs v43 과 동일) ─────────────────────────── */
  var ST_PRIOR = 0.5;        /* Jeffreys 사전분포 Beta(0.5,0.5) */
  var ST_SIMPSON = 48;       /* 초기 심슨 구간 수 */
  var ST_EPS = 1e-11;        /* 적응 심슨 허용오차 */
  var ST_DEPTH = 22;         /* 최대 재귀 깊이 */
  var ST_ALPHA = 0.05;       /* 1종 오류 */
  var ST_SIG = 0.95;         /* 베이지안 패배 확률 임계 */
  var ST_EL_MIN = 0.001;     /* 기대손실 임계 (CTR 0.1%p) */
  var ST_PROTECT = 50;       /* 신생 소재 보호 — 이 노출 미만은 절대 OFF 금지 */
  var ST_LO = 100;           /* 조기 판정 최소 노출 */
  var ST_ZERO = 150;         /* 무반응(클릭 0) 교체 노출 */
  var ST_HOLD = 500;         /* 접전 최대 보류 */
  var SAMPLE_LO = ST_LO;     /* (기존 이름 호환) */
  var SAMPLE_OK = ST_HOLD;

  /* ---- 수리통계 엔진 (외부 라이브러리 없음 · 서버와 동일 구현) ---------- */
  var ST_LANCZOS = [676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7];
  function stLgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - stLgamma(1 - x);
    x -= 1;
    var a = 0.99999999999980993, t = x + 7.5;
    for (var i = 0; i < 8; i++) a += ST_LANCZOS[i] / (x + i + 1);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function stLnBeta(a, b) { return stLgamma(a) + stLgamma(b) - stLgamma(a + b); }
  function stBetacf(a, b, x) {
    var MAXIT = 300, EPS = 3e-14, FPMIN = 1e-300;
    var qab = a + b, qap = a + 1, qam = a - 1;
    var c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    var h = d;
    for (var m = 1; m <= MAXIT; m++) {
      var m2 = 2 * m;
      var aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      var del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }
  /* 정규화 불완전 베타 I_x(a,b) */
  function stIbeta(a, b, x) {
    if (!(x > 0)) return 0;
    if (x >= 1) return 1;
    var bt = Math.exp(stLgamma(a + b) - stLgamma(a) - stLgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return bt * stBetacf(a, b, x) / a;
    return 1 - bt * stBetacf(b, a, 1 - x) / b;
  }
  function stPost(k, n) {
    k = Math.max(0, +k || 0);
    n = Math.max(k, +n || 0);
    var a = k + ST_PRIOR, b = (n - k) + ST_PRIOR;
    return { a: a, b: b, lnB: stLnBeta(a, b), mean: a / (a + b) };
  }
  function stPdf(x, p) {
    if (!(x > 0) || !(x < 1)) return 0;
    return Math.exp((p.a - 1) * Math.log(x) + (p.b - 1) * Math.log(1 - x) - p.lnB);
  }
  /* P(θbest > θi) · 기대손실 E[max(θbest-θi,0)]
     코사인 변환 + 사후 평균±3sd 분할 + 적응 심슨(1e-11) — 서버와 동일 */
  function stSimp(f, a, b, fa, fm, fb) { return (b - a) / 6 * (fa + 4 * fm + fb); }
  function stAdapt(f, a, b, eps, whole, fa, fm, fb, depth) {
    var m = (a + b) / 2, lm = (a + m) / 2, rm = (m + b) / 2;
    var flm = f(lm), frm = f(rm);
    var left = stSimp(f, a, m, fa, flm, fm), right = stSimp(f, m, b, fm, frm, fb);
    if (depth <= 0 || Math.abs(left + right - whole) <= 15 * eps) {
      return left + right + (left + right - whole) / 15;
    }
    return stAdapt(f, a, m, eps / 2, left, fa, flm, fm, depth - 1) +
           stAdapt(f, m, b, eps / 2, right, fm, frm, fb, depth - 1);
  }
  function stUof(x) {
    x = Math.min(1, Math.max(0, x));
    return Math.acos(1 - 2 * x) / Math.PI;
  }
  function stCrit(pb, pc) {
    var pts = [0, 0.5, 1], ps = [pb, pc];
    for (var i = 0; i < 2; i++) {
      var p = ps[i], a = p.a, b = p.b, mean = a / (a + b);
      var sd = Math.sqrt(a * b / ((a + b) * (a + b) * (a + b + 1)));
      var ks = [-3, -1, 0, 1, 3];
      for (var j = 0; j < ks.length; j++) pts.push(stUof(mean + ks[j] * sd));
    }
    pts.sort(function (x, y) { return x - y; });
    var out = [];
    for (var k = 0; k < pts.length; k++) {
      var v = pts[k];
      if (v < 0 || v > 1) continue;
      if (!out.length || v - out[out.length - 1] > 1e-9) out.push(v);
    }
    return out;
  }
  function stCompare(best, chal) {
    var pb = stPost(best.clk, best.imp), pc = stPost(chal.clk, chal.imp);
    var pts = stCrit(pb, pc);
    function px(u) { return (1 - Math.cos(Math.PI * u)) / 2; }
    function jac(u) { return (Math.PI / 2) * Math.sin(Math.PI * u); }
    var fP = function (u) {
      var x = px(u);
      return stPdf(x, pb) * stIbeta(pc.a, pc.b, x) * jac(u);
    };
    var fL = function (u) {
      var x = px(u);
      var Fc = stIbeta(pc.a, pc.b, x);
      var Gc = pc.mean * stIbeta(pc.a + 1, pc.b, x);
      var el = x * Fc - Gc;
      if (el < 0) el = 0;
      return stPdf(x, pb) * el * jac(u);
    };
    function run(f) {
      var tot = 0;
      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i], b = pts[i + 1];
        var fa = f(a), fm = f((a + b) / 2), fb = f(b);
        tot += stAdapt(f, a, b, ST_EPS, stSimp(f, a, b, fa, fm, fb), fa, fm, fb, ST_DEPTH);
      }
      return tot;
    }
    var P = run(fP), EL = run(fL);
    if (!(P >= 0)) P = 0;
    if (P > 1) P = 1;
    if (!(EL >= 0)) EL = 0;
    return { p: P, el: EL };
  }
  /* Wilson 95% 신뢰구간 */
  function stWilson(k, n, z) {
    z = z || 1.959963984540054;
    k = Math.max(0, +k || 0);
    n = Math.max(0, +n || 0);
    if (!n) return { lo: 0, hi: 0 };
    var p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n);
    var s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return { lo: Math.max(0, (c - s) / d), hi: Math.min(1, (c + s) / d) };
  }
  function stErfc(x) {
    var z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    var ans = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
      t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
        t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? ans : 2 - ans;
  }
  /* 합동(pooled) 단측 Z검정 p-value — H1: CTRbest > CTRi */
  function stZP(kb, nb, ki, ni) {
    kb = +kb || 0; nb = +nb || 0; ki = +ki || 0; ni = +ni || 0;
    if (!nb || !ni) return 1;
    var p = (kb + ki) / (nb + ni);
    var se = Math.sqrt(p * (1 - p) * (1 / nb + 1 / ni));
    if (!(se > 0)) return 1;
    return 0.5 * stErfc(((kb / nb - ki / ni) / se) / Math.SQRT2);
  }
  function fmtP(p) { return (+p < 0.0001) ? '<0.0001' : String(Math.round(+p * 10000) / 10000); }
  function fmtA(a) { return String(Math.round(+a * 10000) / 10000); }
  var GENE_LEX = [
    ['속눈썹펌', '시술'], ['까치산역', '역세권'], ['까치산', '지역'], ['화곡', '지역'], ['신정', '지역'], ['목동', '지역'], ['강서', '지역'],
    ['1:1', '1:1 맞춤'], ['1인샵', '1인샵'], ['1인', '1인샵'], ['유지력', '유지력'], ['가성비', '가성비'], ['직장인', '직장인'],
    ['당일', '당일'], ['예약', '예약'], ['무료', '무료'], ['할인', '할인'], ['이벤트', '이벤트'], ['첫방문', '첫방문'], ['재방문', '재방문'],
    ['자연', '자연스러움'], ['붙임', '붙임'], ['리프팅', '리프팅'], ['아이라인', '아이라인'], ['모질', '모질'], ['주차', '주차'],
    ['수강', '수강'], ['국비', '국비'], ['실무', '실무'], ['자격증', '자격증'], ['30분', '소요시간'], ['역앞', '역앞'], ['근처', '접근성'],
    ['창업', '창업'], ['학원', '학원'], ['아카데미', '아카데미'], ['초보', '초보'], ['원데이', '원데이클래스'], ['클래스', '클래스'],
    ['소수정예', '소수정예'], ['밀착', '밀착'], ['보수교육', '보수교육'], ['자격', '자격']
  ];
  function adGenes(txt) {
    var s = String(txt || '').toLowerCase(), out = [];
    GENE_LEX.forEach(function (g) {
      if (s.indexOf(g[0]) < 0) return;
      for (var i = 0; i < out.length; i++) { if (out[i].indexOf(g[0]) >= 0 || g[0].indexOf(out[i]) >= 0) return; }
      out.push(g[0]);
    });
    return out;
  }
  function adMetric(a) {
    var s = (S.adStats && S.adStats[a && a.nccAdId]) || {};
    return { imp: +s.impCnt || 0, clk: +s.clkCnt || 0, ctr: +s.ctr || 0, cpc: +s.cpc || 0, cost: +s.salesAmt || 0 };
  }
  function adImgs(a) {
    var d = (a && a.ad) || {}, out = [], seen = {};
    function add(u) {
      if (typeof u !== 'string') return;
      u = u.trim();
      if (!/^https?:\/\//i.test(u) || seen[u]) return;
      seen[u] = 1;
      out.push(u);
    }
    function scan(v, depth) {
      if (!v || depth > 3) return;
      if (typeof v === 'string') { add(v); return; }
      if (Array.isArray(v)) { v.forEach(function (x) { scan(x, depth + 1); }); return; }
      if (typeof v === 'object') {
        ['imageUrl', 'thumbnailUrl', 'thumbUrl', 'imgUrl', 'url', 'src', 'image', 'imagePath'].forEach(function (k) {
          if (v[k] && k !== 'pc' && k !== 'mobile') scan(v[k], depth + 1);
        });
      }
    }
    scan(d.images, 0);
    scan(d.image, 0);
    scan(d.imageUrl, 0);
    scan(d.thumbnailUrl, 0);
    scan(d.thumbUrl, 0);
    scan(d.info, 0);
    return out;
  }
  function adThumbHtml(imgs, size) {
    if (!imgs || !imgs.length) return '';
    var sz = size || 42;
    return '<span style="display:inline-flex;gap:4px;vertical-align:middle;margin-right:8px;">' +
      imgs.slice(0, 3).map(function (u) {
        return '<a href="' + esc(u) + '" target="_blank" rel="noopener" title="소재 이미지 크게 보기" style="display:inline-block;width:' + sz + 'px;height:' + sz + 'px;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;background:#f8fafc;flex:0 0 auto;">' +
          '<img src="' + esc(u) + '" alt="소재 이미지" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;">' +
          '</a>';
      }).join('') + '</span>';
  }
  function adStateBadge(r) {
    if (r.lock) return ['OFF', 'gray'];
    var ins = String(r.inspectStatus || '').toUpperCase();
    var st = String(r.adStatus || '').toUpperCase();
    if (ins === 'UNDER_REVIEW' || ins === 'PENDING' || st === 'INSPECTING') return ['검수 중', 'amber'];
    if (ins === 'REJECTED' || st === 'REJECTED') return ['반려', 'red'];
    if (st === 'ELIGIBLE' || ins === 'APPROVED') return ['노출 가능', 'green'];
    return [st || ins || '대기', 'gray'];
  }
  function abRow(a) {
    var m = adMetric(a), d = (a && a.ad) || {};
    var head = String(d.headline || (d.info && d.info.name) || '').trim(), desc = String(d.description || '').trim();
    return {
      id: a.nccAdId, head: head, desc: desc, imp: m.imp, clk: m.clk, ctr: m.ctr, cpc: m.cpc, cost: m.cost,
      genes: adGenes(head + ' ' + desc), lock: !!a.userLock,
      inspectStatus: a.inspectStatus || '', adStatus: a.status || '', statusReason: a.statusReason || '',
      imgs: adImgs(a)
    };
  }
  /* 우성 = 노출 100회↑ 중 CTR 최고(동률이면 CPC 낮은 쪽).
     열성 = ① 무반응 교체(노출 150↑·클릭 0·우성 클릭 3↑)
            ② 조기 확정(노출 100↑ · p < α_adj · 패배확률 95%↑ · 기대손실 0.1%p↑)
            ③ 500회 확정(접전 보류 후 CTR 70% 미만 또는 CPC 1.4배 초과)
     신생 소재(노출 < 50)는 절대 끄지 않는다. */
  function abModel() {
    var rows = (S.ads || []).map(abRow);
    var judged = rows.filter(function (r) { return r.imp >= 1; });
    var cand = judged.filter(function (r) { return r.imp >= ST_LO; });
    var pool = (cand.length ? cand : judged).slice().sort(function (x, y) { return (y.ctr - x.ctr) || (x.cpc - y.cpc); });
    var dom = pool[0] || null;
    var totImp = 0, totClk = 0;
    judged.forEach(function (r) { totImp += r.imp; totClk += r.clk; });
    var avgCtr = totImp > 0 ? (totClk / totImp * 100) : (+((S.groupStats || {}).ctr) || 0);
    var domCtr = dom ? dom.ctr : 0;
    var rivals = dom ? rows.filter(function (r) { return r.id !== dom.id; }) : [];
    var m = rivals.length;
    var alphaAdj = ST_ALPHA / Math.max(1, m);
    rows.forEach(function (r) {
      r.ci = stWilson(r.clk, r.imp);
      r.protect = r.imp < ST_PROTECT;
      r.zero = !!(r.imp >= ST_ZERO && r.clk === 0);
      r.pLose = 0; r.pv = 1; r.el = 0; r.sig = false;
      r.offReady = false; r.why = ''; r.isDom = !!(dom && r.id === dom.id);
      r.holm = '';
      if (dom && !r.isDom && r.imp > 0) {
        var c = stCompare(dom, r);
        r.pLose = c.p;
        r.el = c.el;
        r.pv = stZP(dom.clk, dom.imp, r.clk, r.imp);
        r.sig = (r.pv < alphaAdj);
      }
      r.lostClk = (dom && r.imp > 0) ? Math.max(0, Math.round(domCtr / 100 * r.imp) - r.clk) : 0;
    });
    if (dom) {
      dom.why = '우성 · 기준 (패배확률 0%)';
      rivals.forEach(function (r) {
        if (r.lock) { r.why = '이미 OFF'; }
        else if (r.zero) {
          if (dom.clk >= 3) { r.offReady = true; r.why = '무반응 교체 · 노출 ' + num(r.imp) + '회 클릭 0'; }
          else r.why = '무반응 후보 · 우성 클릭 3건 미만이라 대기';
        }
        else if (r.protect) { r.why = '신생 보호 · 노출 ' + num(r.imp) + '회 (<' + ST_PROTECT + ')'; }
        else if (r.imp >= ST_LO && dom.imp >= ST_LO && r.sig && r.pLose >= ST_SIG && r.el >= ST_EL_MIN) {
          r.offReady = true;
          r.why = '조기 확정 · 패배 ' + (Math.round(r.pLose * 1000) / 10) + '% · p ' + fmtP(r.pv) + ' < α ' + fmtA(alphaAdj) + ' · 기대손실 ' + (Math.round(r.el * 10000) / 100) + '%p';
        }
        else if (r.imp >= ST_HOLD) {
          if (r.ctr < domCtr * 0.7 || (dom.cpc > 0 && r.cpc > dom.cpc * 1.4)) {
            r.offReady = true;
            r.why = '500회 확정 · CTR ' + pct(r.ctr) + ' (우성 ' + pct(domCtr) + ')';
          } else r.why = '접전 · 500회 판정 종료 (비슷함)';
        }
        else r.why = '접전 · 보류 (노출 ' + num(r.imp) + '/' + ST_HOLD + ') · p ' + fmtP(r.pv);
      });
    }
    rows.forEach(function (r) {
      r.status = r.offReady ? 'fixed' : (r.imp >= ST_LO ? 'collect' : 'low');
      r.rec = !!(dom && !r.isDom && r.imp >= 1 && (r.offReady || r.sig));
    });
    var recs = rows.filter(function (r) { return r.rec; }).sort(function (x, y) { return (x.ctr - y.ctr) || (y.cpc - x.cpc); });
    var losers = rows.filter(function (r) { return r.offReady; }).sort(function (x, y) { return (x.ctr - y.ctr) || (y.pLose - x.pLose); });
    return { rows: rows, dom: dom, recs: recs, losers: losers, avgCtr: avgCtr, domCtr: domCtr, judged: judged, alphaAdj: alphaAdj, comparisons: m };
  }
  function stCell(label, val, cls) {
    return '<div><span>' + label + '</span><b' + (cls ? ' class="' + cls + '"' : '') + '>' + val + '</b></div>';
  }
  function stCells(r, ctrCls) {
    return stCell('노출', num(r.imp)) + stCell('클릭', num(r.clk)) +
      stCell('CTR', pct(r.ctr), ctrCls || '') + stCell('CPC', r.cpc > 0 ? won(r.cpc) : '—') +
      stCell('비용', won(r.cost)) + stCell('표본', r.status === 'fixed' ? '확정' : (r.status === 'collect' ? '수집 중' : '부족'), r.status === 'fixed' ? 'is-green' : 'is-amber');
  }
  function loadCampaigns() {
    return apiGet('/ncc/campaigns').then(function (c) { S.campaigns = c || []; renderCampaigns(); return S.campaigns; })
      .catch(function (e) { S.campaigns = []; throw e; });
  }
  function geneChips(list) {
    return (list || []).map(function (g) { return '<span class="ad-tag">' + esc(g) + '</span>'; }).join('') || '<span class="ad-dim">추출된 핵심 단어 없음</span>';
  }
  /* ---------- 예측 CTR 시뮬레이션 (실측 기반 · 하드코딩 없음) ---------- */
  function simHtml(m) {
    if (!m || !m.rows || !m.rows.length) return '';
    var rows = m.rows, totImp = 0, totClk = 0;
    rows.forEach(function (r) { totImp += r.imp; totClk += r.clk; });
    var avg = totImp > 0 ? (totClk / totImp * 100) : 0;
    var dom = m.dom;
    var surv = rows.filter(function (r) { return !r.lock && !r.offReady; });
    var newN = Math.max(0, 3 - surv.length);
    /* 신생·표본 부족 소재는 0%가 아니라 우성×λ 로 본다(교체·생성이 닿을 기대치) */
    function expCtr(r, lam) {
      if (dom && (r.imp < ST_PROTECT || r.clk === 0 && r.imp < ST_LO)) return lam * dom.ctr;
      return r.ctr;
    }
    function gen2(lam) {
      var sum = 0, n = 0;
      surv.forEach(function (r) { sum += expCtr(r, lam); n++; });
      if (dom && newN > 0) { sum += lam * dom.ctr * newN; n += newN; }
      return n ? (sum / n) : 0;
    }
    var wait = '노출 대기 중 · 1세대 수집 후 산출';
    var noClick = '클릭이 쌓인 뒤 산출';
    var g1 = totImp > 0
      ? ('<b>' + pct(avg) + '</b> <span class="ad-dim">(실측 평균 · 표본 ' + num(totImp) + '회 · 클릭 ' + num(totClk) + ')</span>')
      : ('<span class="ad-dim">' + wait + '</span>');
    var g2, g3;
    if (totClk > 0 && surv.length && dom) {
      g2 = '<b>' + pct(gen2(0.65)) + ' ~ ' + pct(gen2(0.85)) + '</b> <span class="ad-dim">(남는 소재 ' + surv.length + '개' +
        (newN > 0 ? ' + 신생 ' + newN + '개' : '') + ' · 신생·표본 부족은 우성×0.65~0.85)</span>';
    } else {
      g2 = '<span class="ad-dim">' + (totImp > 0 ? noClick : wait) + '</span>';
    }
    if (dom && totClk > 0 && dom.ctr > 0) {
      var mult = (avg > 0 && dom.ctr > 0) ? (dom.ctr / avg) : 0;
      g3 = '<b>' + pct(dom.ci.lo * 100) + ' ~ ' + pct(dom.ci.hi * 100) + '</b> <span class="ad-dim">(우성 ' + pct(dom.ctr) + ' · Wilson 95% CI' +
        (mult ? ' · 동일 노출 기준 클릭 ×' + (Math.round(mult * 100) / 100) : '') + ')</span>';
    } else {
      g3 = '<span class="ad-dim">' + (totImp > 0 ? noClick : wait) + '</span>';
    }
    var h = '<div class="ad-dna-card" style="margin-top:10px;">';
    h += '<div class="ad-dna-hd"><span class="ad-badge is-violet">📈 예측 CTR 시뮬레이션</span><span class="ad-dim">이 그룹 실측값 기준 · 가짜 숫자 없음</span></div>';
    h += '<table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:6px;">';
    h += '<tr style="color:#9c7a85;font-size:11px;"><th style="text-align:left;padding:3px 6px;font-weight:600;">세대</th><th style="text-align:left;padding:3px 6px;font-weight:600;">예상 평균 CTR</th></tr>';
    h += '<tr><td style="padding:6px;border-top:1px solid #f1e7ea;white-space:nowrap;"><b>1세대</b> 현재</td><td style="padding:6px;border-top:1px solid #f1e7ea;">' + g1 + '</td></tr>';
    h += '<tr><td style="padding:6px;border-top:1px solid #f1e7ea;white-space:nowrap;"><b>2세대</b> 열성 OFF + 교차·돌연</td><td style="padding:6px;border-top:1px solid #f1e7ea;">' + g2 + '</td></tr>';
    h += '<tr><td style="padding:6px;border-top:1px solid #f1e7ea;white-space:nowrap;"><b>3세대</b> 수렴 구간</td><td style="padding:6px;border-top:1px solid #f1e7ea;">' + g3 + '</td></tr>';
    h += '</table>';
    if (dom && m.losers && m.losers.length) {
      h += '<div class="ad-dim" style="font-size:11.5px;margin-top:5px;">지금 세대에서 OFF 예정 ' + m.losers.length + '개 — 2세대 계산에서 제외했습니다.</div>';
    }
    h += '<div class="ad-note is-ok" style="margin:8px 0 0;font-size:11.5px;">산출 근거: 현재 실측 평균 <b>' + (totImp > 0 ? pct(avg) : '—') + '</b> · ' +
      (totClk > 0 && dom ? '우성 <b>' + pct(dom.ctr) + '</b> 기준 추정입니다.' : '아직 클릭이 없어 우성 판정 전입니다.') +
      ' 표본이 적으면 변동폭이 큽니다. 비즈머니·노출이 부족하면 실제 도달 표본이 작아 예측 오차가 커집니다.</div>';
    h += '</div>';
    return h;
  }
  function dnaHtml(m) {
    if (!m || !m.rows || !m.rows.length) {
      return '<div class="ad-note is-warn">아직 소재가 없습니다. <b>[원클릭 진화 실행]</b> 또는 <b>[AI로 B안 문구 만들기]</b>를 누르면 이 광고그룹의 소재와 30일 통계를 자동으로 읽어 옵니다.</div>';
    }
    if (!m.dom) {
      return '<div class="ad-note is-ok">소재 <b>' + m.rows.length + '개</b>가 등록돼 있습니다 (현재 노출 0회 · 표본 수집 대기 중). 노출이 쌓이면 우성·열성이 자동 판정되며, 지금도 <b>[원클릭 진화 실행]</b>으로 다음 세대 변이 생성·등록이 바로 동작합니다.</div>' + simHtml(m) + casesBox();
    }
    var dom = m.dom, avg = m.avgCtr;
    var vsAvg = avg > 0 ? (dom.ctr / avg - 1) * 100 : 0;
    var fixedN = m.rows.filter(function (r) { return r.status === 'fixed'; }).length;
    var collectN = m.rows.filter(function (r) { return r.status === 'collect'; }).length;
    var lowN = m.rows.filter(function (r) { return r.status === 'low'; }).length;
    var g = null;
    var gid = $('adGroup') ? $('adGroup').value : '';
    (S.groups || []).forEach(function (x) { if (x.nccAdgroupId === gid) g = x; });
    var h = '';
    h += '<div class="ad-dna-top"><b>유전자 상세 분석</b><span>그룹 평균 CTR ' + pct(avg) + ' · 판정 확정 ' + fixedN + '개 · 수집 중 ' + collectN + '개' + (lowN ? ' · 표본 부족 ' + lowN + '개' : '') + (g ? ' · 그룹 ' + (g.userLock ? 'OFF' : 'ON') : '') + ' · 다중비교 α ' + fmtA(m.alphaAdj) + '</span></div>';
    h += '<div class="ad-dna-grid">';
    /* 우성 */
    h += '<div class="ad-dna-card is-dom">';
    h += '<div class="ad-dna-hd"><span class="ad-badge is-green">👑 우성 유전자</span><span class="ad-badge is-' + (dom.status === 'fixed' ? 'green' : 'amber') + '">' + (dom.status === 'fixed' ? '유전자 판정 확정' : '표본 수집 중 · 판정 보류') + '</span></div>';
    h += '<div class="ad-dna-head">' + adThumbHtml(dom.imgs, 44) + esc(dom.head || ('새 소재 (검수 중) · ' + String(dom.id).slice(-6))) + '</div>';
    if (dom.desc) h += '<div class="ad-dna-desc">' + esc(dom.desc) + '</div>';
    h += '<div class="ad-dna-stats">' + stCells(dom, 'is-green') + '</div>';
    h += '<div class="ad-dim" style="font-size:11.5px;margin-top:5px;">CTR 95% 신뢰구간(Wilson) <b>' + pct(dom.ci.lo * 100) + ' ~ ' + pct(dom.ci.hi * 100) + '</b></div>';
    h += '<div class="ad-dna-more">평균 CTR 대비 <b class="' + (vsAvg >= 0 ? 'is-green' : 'is-red') + '">' + (vsAvg >= 0 ? '+' : '') + Math.round(vsAvg) + '%</b>' +
      (dom.status === 'fixed' ? ' · 이 소재의 표현·구성을 다음 세대에 계승합니다' : ' · 노출이 쌓이면 판정이 확정됩니다') + (dom.lock ? ' · 현재 OFF' : '') + '</div>';
    h += '<div class="ad-dna-genes"><span class="ad-dim">계승할 핵심 유전자</span><br>' + geneChips(dom.genes) + '</div>';
    h += '</div>';
    /* 열성 */
    h += '<div class="ad-dna-card is-rec">';
    h += '<div class="ad-dna-hd"><span class="ad-badge is-red">열성 유전자</span><span class="ad-dim">노출 50회 미만 보호 · 100회↑에서 p&lt;α · 패배확률 95%↑ · 기대손실 0.1%p↑ 이면 조기 OFF · 접전은 500회까지 보류</span></div>';
    if (!m.recs.length) {
      h += '<div class="ad-dna-empty">지금은 우성 대비 떨어지는 열성 소재가 없습니다. 노출이 쌓이면 자동으로 판정합니다.</div>';
    } else {
      if (m.recs.length > 5) h += '<div class="ad-dna-empty" style="margin-bottom:8px;">열성 ' + m.recs.length + '개 중 5개만 표시합니다. 나머지는 아래 표에서 확인하세요.</div>';
      m.recs.slice(0, 5).forEach(function (r) {
        var gap = r.ctr - dom.ctr;
        var mult = dom.ctr > 0 ? (r.ctr / dom.ctr) : 0;
        var cpcMult = (dom.cpc > 0 && r.cpc > 0) ? (r.cpc / dom.cpc) : 0;
        h += '<div class="ad-dna-rec">';
        h += '<div class="ad-dna-head">' + adThumbHtml(r.imgs, 40) + esc(r.head || ('새 소재 (검수 중) · ' + String(r.id).slice(-6))) + '</div>';
        if (r.desc) h += '<div class="ad-dna-desc">' + esc(r.desc) + '</div>';
        h += '<div class="ad-dna-stats">' + stCells(r, 'is-red') + '</div>';
        h += '<div class="ad-dna-gap">우성 대비 CTR ' + (Math.round(gap * 100) / 100) + '%p (×' + (Math.round(mult * 100) / 100) + ')' +
          (cpcMult ? ' · 클릭당 비용 ×' + (Math.round(cpcMult * 10) / 10) : '') +
          ' · 같은 노출이면 클릭 ' + num(r.lostClk) + '건 손실</div>';
        h += '<div class="ad-dna-stat2" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;font-size:11.5px;">' +
          '<span class="ad-badge is-red">패배확률 ' + (Math.round(r.pLose * 1000) / 10) + '%</span>' +
          '<span class="ad-badge is-gray">p ' + fmtP(r.pv) + ' / α ' + fmtA(m.alphaAdj) + '</span>' +
          '<span class="ad-badge is-gray">95% CI ' + pct(r.ci.lo * 100) + '~' + pct(r.ci.hi * 100) + '</span>' +
          '<span class="ad-badge is-gray">기대손실 ' + (Math.round(r.el * 10000) / 100) + '%p</span></div>';
        h += '<div class="ad-dim" style="font-size:11px;margin-top:4px;">' + esc(r.why) + '</div>';
        var weak = r.genes.filter(function (g) { return dom.genes.indexOf(g) < 0; });
        var weakTxt = weak.length ? '우성에 없는 표현: ' + weak.join(', ') : (r.genes.length ? '우성과 같은 단어만 사용 · 다른 후킹 각도 없음' : '추출된 핵심 단어 없음');
        h += '<div class="ad-bvar-hd" style="margin-top:7px;">' + '<span class="ad-dim">' + esc(weakTxt) + '</span>' +
          '<button type="button" class="btn-ghost ad-mini ad-rec-off" data-id="' + esc(r.id) + '" data-head="' + esc(r.head || r.id) + '"' +
          (r.offReady ? ' data-ad-needkey' : ' disabled title="' + esc(r.why || '통계적으로 확정되지 않아 잠깁니다') + '"') + '>' +
          (r.offReady ? '이 소재 OFF' : '판정 보류') + '</button></div>';
        h += '</div>';
      });
    }
    h += '</div></div>';
    if (m.recs.length) {
      var lost = 0, cost = 0;
      m.recs.forEach(function (r) { lost += r.lostClk; cost += r.cost; });
      h += '<div class="ad-note is-warn" style="margin:10px 0 0;">열성 ' + m.recs.length + '개가 30일 동안 우성 CTR(' + pct(dom.ctr) + ') 기준보다 <b>클릭 ' + num(lost) + '건</b> 적게 받았습니다. 이 소재들에 쓴 비용은 ' + won(cost) + '입니다. [원클릭 진화 실행]을 누르면 통계적으로 확정된 열성만 자동으로 꺼집니다.</div>';
    }
    return h + simHtml(m) + casesBox();
  }
  /* ---------- 8-2) 파워링크 이미지 확장소재 (사진 등록·표시 · 2026-12-04) ----------
     GET /ncc/ad-extensions?ownerId={nccAdgroupId} 로 그룹의 확장소재를 읽고,
     POWER_LINK_IMAGE · IMAGE_SUB_LINKS 의 imagePath 를 사진 주소로 바꿔 보여 준다.
     등록은 POST /ncc/ad-extensions/create (640×640 JPEG Base64). */
  var IMG_EXT_KEYS = ['imageUrl', 'imagePath', 'thumbnailUrl', 'thumbUrl', 'imgUrl', 'image', 'src'];
  var extPending = {};
  var imgPick = null;

  /* imagePath 는 '/MjAx.../file.png' 같은 상대 경로나 전체 주소 둘 다 온다 */
  function extImgUrl(p) {
    if (typeof p !== 'string') return '';
    p = p.trim();
    if (!p) return '';
    if (/^https?:\/\//i.test(p)) return p;
    if (p.slice(0, 2) === '//') return 'https:' + p;
    if (p.indexOf('searchad-phinf') >= 0) return 'https://' + p.replace(/^\/+/, '');
    if (p.charAt(0) === '/') return 'https://searchad-phinf.pstatic.net' + p;
    return '';
  }
  /* adExtension 은 JSON 문자열로 오기도 하고 객체·배열로 오기도 한다 */
  function extImages(ext) {
    var out = [], seen = {};
    function add(u) { u = extImgUrl(u); if (!u || seen[u]) return; seen[u] = 1; out.push(u); }
    function walk(v, depth) {
      if (!v || depth > 3) return;
      if (typeof v === 'string') {
        var s = v.trim();
        if (s.charAt(0) === '{' || s.charAt(0) === '[') { try { walk(JSON.parse(s), depth + 1); } catch (e) {} }
        return;
      }
      if (Object.prototype.toString.call(v) === '[object Array]') { v.forEach(function (x) { walk(x, depth + 1); }); return; }
      if (typeof v === 'object') {
        for (var k in v) {
          if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
          if (IMG_EXT_KEYS.indexOf(k) < 0) continue;
          var val = v[k];
          if (typeof val === 'string') add(val); else walk(val, depth + 1);
        }
      }
    }
    if (ext && ext.adExtension) walk(ext.adExtension, 0);
    if (ext) { add(ext.imageUrl); add(ext.imagePath); }
    return out;
  }
  function extTypeLabel(tp) {
    tp = String(tp || '').toUpperCase();
    if (tp === 'POWER_LINK_IMAGE') return '파워링크 이미지';
    if (tp === 'IMAGE_SUB_LINKS') return '이미지 서브링크';
    return tp || '확장소재';
  }
  function extBadge(ext) {
    if (ext && ext.userLock) return ['OFF', 'gray'];
    var ins = String((ext && ext.inspectStatus) || '').toUpperCase();
    var st = String((ext && ext.status) || '').toUpperCase();
    if (ins === 'DENIED' || st === 'DISAPPROVED') return ['반려', 'red'];
    if (st === 'PAUSED' || st === 'DELETED') return ['OFF', 'gray'];
    if (ins === 'UNDER_REVIEW' || ins === 'PENDING' || st === 'UNDER_REVIEW') return ['검수 중', 'amber'];
    if (ins === 'APPROVED' || ins === 'ELIGIBLE' || st === 'ELIGIBLE' || st === 'LIMITED_ELIGIBLE') return ['노출 가능', 'green'];
    return [ins || st || '대기', 'gray'];
  }
  function extDate(ext) {
    var t = String((ext && ext.regTm) || '');
    return t.length >= 10 ? t.slice(5, 10).replace('-', '.') : '';
  }
  function findGroup(gid) {
    var hit = null;
    (S.groups || []).forEach(function (g) { if (g.nccAdgroupId === gid) hit = g; });
    return hit;
  }
  /* 캠페인 유형으로 파워링크 그룹인지 판단 (모르면 그룹 유형, 그것도 모르면 허용) */
  function groupIsWeb(gid) {
    var camp = currentCampaign();
    if (camp && camp.campaignTp) return camp.campaignTp === 'WEB_SITE';
    var g = findGroup(gid);
    var t = g ? String(g.adgroupType || g.adgroupTp || '') : '';
    return t ? t === 'WEB_SITE' : true;
  }
  function loadExts(gid, force) {
    if (!gid) { S.exts = []; S.extsFor = ''; S.extsErr = ''; return Promise.resolve([]); }
    if (!ready()) { S.extsErr = 'needkey'; return Promise.resolve([]); }
    if (!force && S.extsFor === gid) return Promise.resolve(S.exts || []);
    if (!force && extPending[gid]) return extPending[gid];
    var q = 'ownerId=' + encodeURIComponent(gid);
    var base = force ? call('/ncc/ad-extensions', 'GET', q, null, true) : apiGet('/ncc/ad-extensions', q);
    var job = base.then(function (list) {
      S.exts = (list || []).filter(function (x) { return x && !x.delFlag; });
      S.extsFor = gid; S.extsErr = '';
      return S.exts;
    }).catch(function (e) {
      S.exts = []; S.extsFor = gid;
      S.extsErr = (e && e.message === 'NEED_KEY') ? 'needkey' : String((e && e.message) || '읽지 못했습니다');
      return [];
    });
    if (!force) {
      extPending[gid] = job;
      job.then(function () { if (extPending[gid] === job) delete extPending[gid]; });
    }
    return job;
  }
  function imgMsg(txt, kind) { state('adImgState', txt, kind); }
  function paintImgExt() {
    var box = $('adImgExtList');
    if (!box) return;
    var gid = $('adGroup') ? $('adGroup').value : S.adgroupId;
    var web = gid ? groupIsWeb(gid) : false;
    if ($('adImgUp')) $('adImgUp').style.display = (gid && web && ready()) ? 'block' : 'none';
    if (!gid) { box.innerHTML = '<div class="ad-dna-empty">광고그룹을 선택하면 등록된 사진이 표시됩니다.</div>'; return; }
    if (!web) { box.innerHTML = '<div class="ad-dna-empty">플레이스·쇼핑 캠페인 그룹은 파워링크 이미지 확장소재를 쓸 수 없습니다. 파워링크 캠페인을 선택해 주세요.</div>'; return; }
    if (!ready()) { box.innerHTML = '<div class="ad-dna-empty">API 연동이 필요합니다 — 사진을 읽거나 등록하려면 고객 ID · Access License · Secret Key가 필요합니다.</div>'; return; }
    if (S.extsFor !== gid) {
      box.innerHTML = '<div class="ad-dna-empty">등록된 사진을 읽는 중…</div>';
      loadExts(gid).then(function () {
        var now = $('adGroup') ? $('adGroup').value : S.adgroupId;
        if (now === gid) paintImgExt();
      });
      return;
    }
    if (S.extsErr) {
      box.innerHTML = '<div class="ad-dna-empty">' + (S.extsErr === 'needkey' ? 'API 키를 확인해 주세요.' : '사진 확장소재를 읽지 못했습니다 · ' + esc(S.extsErr)) +
        '</div><button type="button" class="btn-ghost ad-mini" id="adImgRetry" style="margin-top:8px;">다시 확인</button>';
      var rb = $('adImgRetry');
      if (rb) rb.addEventListener('click', function () { S.extsFor = ''; S.extsErr = ''; paintImgExt(); });
      return;
    }
    var cards = [];
    (S.exts || []).forEach(function (ext) {
      var imgs = extImages(ext);
      if (!imgs.length) return;
      var b = extBadge(ext), dt = extDate(ext);
      imgs.slice(0, 1).forEach(function (u) {
        cards.push('<div class="ad-imgx-card"><a class="ad-imgx-th" href="' + esc(u) + '" target="_blank" rel="noopener" title="사진 크게 보기"><img src="' + esc(u) + '" alt="이미지 확장소재" loading="lazy"></a>' +
          '<div class="ad-imgx-meta"><span class="ad-badge is-' + b[1] + '">' + esc(b[0]) + '</span></div>' +
          '<div class="ad-imgx-sub">' + esc(extTypeLabel(ext.type)) + (dt ? ' · ' + esc(dt) : '') + '</div></div>');
      });
    });
    if (!cards.length) {
      box.innerHTML = '<div class="ad-dna-empty">아직 등록된 사진이 없습니다. 아래에서 사진을 올리면 640×640으로 자동 맞춰 등록합니다.</div>';
      return;
    }
    box.innerHTML = '<div class="ad-imgx-grid">' + cards.join('') + '</div><div class="ad-dim" style="margin-top:6px;">등록 사진 ' + cards.length + '장</div>';
  }
  function imgSize(n) { return n < 1024 ? n + 'B' : (n < 1048576 ? Math.round(n / 1024) + 'KB' : (Math.round(n / 1048576 * 10) / 10) + 'MB'); }
  function imgReset() {
    imgPick = null;
    if ($('adImgPrev')) $('adImgPrev').style.display = 'none';
    if ($('adImgPrevImg')) $('adImgPrevImg').removeAttribute('src');
    if ($('adImgInfo')) $('adImgInfo').textContent = '';
    if ($('adImgFile')) { try { $('adImgFile').value = ''; } catch (e) {} }
    if ($('adImgSend')) { $('adImgSend').disabled = true; $('adImgSend').textContent = '사진 확장소재 등록'; }
    if ($('adImgClear')) $('adImgClear').disabled = true;
    imgMsg('');
  }
  /* 어떤 비율이든 가운데 정사각 크롭 → 정확히 640×640 JPEG */
  function crop640(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        try {
          var s = Math.min(im.width, im.height);
          var sx = Math.max(0, Math.round((im.width - s) / 2)), sy = Math.max(0, Math.round((im.height - s) / 2));
          var cv = document.createElement('canvas');
          cv.width = 640; cv.height = 640;
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 640, 640);
          ctx.drawImage(im, sx, sy, s, s, 0, 0, 640, 640);
          var q = 0.92, data = cv.toDataURL('image/jpeg', q);
          while (data.length > 700000 && q > 0.55) { q -= 0.1; data = cv.toDataURL('image/jpeg', q); }
          URL.revokeObjectURL(url);
          resolve({ data: data, q: Math.round(q * 100), w: im.width, h: im.height, bytes: Math.round((data.length - data.indexOf(',') - 1) * 0.75) });
        } catch (e) { URL.revokeObjectURL(url); reject(new Error('사진을 변환하지 못했습니다')); }
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('사진을 읽지 못했습니다 (JPG·PNG만 지원)')); };
      im.src = url;
    });
  }
  function pickImg(file) {
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png)$/i.test(String(file.type || ''))) { imgMsg('JPG·PNG 사진만 올릴 수 있습니다', 'bad'); return; }
    imgMsg('640×640으로 맞추는 중…');
    crop640(file).then(function (r) {
      imgPick = r.data;
      if ($('adImgPrevImg')) $('adImgPrevImg').src = r.data;
      if ($('adImgPrev')) $('adImgPrev').style.display = 'flex';
      if ($('adImgInfo')) $('adImgInfo').innerHTML = '원본 ' + r.w + '×' + r.h + ' → <b>640×640</b> JPEG<br>용량 ' + imgSize(r.bytes) + ' · 화질 ' + r.q + '%<br>가운데 정사각으로 잘랐습니다.';
      if ($('adImgSend')) $('adImgSend').disabled = false;
      if ($('adImgClear')) $('adImgClear').disabled = false;
      imgMsg('변환 완료 · 등록을 눌러 주세요', 'ok');
    }).catch(function (e) { imgMsg(e.message, 'bad'); });
  }
  function sendImg() {
    if (!ready()) { imgMsg('API 연동이 필요합니다', 'bad'); return; }
    var gid = $('adGroup') ? $('adGroup').value : S.adgroupId;
    if (!gid) { imgMsg('광고그룹을 먼저 선택하세요', 'bad'); return; }
    if (!imgPick) { imgMsg('사진을 먼저 선택하세요', 'bad'); return; }
    var g = findGroup(gid) || {};
    var pc = String(g.pcChannelId || ''), mb = String(g.mobileChannelId || pc);
    if (!pc) { imgMsg('이 광고그룹의 비즈채널 ID를 확인하지 못했습니다 — 광고그룹을 다시 선택해 주세요', 'bad'); return; }
    /* 네이버 규격: data:MIME;filename:파일명.jpg;base64,... 헤더가 있어야 등록된다 */
    var b64 = String(imgPick || '');
    var cut = b64.indexOf('base64,');
    var payload = 'data:image/jpeg;filename:powerlink_640.jpg;base64,' + (cut >= 0 ? b64.slice(cut + 7) : b64);
    var body = {
      adExtension: { imagePath: payload },
      ownerId: gid,
      type: 'POWER_LINK_IMAGE',
      pcChannelId: pc,
      mobileChannelId: mb || pc,
      usePeriod: false,
      userLock: false
    };
    var cust = String(keys.customer || link.customer || '');
    if (/^[0-9]+$/.test(cust)) body.customerId = +cust;
    var btn = $('adImgSend');
    if (btn) { btn.disabled = true; btn.textContent = '등록 중…'; }
    imgMsg('등록 중…');
    apiSend('/ncc/ad-extensions/create', 'POST', '', body).then(function () {
      cache = {};
      imgReset();
      imgMsg('등록 완료 · 검수 중', 'ok');
      toast('사진 확장소재를 등록했습니다 · 검수 후 노출');
      return loadExts(gid, true).then(function () { paintImgExt(); });
    }).catch(function (e) {
      var m = String((e && e.message) || '');
      imgMsg('등록 실패 · ' + (m === 'NEED_KEY' ? 'API 연동이 필요합니다' : m), 'bad');
    }).then(function () {
      if (btn) { btn.disabled = !imgPick; btn.textContent = '사진 확장소재 등록'; }
    });
  }

  function renderAb() {
    var t = $('adAbBody'), box = $('adDnaPanel');
    var m = abModel();
    if (box) box.innerHTML = dnaHtml(m);
    if (box) paintCases();
    paintImgExt();
    if (!t) return;
    if (!S.ads || !S.ads.length) {
      t.innerHTML = '<tr><td colspan="6" class="ad-empty">이 광고그룹에 소재가 없습니다.</td></tr>';
      return;
    }
    var sorted = m.rows.slice().sort(function (x, y) { return (y.ctr - x.ctr) || (x.cpc - y.cpc) || ((x.lock ? 1 : 0) - (y.lock ? 1 : 0)); });
    t.innerHTML = sorted.map(function (r) {
      var judge;
      if (r.isDom) judge = r.status === 'fixed' ? ['우성 · 확정', 'green'] : ['우성 · 수집 중', 'amber'];
      else if (r.offReady) judge = ['열성 · 확정', 'red'];
      else if (r.rec) judge = ['열성 · 보류', 'amber'];
      else if (r.protect) judge = ['표본 부족', 'gray'];
      else judge = ['비슷함', 'gray'];
      var stB = adStateBadge(r);
      var nm = r.head || ('새 소재 (검수 중) · ' + String(r.id).slice(-6));
      var thumb = adThumbHtml(r.imgs, 42);
      var stat = '';
      if (r.isDom) {
        stat = '기준 · CI ' + pct(r.ci.lo * 100) + '~' + pct(r.ci.hi * 100);
      } else if (r.imp > 0 && r.imp >= ST_PROTECT) {
        stat = '패배 ' + (Math.round(r.pLose * 1000) / 10) + '% · p ' + fmtP(r.pv) + ' · CI ' + pct(r.ci.lo * 100) + '~' + pct(r.ci.hi * 100);
      } else if (r.imp > 0) {
        stat = '신생 보호 · 노출 ' + num(r.imp) + '회';
      }
      return '<tr><td><div style="display:flex;align-items:flex-start;gap:2px;">' + thumb + '<div style="min-width:0;"><b>' + esc(nm) + '</b> <span class="ad-badge is-' + stB[1] + '">' + esc(stB[0]) + '</span><div class="ad-dim">' + esc(r.desc) + (r.statusReason ? ' · ' + esc(r.statusReason) : '') + '</div></div></div></td>' +
        '<td class="ad-center"><span class="ad-badge is-' + judge[1] + '">' + judge[0] + '</span><div class="ad-dim">표본 ' + num(r.imp) + '회</div>' +
        (stat ? '<div class="ad-dim" style="font-size:10.5px;line-height:1.35;">' + stat + '</div>' : '') + '</td>' +
        '<td class="ad-num">' + num(r.imp) + '</td><td class="ad-num">' + num(r.clk) + '</td>' +
        '<td class="ad-num">' + pct(r.ctr) + '</td><td class="ad-num">' + won(r.cpc) + '</td></tr>';
    }).join('');
    if (box) {
      box.querySelectorAll('.ad-rec-off').forEach(function (btn) {
        btn.addEventListener('click', function () { offOne(btn.getAttribute('data-id'), btn.getAttribute('data-head')); });
      });
    }
  }

  /* ---------- 9-0) 자동 진화 상태 배지 (창고 Apps Script · 6시간마다) ---------- */
  var autoState = { on: '0', lastRunAt: '', lastLog: '', busy: false, checked: false };
  function autoBadge(kind, txt, title) {
    var el = $('adAutoBadge');
    if (!el) return;
    el.className = 'ad-badge is-' + kind;
    el.textContent = txt;
    el.setAttribute('title', title || '');
  }
  function autoWhen(s) {
    s = String(s || '');
    return s.length >= 16 ? s.slice(5, 16).replace('T', ' ') : '';
  }
  function autoPaint() {
    if (autoState.busy) { autoBadge('amber', '진화 실행 중…', autoState.lastLog || ''); return; }
    if (String(autoState.on) === '1') {
      var w = autoWhen(autoState.lastRunAt);
      autoBadge('green', '🟢 자동 진화 중' + (w ? ' · 최근 ' + w : ''), autoState.lastLog || '6시간마다 자동으로 진화합니다 (00·06·12·18시)');
    } else {
      autoBadge('gray', '자동 진화 대기', autoState.lastLog || '원클릭 진화 실행을 누르면 6시간마다 자동 진화가 켜집니다');
    }
  }
  /* 창고에 본인 PIN 으로 묻는다 — 키는 서버 안에서만 쓰인다 */
  function autoCall(mode, extra) {
    var me = ident();
    if (!me.name || me.name === 'guest') return Promise.resolve({ ok: false, error: 'need_login' });
    var pin = pinOf();
    if (!pin) return Promise.resolve({ ok: false, error: 'need_pin' });
    var q = { mode: mode, user: me.name, ig: me.ig, pin: pin };
    for (var k in (extra || {})) if (Object.prototype.hasOwnProperty.call(extra, k) && extra[k] != null) q[k] = extra[k];
    var u = GAS + '?' + qsOf(q) + '&_=' + Date.now();
    return fetch(u, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: 'net' }; });
  }
  /* ---------- 9-0-1) 클릭률 상승 사례 (창고 AB성공사례 · AI 프롬프트에 함께 주입) ---------- */
  var casesCache = { at: 0, list: [], who: '' };
  function loadCases(force) {
    var me = ident();
    if (!me.name || me.name === 'guest' || !pinOf()) return Promise.resolve(casesCache.list || []);
    if (!force && casesCache.at && casesCache.who === me.name && (Date.now() - casesCache.at) < 600000) return Promise.resolve(casesCache.list || []);
    return autoCall('ab_auto_cases', { n: 5 }).then(function (j) {
      if (j && j.ok && j.cases) casesCache = { at: Date.now(), list: j.cases, who: me.name };
      return casesCache.list || [];
    }).catch(function () { return casesCache.list || []; });
  }
  function casesInner(list) {
    var h = '<div class="ad-dna-card" style="margin-top:10px;">';
    h += '<div class="ad-dna-hd"><span class="ad-badge is-violet">🏆 수집된 클릭률 상승 사례</span><span class="ad-dim">창고 AB성공사례 · 통계 확정 건만 자동 수집</span></div>';
    if (!list || !list.length) {
      h += '<div class="ad-dna-empty">아직 수집된 사례가 없습니다. 노출 100회 이상에서 패배확률 95%↑ 또는 우성 CTR 1.3배↑ 격차가 확정되면 자동으로 1건씩 쌓입니다.</div>';
      return h + '</div>';
    }
    list.slice(0, 3).forEach(function (c) {
      h += '<div style="padding:7px 0;border-top:1px solid #f1e7ea;">';
      h += '<div style="font-size:12px;line-height:1.45;"><span class="ad-badge is-green">승리</span> ' + esc(c.win) + '</div>';
      h += '<div style="font-size:12px;line-height:1.45;color:#6b5560;"><span class="ad-badge is-red">패배</span> ' + esc(c.lose) + '</div>';
      h += '<div class="ad-dim" style="font-size:11.5px;margin-top:2px;">' + pct(c.loseCtr) + ' → <b style="color:#15803d;">' + pct(c.winCtr) + '</b> (+' +
        (Math.round((+c.rise || 0) * 100) / 100) + '%p' + (c.mult > 1 ? ' · ×' + c.mult : '') +
        (c.factor ? ' · ' + esc(c.factor) : '') + (c.at ? ' · ' + esc(c.at) : '') + '</div>';
      h += '</div>';
    });
    if (list.length > 3) h += '<div class="ad-dim" style="font-size:11px;margin-top:4px;">상승폭 상위 3건 표시 · 최근 수집 ' + list.length + '건</div>';
    return h + '</div>';
  }
  function casesBox() { return '<div id="adCasesBox">' + casesInner(casesCache.list) + '</div>'; }
  function paintCases() {
    var el = $('adCasesBox');
    if (el) el.innerHTML = casesInner(casesCache.list);
    if (casesCache.at || casesCache.tried) return;
    casesCache.tried = true;
    loadCases(false).then(function () { var e2 = $('adCasesBox'); if (e2) e2.innerHTML = casesInner(casesCache.list); });
  }
  function autoRefresh() {
    if (!ready()) { autoBadge('gray', '자동 진화 대기', 'API 연동 후 사용할 수 있습니다'); return Promise.resolve(); }
    var cid = $('adCamp') ? $('adCamp').value : S.campaignId;
    var gid = $('adGroup') ? $('adGroup').value : '';
    if (!cid) { autoBadge('gray', '자동 진화 대기', '캠페인을 선택해 주세요'); return Promise.resolve(); }
    return autoCall('ab_auto_status', { cid: cid, gid: gid }).then(function (j) {
      if (!j || !j.ok) {
        if (j && j.error === 'need_pin') autoBadge('gray', '자동 진화 대기', '로그인 4자리 암호가 기억되어 있지 않습니다');
        return;
      }
      autoState.on = String(j.on || '0');
      autoState.lastRunAt = String(j.lastRunAt || '');
      autoState.lastLog = String(j.lastLog || '');
      autoState.checked = true;
      autoPaint();
    });
  }
  /* on=1 은 창고가 실제 [AB진화] 캠페인인지 확인한 뒤 등록한다 */
  function autoSet(on, optimistic) {
    var cid = $('adCamp') ? $('adCamp').value : S.campaignId;
    var gid = $('adGroup') ? $('adGroup').value : '';
    var bidEl = $('adBidAmt');
    if (!cid) { autoBadge('gray', '자동 진화 대기', '캠페인을 선택해 주세요'); return Promise.resolve({ ok: false }); }
    var prev = autoState.on;
    if (optimistic) { autoState.on = on ? '1' : '0'; autoPaint(); }
    return autoCall('ab_auto_set', { cid: cid, gid: gid, on: on ? '1' : '0', bid: bidEl ? Math.floor(+bidEl.value || 0) : '' }).then(function (j) {
      if (j && j.ok) {
        autoState.on = on ? '1' : '0';
        autoState.lastRunAt = String(j.lastRunAt || autoState.lastRunAt || '');
        autoState.lastLog = String(j.lastLog || autoState.lastLog || '');
        autoPaint();
        return j;
      }
      autoState.on = prev; autoPaint();
      var e = j && j.error;
      if (e === 'not_ab') abMsg('자동 진화는 [AB진화] 캠페인에서만 켜집니다', 'bad');
      else if (e === 'no_key' || e === 'need_login') abMsg('자동 진화는 창고에 API 키를 보관한 본인 계정에서만 켜집니다 (마이페이지 → API 키 보관)', 'bad');
      else if (e === 'wrong_pin' || e === 'need_pin') abMsg('로그인 4자리 암호를 확인해 주세요', 'bad');
      return j || { ok: false };
    });
  }
  function autoFailNote() {
    var me = ident();
    if (!me.name || me.name === 'guest') return;
    if (link.checked && !link.linked && hasOwnKeys()) {
      abMsg('자동 진화를 켜려면 API 키를 창고에 보관해야 합니다 (마이페이지 → 창고에 키 보관)', 'bad');
    }
  }

  /* ---------- 9) 소재 A/B · 유전자 진화 (원클릭) ---------- */
  var evoBusy = false;
  var lastModel = null;
  function abMsg(txt, kind) {
    var step = String(txt || '').match(/^(\d+\/\d+)/);
    var short = kind === 'bad' ? '실패' : (kind === 'ok' ? '완료' : (step ? step[1] + ' 진행 중' : '진행 중'));
    state('adAbState', short, kind);
    var el = $('adAbMsg');
    if (el) { el.textContent = txt || ''; el.className = 'ad-abmsg' + (kind ? ' is-' + kind : ''); }
  }
  function evoBtnBusy(on) {
    ['adBtnEvo', 'adBtnEvoStop', 'adBtnAdB', 'adBtnAdOff', 'adBtnBid'].forEach(function (id) { var b = $(id); if (b) b.disabled = !!on; });
    var b = $('adBtnEvo');
    if (b) { b.textContent = on ? '진화 실행 중…' : '🚀 원클릭 진화 실행'; }
    autoState.busy = !!on;
    autoPaint();
  }
  function fillBid(g) {
    var el = $('adBidAmt');
    if (!el || !g) return;
    var cur = +g.bidAmt || 0;
    el.value = Math.max(70, cur || 70);
    el.min = 70;
  }
  /* 캠페인·광고그룹이 비어 있으면 첫 번째(켜진 것 우선)를 자동 선택한다 */
  function ensureGroup() {
    var sel = $('adCamp'), gsel = $('adGroup');
    if (!ready()) return Promise.resolve({ nccCampaignId: (sel && sel.value) || '', nccAdgroupId: (gsel && gsel.value) || '', bidAmt: 70, userLock: false, offline: true });
    if (gsel && gsel.value) {
      S.adgroupId = gsel.value;
      var cur = null;
      (S.groups || []).forEach(function (x) { if (x.nccAdgroupId === gsel.value) cur = x; });
      if (cur) return Promise.resolve(cur);
    }
    if (!S.campaigns || !S.campaigns.length) {
      return loadCampaigns().then(function () {
        if (!S.campaigns || !S.campaigns.length) throw new Error('캠페인을 읽지 못했습니다. 새로고침을 눌러 주세요');
        return ensureGroup();
      });
    }
    var cid = (sel && sel.value) || S.campaignId;
    if (!cid) {
      var pick = null;
      S.campaigns.forEach(function (c) { if (!pick && !c.userLock) pick = c; });
      pick = pick || S.campaigns[0];
      cid = pick.nccCampaignId;
      if (sel) sel.value = cid;
      S.campaignId = cid;
      syncTabsByCampaign();
    }
    return loadGroups(cid).then(function () {
      var g = null;
      (S.groups || []).forEach(function (x) { if (!g && !x.userLock) g = x; });
      g = g || (S.groups || [])[0];
      if (!g) throw new Error('이 캠페인에 광고그룹이 없습니다');
      if (gsel) gsel.value = g.nccAdgroupId;
      S.adgroupId = g.nccAdgroupId;
      fillBid(g);
      return g;
    });
  }
  /* 분석 실행을 누르지 않아도 이 그룹의 소재·30일 통계만 읽어 온다 */
  function ensureAds(gid, force) {
    if (!gid) return Promise.reject(new Error('광고그룹 없음'));
    if (!force && S.adsFor === gid && S.ads && S.ads.length && S.adStats && Object.keys(S.adStats).length) {
      return statsOne(gid, F_SMALL, 'last30days').then(function (r) { S.groupStats = (r && r.data && r.data[0]) || S.groupStats; return true; }).catch(function () { return true; });
    }
    if (!ready()) return Promise.reject(new Error('NEED_KEY'));
    S.adgroupId = gid;
    return apiGet('/ncc/ads', 'nccAdgroupId=' + encodeURIComponent(gid)).then(function (ads) {
      S.ads = (ads || []).filter(function (a) { return !a.delFlag; });
      S.adsFor = gid;
      var ids = S.ads.map(function (a) { return a.nccAdId; });
      if (!ids.length) { S.adStats = {}; return true; }
      return statsFor(ids, F_SMALL, 'last30days').then(function (rows) {
        S.adStats = {};
        (rows || []).forEach(function (r) { S.adStats[r.id] = r; });
        return true;
      });
    }).then(function () {
      return loadExts(gid).catch(function () { return []; });
    }).then(function () {
      return statsOne(gid, F_SMALL, 'last30days').then(function (r) { S.groupStats = (r && r.data && r.data[0]) || S.groupStats; }).catch(function () {});
    }).then(function () { return true; });
  }
  function putGroup(gid, patch) {
    var fields = Object.keys(patch).join(',');
    var body = { nccAdgroupId: gid };
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) body[k] = patch[k];
    return apiSend('/ncc/adgroups/' + encodeURIComponent(gid), 'PUT', 'fields=' + fields, body).then(function (r) { cache = {}; return r; });
  }
  function putAd(id, lock) {
    return apiSend('/ncc/ads/' + encodeURIComponent(id), 'PUT', 'fields=userLock', { nccAdId: id, userLock: !!lock }).then(function (r) { cache = {}; return r; });
  }
  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    return s.slice(0, n).replace(/[\s,·\/]+$/, '');
  }
  var RISK_WORDS = ['할인', '무료', '이벤트', '쿠폰', '증정', '선착순', '1위', '최저', '최고', '보장', '도보', '부작용'];
  /* 우성 소재 원문에 없는 혜택·거리·숫자를 AI가 지어냈는지 확인 (지어낸 광고 문구는 등록 금지) */
  function riskWords(text, base) {
    var out = [], t = String(text || ''), b = String(base || '');
    RISK_WORDS.forEach(function (w) { if (t.indexOf(w) >= 0 && b.indexOf(w) < 0) out.push(w); });
    (t.match(/\d+/g) || []).forEach(function (n) { if (b.indexOf(n) < 0 && out.indexOf(n) < 0) out.push(n); });
    return out;
  }
  var ANGLE_MAP = [['까치산', '지역'], ['화곡', '지역'], ['신정', '지역'], ['목동', '지역'], ['강서', '지역'], ['역앞', '지역'], ['근처', '지역'],
    ['가성비', '가성비'], ['할인', '가성비'], ['무료', '가성비'],
    ['1:1', '1:1 맞춤'], ['1인샵', '1인샵'], ['1인', '1인샵'], ['유지력', '유지력'],
    ['당일', '당일예약'], ['예약', '예약'], ['창업', '창업'], ['학원', '수강'], ['수강', '수강'], ['아카데미', '수강'], ['실무', '실무'],
    ['국비', '국비'], ['자격', '자격'], ['초보', '초보'], ['원데이', '원데이'], ['클래스', '클래스'], ['소수정예', '소수정예']];
  function angleOf(text) {
    var t = String(text || ''), out = [];
    ANGLE_MAP.forEach(function (g) {
      if (t.indexOf(g[0]) < 0) return;
      for (var i = 0; i < out.length; i++) if (out[i] === g[1]) return;
      if (out.length < 2) out.push(g[1]);
    });
    return out.join(' · ');
  }
  function parseVariants(txt) {
    var out = [];
    String(txt || '').replace(/```[a-zA-Z]*/g, '').split(/\n+/).forEach(function (raw) {
      var s = String(raw || '').trim();
      if (!s) return;
      s = s.replace(/^[\s\-*•·\d.)\]]+/, '').replace(/["“”']/g, '').trim();
      if (!s) return;
      var parts = s.split(/\s*[|｜]\s*/);
      if (parts.length < 2) {
        var mh = s.match(/제목\s*[:：]\s*([^\/|]+)/), md = s.match(/설명\s*[:：]\s*([^\/|]+)/);
        if (mh && md) parts = [mh[1], md[1]]; else return;
      }
      var kind = '';
      var k0 = String(parts[0] || '').trim();
      if (/^(교차|돌연|변이|CROSS|MUT)/i.test(k0) && parts.length >= 3) {
        kind = /^돌연|^MUT/i.test(k0) ? '돌연' : '교차';
        parts = parts.slice(1);
      }
      var head = clip(parts[0], 15), desc = clip(parts[1], 30), angle = String(parts[2] || '').replace(/[()]/g, '').trim();
      if (!head || !desc) return;
      out.push({ head: head, desc: desc, angle: angle, kind: kind });
    });
    return out.slice(0, 3);
  }
  function memberCtx() {
    var id = actor().toLowerCase(), reg = '', cat = '';
    try {
      var raw = localStorage.getItem('dia_login_member');
      if (raw && raw.charAt(0) === '{') {
        var obj = JSON.parse(raw);
        if (obj) {
          if (obj.r) reg = String(obj.r).trim();
          if (obj.c) cat = String(obj.c).trim();
          if (obj.i) id = String(obj.i).replace(/^@+/, '').toLowerCase();
        }
      }
    } catch (e) {}
    if ((!reg || !cat) && Array.isArray(window.DIA_MEMBERS) && id && id !== 'guest') {
      var ML = window.DIA_MEMBERS.concat(window.DIA_LEFT_MEMBERS || []);   /* 퇴장자도 홈페이지 로그인·도구는 유지 (2026-12-19) */
      for (var i = 0; i < ML.length; i++) {
        var x = ML[i];
        if (x && String(x.i || '').replace(/^@+/, '').toLowerCase() === id) {
          if (!reg && x.r) reg = String(x.r).trim();
          if (!cat && x.c) cat = String(x.c).trim();
          break;
        }
      }
    }
    return { region: reg, category: cat };
  }
  function aiPrompt(m, cases) {
    var dom = m && m.dom;
    var camp = currentCampaign();
    var grpId = $('adGroup') ? $('adGroup').value : S.adgroupId;
    var grp = (S.groups || []).filter(function (g) { return g.nccAdgroupId === grpId; })[0] || null;
    var mc = memberCtx();
    var kwSample = (S.keywords || []).slice(0, 10).map(function (k) { return k.keyword; }).filter(Boolean);
    var contextHint = [
      camp ? camp.name : '',
      grp ? grp.name : '',
      dom ? (dom.head + ' ' + dom.desc) : '',
      kwSample.join(' ')
    ].join(' ');
    var isAcademy = /(수강|학원|아카데미|창업|교육|원데이|클래스|자격증|수료|트레이닝)/.test(contextHint);
    var L = [];
    L.push('너는 네이버 검색광고 소재 카피라이터이자 유전 알고리즘 운영자다. 목표는 오직 클릭률(CTR)이다. 지금 1등 우성 소재의 CTR(' + pct(dom ? dom.ctr : 0) + ')보다 높은 CTR을 내는 다음 세대 변이 3개를 만든다.');
    var sit = [];
    if (mc.region) sit.push('지역: ' + mc.region);
    if (mc.category) sit.push('업종: ' + mc.category);
    if (camp && camp.name) sit.push('캠페인: ' + camp.name + (camp.campaignTp === 'PLACE' ? '(플레이스)' : camp.campaignTp === 'SHOPPING' ? '(쇼핑)' : '(파워링크)'));
    sit.push('목적: ' + (isAcademy ? '아카데미 수강·창업 모집' : '매장 시술 예약 유도'));
    if (kwSample.length) sit.push('주요 키워드: ' + kwSample.slice(0, 6).join(', '));
    L.push('[광고주 상황] ' + sit.join(' · '));
    if (dom) {
      L.push('[우성 유전자 · 계승] 제목 "' + (dom.head || '') + '" / 설명 "' + (dom.desc || '') + '" — 노출 ' + num(dom.imp) + ', 클릭 ' + num(dom.clk) + ', CTR ' + pct(dom.ctr) + ', CPC ' + num(dom.cpc) + '원');
      if (dom.genes.length) L.push('[계승할 핵심 단어] ' + dom.genes.join(', '));
    } else {
      var defTitle = ((mc.region ? mc.region + ' ' : '') + (mc.category || '뷰티') + (isAcademy ? ' 수강' : '')).trim();
      var defDesc = isAcademy ? '1:1 맞춤 · 실전 창업 교육' : '1:1 맞춤 · 당일 예약 가능';
      L.push('[기준 소재] 제목 "' + defTitle + '" / 설명 "' + defDesc + '"');
    }
    if (m && m.recs.length) {
      L.push('[열성 유전자 · 배제] ' + m.recs.slice(0, 3).map(function (r) {
        return '"' + (r.head || '') + '" (CTR ' + pct(r.ctr) + ', 우성 대비 ' + (Math.round((r.ctr - m.domCtr) * 100) / 100) + '%p)';
      }).join(' / ') + ' — 이 표현·구성은 쓰지 않는다.');
    }
    L.push('규칙: ' + (isPlaceCamp()
      ? '홍보문구 5~16자 내외(공백 포함, 최대 30자). 길어지면 잘리거나 등록이 거절된다. 짧고 선명한 한 문장으로 쓴다.'
      : '제목 15자 이내, 설명 30자 이내(공백 포함).'));
    L.push(isPlaceCamp()
      ? '플레이스 대행 실전 규칙: "최고"·"1위"·"완벽" 같은 추상적 자기자랑 대신, 손님의 결정 장벽을 바로 없애는 구체적 조건·팩트를 앞세운다. 좋은 예: "당일예약 가능", "1:1 맞춤 시술", "초보 가능", "역 도보 3분". 단, 좋은 예는 형식일 뿐이며 사실 여부는 아래 사실 규칙대로 우성 소재 원문·캠페인·광고그룹 이름에 있는 것만 쓴다. 없는 혜택·거리·할인을 지어내지 않는다.'
      : '파워링크 대행 실전 규칙: 제목·설명 모두 추상적 수식어(최고·완벽·최상)보다 클릭을 부르는 구체적 팩트(대상·방식·시간·결과·차별점)를 앞세운다. 숫자·기간·혜택은 아래 사실 규칙대로 원문에 있는 것만 쓴다.');
    if (cases && cases.length) {
      L.push('[실제로 클릭률이 올랐던 검증 사례] 이 계정에서 통계로 확정된 우성/열성 대결 기록이다. 이긴 문구가 무엇을 앞세웠는지(단어·각도·구조)만 참고한다. 문구를 그대로 베끼지 않는다. 숫자·혜택·가격은 이 사례에서 옮겨 쓰지 않는다(아래 사실 규칙 엄수).');
      var usedW = {};
      cases.forEach(function (c) {
        var wk = clip(c.win, 40);
        if (usedW[wk] || Object.keys(usedW).length >= 3) return;
        usedW[wk] = 1;
        L.push('· 우성 "' + clip(c.win, 60) + '" CTR ' + pct(c.winCtr) + ' vs 열성 "' + clip(c.lose, 60) + '" CTR ' + pct(c.loseCtr) +
          ' (상승폭 +' + (Math.round((+c.rise || 0) * 100) / 100) + '%p) · 핵심요인 ' + clip(c.factor || '', 50));
      });
    }
    L.push('변이 1·2는 교차(Crossover): 우성 소재의 핵심 단어·표현·문장 구조를 계승하되, 제목의 첫 단어와 설명의 어순을 서로 다르게 재조합해 새 조합을 만든다. 우성 제목을 그대로 복사하지 않는다. 두 변이는 각각 ①' + (isAcademy ? '대상(초보·직장인·경력자)' : '시술 결과·유지력') + ' ②' + (isAcademy ? '기간·방식(원문 커리큘럼·1:1)' : '편의·예약') + ' 강조점을 맡는다.');
    L.push('변이 3은 돌연변이(Mutation): 우성에 없는 설득 각도를 하나 골라 완전히 다른 프레임으로 쓴다 — 손실회피(지금 미루면 놓치는 것), 사회적 증거(많이 찾음·재방문·후기), 희소성(자리·시간), 권위(전문가·자격) 중 택1. 단, 손실회피·희소성 표현이라도 원문에 없는 혜택·기간·인원·숫자를 절대 만들지 않는다.');
    L.push('세 변이의 제목은 첫 단어부터 달라야 하고, 우성 제목을 그대로 복사하지 않는다. 세 설명도 같은 문장 구조를 반복하지 않는다. 과장·최상급(최고·1위·100%·보장·부작용없) 금지, 이모지·따옴표 금지.');
    L.push('제목은 검색 결과에서 눈에 띄도록 위 광고주 상황에 맞는 구체 단어를 넣되, 아래 사실 규칙을 반드시 지킨다.');
    L.push('사실 규칙: 가격·할인·무료·이벤트·쿠폰·증정·거리(도보·몇 분)·역명·숫자(기간·인원·%)는 위 우성 소재 원문이나 캠페인/회원 정보에 있는 것만 쓴다. 원문에 없으면 절대 쓰지 않는다. 새 사실을 만들지 않는다.');
    L.push('출력: 정확히 3줄. 1~2번째 줄은 "교차|제목|설명|후킹각도", 3번째 줄은 "돌연|제목|설명|후킹각도". 후킹각도는 네가 쓴 변이의 실제 각도를 8자 이내로 적는다. 번호·머리말·설명문 금지.');
    return L.join('\n');
  }
  function makeVariants(m) {
    return loadCases(false).then(function (cases) {
      var prompt = aiPrompt(m, cases);
      return requestVariants(prompt);
    });
  }
  function requestVariants(prompt) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 25000) : null;
    return fetch(GAS + '?mode=ai&prompt=' + encodeURIComponent(prompt), ctl ? { signal: ctl.signal } : {})
      .then(function (r) { if (timer) clearTimeout(timer); return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && (j.error || j.message)) || 'AI 응답 오류');
        var txt = String(j.text || j.result || j.answer || '').trim();
        if (!txt) throw new Error('AI 응답이 비었습니다');
        var out = parseVariants(txt);
        if (!out.length) throw new Error('AI 문구를 읽지 못했습니다 · ' + txt.slice(0, 60));
        return out;
      })
      .catch(function (e) {
        if (timer) clearTimeout(timer);
        if (e && e.name === 'AbortError') throw new Error('AI 응답 시간 초과 — 다시 눌러 주세요');
        throw e;
      });
  }
  function isPlaceCamp() {
    var c = currentCampaign();
    return !!(c && c.campaignTp === 'PLACE');
  }
  function canRegister() {
    var c = currentCampaign();
    return !!(c && (c.campaignTp === 'WEB_SITE' || c.campaignTp === 'PLACE'));
  }
  function renderVariants(vars, base) {
    var box = $('adBVars');
    if (!box) return;
    var reg = canRegister(), place = isPlaceCamp();
    base = String(base || '');
    box.setAttribute('data-base', base);
    box.innerHTML = vars.map(function (v, i) {
      var txt = (place ? v.desc : (v.head + ' ' + v.desc));
      var risk = riskWords(txt, base);
      var angle = angleOf(txt) || v.angle || '';
      return '<div class="ad-bvar" data-i="' + i + '">' +
        '<div class="ad-bvar-hd"><span class="ad-badge is-violet">변이 ' + (i + 1) + (v.kind ? ' · ' + esc(v.kind === '돌연' ? '돌연변이' : '교차') : '') + (angle ? ' · ' + esc(angle) : '') + '</span>' +
        '<span class="ad-dim">' + (place ? '플레이스 홍보문구 5~16자 내외 (최대 30자)' : '제목 15자 · 설명 30자 이내') + '</span></div>' +
        (place
          ? '<div><label class="lbl">B안 홍보문구 (5~16자 내외)</label><input class="inp ad-bv-desc" maxlength="30" value="' + esc(clip(v.desc || v.head, 30)) + '"><input type="hidden" class="ad-bv-head" value="' + esc(v.head) + '"></div>'
          : '<div class="g2"><div><label class="lbl">B안 제목</label><input class="inp ad-bv-head" maxlength="15" value="' + esc(v.head) + '"></div><div><label class="lbl">B안 설명</label><input class="inp ad-bv-desc" maxlength="30" value="' + esc(v.desc) + '"></div></div>') +
        '<div class="ad-bvar-warn"' + (risk.length ? '' : ' style="display:none"') + '>' + (risk.length ? warnTxt(risk) : '') + '</div>' +
        '<div class="btn-row" style="margin-top:8px;">' +
        (reg ? '<button type="button" class="btn-primary ad-mini ad-bv-reg" data-i="' + i + '">이 문구로 소재 등록</button>' : '') +
        '<button type="button" class="btn-ghost ad-mini ad-bv-copy" data-i="' + i + '">문구 복사</button>' +
        '</div></div>';
    }).join('') + (reg ? '' : '<div class="ad-help">쇼핑 캠페인은 네이버 API로 소재 등록이 지원되지 않습니다. [문구 복사] 후 검색광고 광고시스템에서 등록해 주세요.</div>');
    if ($('adBForm')) $('adBForm').style.display = 'block';
    box.querySelectorAll('.ad-bvar').forEach(function (card) {
      card.querySelectorAll('input').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var h = card.querySelector('.ad-bv-head').value, d = card.querySelector('.ad-bv-desc').value;
          var risk = riskWords(h + ' ' + d, base);
          var w = card.querySelector('.ad-bvar-warn');
          card.removeAttribute('data-riskok');
          if (w) { w.style.display = risk.length ? 'block' : 'none'; w.innerHTML = risk.length ? warnTxt(risk) : ''; }
        });
      });
    });
    box.querySelectorAll('.ad-bv-reg').forEach(function (btn) {
      btn.addEventListener('click', function () { registerVariant(parseInt(btn.getAttribute('data-i'), 10), btn); });
    });
    box.querySelectorAll('.ad-bv-copy').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = parseInt(btn.getAttribute('data-i'), 10);
        var card = box.querySelector('.ad-bvar[data-i="' + i + '"]');
        if (!card) return;
        var head = card.querySelector('.ad-bv-head').value.trim();
        var desc = card.querySelector('.ad-bv-desc').value.trim();
        var txt = head + '\n' + desc;
        var done = function () { toast('B안 문구를 복사했습니다'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { toast(txt); });
        else toast(txt);
      });
    });
  }
  function warnTxt(risk) {
    return '⚠ 원문에 없는 표현: <b>' + esc(risk.join(', ')) + '</b> — 사실이 아니면 지우고, 사실이면 한 번 더 눌러 등록하세요';
  }
  function registerAd(gid, head, desc) {
    var place = isPlaceCamp();
    /* 네이버 제한 — 제목 15자, 설명 45자(파워링크) / 홍보문구 30자(플레이스) */
    head = clip(head, 15);
    desc = clip(desc, place ? 30 : 45);
    var base = null;
    (S.ads || []).forEach(function (a) {
      if (!base && a.ad && (place ? (a.ad.images || a.ad.info || a.ad.description) : (a.ad.headline || a.ad.mobile || a.ad.pc))) base = a;
    });
    base = base || (S.ads || [])[0];
    var body;
    if (place) {
      var ad = { description: clip(desc || head, 30) };
      if (base && base.ad) {
        if (base.ad.images) ad.images = base.ad.images;
        if (base.ad.info) ad.info = base.ad.info;
      }
      body = { nccAdgroupId: gid, type: 'LOCAL_AD', ad: ad, adAttr: {} };
    } else {
      var bp = (base && base.ad && base.ad.pc) || {}, bm = (base && base.ad && base.ad.mobile) || {};
      var link = bm.final || 'https://m.place.naver.com/place/1216460388';
      var pc = { final: bp.final || link }, mo = { final: link };
      if (bp.display) pc.display = bp.display;
      if (bm.display) mo.display = bm.display;
      body = { nccAdgroupId: gid, type: (base && base.type) || 'TEXT_45', ad: { headline: head, description: desc, pc: pc, mobile: mo }, adAttr: {} };
    }
    /* POST /ncc/ads 는 배열이 아니라 단일 소재 객체를 받는다 (배열을 보내면 400 JSON parse error) */
    return apiSend('/ncc/ads', 'POST', '', body).then(function (r) {
      cache = {};
      return (r && (r.nccAdId || (r[0] && r[0].nccAdId))) || '';
    });
  }
  function registerVariant(i, btn) {
    var box = $('adBVars');
    var card = box && box.querySelector('.ad-bvar[data-i="' + i + '"]');
    if (!card) return;
    var place = isPlaceCamp();
    var head = card.querySelector('.ad-bv-head').value.trim();
    var desc = card.querySelector('.ad-bv-desc').value.trim();
    if (place ? !desc : (!head || !desc)) { abMsg(place ? '홍보문구를 확인해 주세요' : '제목·설명을 확인해 주세요', 'bad'); return; }
    var gid = $('adGroup') ? $('adGroup').value : '';
    if (!gid) { abMsg('광고그룹을 먼저 선택해 주세요', 'bad'); return; }
    if (!canRegister()) { abMsg('쇼핑 캠페인은 API 소재 등록이 지원되지 않습니다', 'bad'); return; }
    var base = box.getAttribute('data-base') || '';
    var risk = riskWords(head + ' ' + desc, base);
    if (risk.length && card.getAttribute('data-riskok') !== '1') {
      card.setAttribute('data-riskok', '1');
      abMsg('원문에 없는 표현(' + risk.join(', ') + ')이 있습니다. 사실이면 한 번 더 눌러 등록하세요', 'bad');
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = '등록 중…'; }
    abMsg('소재 등록 중…');
    registerAd(gid, head, desc).then(function (id) {
      abMsg('B안 등록 완료 · 검수 후 노출됩니다' + (id ? ' (' + id + ')' : ''), 'ok');
      toast('새 소재 등록 완료 · 검수 중');
      if (btn) { btn.disabled = true; btn.textContent = '등록됨 · 검수 중'; }
      var w = card.querySelector('.ad-bvar-warn');
      if (w) { w.style.display = 'block'; w.style.background = '#f0fdf4'; w.style.borderColor = '#bbf7d0'; w.style.color = '#166534'; w.innerHTML = '소재 등록 완료 · 현재 <b>검수 중</b> 상태로 위 소재 목록에 반영됩니다.'; }
      ensureAds(gid, true).then(function () { renderAb(); }).catch(function () {});
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = '이 문구로 소재 등록'; }
      abMsg(('등록 실패 · ' + e.message).slice(0, 200), 'bad');
    });
  }
  /* 원클릭 진화: 판정 → ON → 표본 확정 열성 OFF → 입찰가(지정 시) → 다음 세대 AI 생성·등록 */
  function evolve() {
    if (evoBusy) return;
    evoBusy = true; evoBtnBusy(true);
    var log = [];
    var g = null, gid = '', camp = null;
    abMsg('1/5 · 캠페인·광고그룹 확인 중…');
    ensureGroup().then(function (gg) {
      g = gg; gid = gg.nccAdgroupId || '';
      if (gg.offline || !gid) throw new Error('API 연동이 필요합니다 (고객 ID · Access License · Secret Key)');
      camp = currentCampaign();
      abMsg('2/5 · 이 광고그룹의 소재·30일 통계 읽는 중…');
      return ensureAds(gid).catch(function () { return true; });
    }).then(function () {
      var m = abModel();
      lastModel = m;
      renderAb();
      if (!m.rows || !m.rows.length) throw new Error('이 광고그룹에 소재가 없습니다. 광고시스템에서 소재를 먼저 등록해 주세요');
      var refAd = m.dom || m.rows[0];
      var losers = (m.losers || []).filter(function (r) { return !r.lock; });
      abMsg(m.dom
        ? ('3/5 · 우성 CTR ' + pct(m.dom.ctr) + ' · 열성 확정 ' + losers.length + '개 정리 중…')
        : ('3/5 · 소재 ' + m.rows.length + '개 노출 대기 중 · 기준 소재로 다음 세대 준비 중…'));
      var chain = Promise.resolve();
      if (g.userLock) {
        chain = chain.then(function () { return putGroup(gid, { userLock: false }).then(function () { log.push('그룹 ON'); }); });
      }
      losers.forEach(function (r) {
        chain = chain.then(function () {
          return putAd(r.id, true).then(function () { log.push('열성 OFF ' + (r.head || r.id)); })
            .catch(function (e) { log.push('열성 OFF 실패 ' + (r.head || r.id) + '(' + e.message + ')'); });
        });
      });
      var bidEl = $('adBidAmt');
      var bid = bidEl ? Math.floor(+bidEl.value || 0) : 0;
      if (bid >= 70 && bid !== (Math.floor(+g.bidAmt) || 0)) {
        chain = chain.then(function () {
          return putGroup(gid, { bidAmt: bid }).then(function () { log.push('입찰가 ' + num(bid) + '원'); g.bidAmt = bid; })
            .catch(function (e) { log.push('입찰가 실패(' + e.message + ')'); });
        });
      }
      return chain.then(function () {
        abMsg('4/5 · AI가 다음 세대 변이를 쓰는 중…');
        return makeVariants(m);
      }).then(function (vars) {
        var baseTxt = refAd ? (refAd.head + ' ' + refAd.desc) : '';
        renderVariants(vars, baseTxt);
        if (!vars.length) throw new Error('AI 문구를 만들지 못했습니다');
        if (camp && (camp.campaignTp === 'WEB_SITE' || camp.campaignTp === 'PLACE')) {
          /* 원문에 없는 혜택·거리·숫자를 지어낸 변이는 자동 등록하지 않는다 */
          var pick = -1, fallback = -1;
          for (var i = 0; i < vars.length; i++) {
            var vTxt = camp.campaignTp === 'PLACE' ? vars[i].desc : (vars[i].head + ' ' + vars[i].desc);
            if (riskWords(vTxt, baseTxt).length) continue;
            if (fallback < 0) fallback = i;
            var dlen = String(vars[i].desc || '').length;
            if (camp.campaignTp !== 'PLACE' || (dlen >= 5 && dlen <= 16)) { pick = i; break; }
          }
          if (pick < 0) pick = fallback;
          if (pick < 0) {
            log.push('AI 문구에 원문에 없는 표현이 있어 자동 등록은 멈춤 — 아래 변이를 확인해 직접 등록');
            return true;
          }
          abMsg('5/5 · 변이 ' + (pick + 1) + ' 소재 등록 중…');
          return registerAd(gid, vars[pick].head, vars[pick].desc).then(function (id) {
            log.push('변이 ' + (pick + 1) + ' 등록' + (id ? ' (' + id + ')' : ''));
          }).catch(function (e) { log.push('등록 실패(' + String(e.message).slice(0, 120) + ')'); });
        }
        log.push('쇼핑 캠페인은 API 소재 등록 미지원 → 문구 복사 후 광고시스템 등록');
        return true;
      }).then(function () {
        abMsg('진화 완료 · ' + (log.length ? log.join(' · ') : '변경 없음'), 'ok');
        toast('원클릭 진화 완료');
        return ensureAds(gid, true).then(function () { renderAb(); }).catch(function () {});
      }).then(function () {
        /* 성공하면 창고에 '6시간 자동 진화' 등록 — 6시간마다 알아서 진화한다 */
        autoState.busy = false;
        autoSet(1, true).then(function (j) {
          if (j && j.ok) abMsg('진화 완료 · 6시간마다 자동 진화 ON · ' + (log.length ? log.join(' · ') : '변경 없음'), 'ok');
          else autoFailNote();
        });
      });
    }).catch(function (e) {
      abMsg('진화 중단 · ' + e.message, 'bad');
    }).then(function () {
      evoBusy = false; evoBtnBusy(false);
      var cid = $('adCamp') ? $('adCamp').value : S.campaignId;
      if (cid && ready()) loadGroups(cid).then(function () { var sel = $('adGroup'); if (sel && gid) sel.value = gid; });
    });
  }
  function evolveStop() {
    if (evoBusy) { abMsg('진화 실행 중에는 중지할 수 없습니다', 'bad'); return; }
    abMsg('1/2 · 광고그룹 확인 중…');
    ensureGroup().then(function (g) {
      if (g.offline || !g.nccAdgroupId) throw new Error('API 연동이 필요합니다');
      abMsg('2/2 · 광고그룹 OFF 중…');
      return putGroup(g.nccAdgroupId, { userLock: true }).then(function () {
        abMsg('중지됨 · 광고그룹 OFF (진화 테스트 멈춤 · 캠페인은 유지)', 'ok');
        toast('진화 테스트를 멈췄습니다');
        autoSet(0, true);
        ensureAds(g.nccAdgroupId).then(function () { renderAb(); }).catch(function () {});
      });
    }).catch(function (e) { abMsg('중지 실패 · ' + e.message, 'bad'); });
  }
  function applyBid() {
    var el = $('adBidAmt');
    var n = el ? Math.floor(+el.value || 0) : 0;
    if (!(n >= 70)) { abMsg('입찰가는 70원 이상으로 입력해 주세요', 'bad'); return; }
    abMsg('입찰가 ' + num(n) + '원 적용 중…');
    ensureGroup().then(function (g) {
      if (g.offline || !g.nccAdgroupId) throw new Error('API 연동이 필요합니다');
      if ((Math.floor(+g.bidAmt) || 0) === n) { abMsg('이미 입찰가가 ' + num(n) + '원입니다', 'ok'); return; }
      return putGroup(g.nccAdgroupId, { bidAmt: n }).then(function () {
        g.bidAmt = n;
        abMsg('입찰가 적용 완료 · ' + num(n) + '원', 'ok');
        toast('입찰가 ' + num(n) + '원 적용');
        var cid = $('adCamp') ? $('adCamp').value : S.campaignId;
        if (cid) loadGroups(cid).then(function () { var s = $('adGroup'); if (s) s.value = g.nccAdgroupId; });
      });
    }).catch(function (e) { abMsg('입찰가 적용 실패 · ' + e.message, 'bad'); });
  }
  function offOne(id, head) {
    if (!ready()) { abMsg('API 연동이 필요합니다', 'bad'); return; }
    if (!id) return;
    abMsg('OFF 중 · ' + (head || id));
    putAd(id, true).then(function () {
      abMsg('OFF 완료 · ' + (head || id), 'ok');
      var gid = $('adGroup') ? $('adGroup').value : '';
      if (gid) ensureAds(gid).then(function () { renderAb(); }).catch(function () {});
    }).catch(function (e) { abMsg('OFF 실패 · ' + e.message, 'bad'); });
  }
  /* A/B 탭을 열면 그룹·소재·통계를 자동으로 읽어 유전자 패널을 바로 보여 준다 */
  function abAuto() {
    if (($('adCamp') ? $('adCamp').value : '') || S.campaignId) autoRefresh();
    var gid = $('adGroup') ? $('adGroup').value : '';
    if (S.ads && S.ads.length && gid && S.adsFor === gid) { renderAb(); return; }
    if (!ready()) { renderAb(); abMsg('API 연동이 필요합니다 (고객 ID · Access License · Secret Key)', 'bad'); return; }
    abMsg('이 광고그룹의 소재·30일 통계를 읽는 중…');
    ensureGroup().then(function (g) {
      if (g.bidAmt) fillBid(g);
      if (!g.nccAdgroupId) throw new Error('광고그룹을 찾지 못했습니다');
      return ensureAds(g.nccAdgroupId).then(function () { return g; });
    }).then(function (g) {
      renderAb();
      autoRefresh();
      if (S.ads && S.ads.length) abMsg('소재 ' + S.ads.length + '개 · 30일 통계를 읽었습니다', 'ok');
      else abMsg('이 광고그룹에 소재가 없습니다. 광고시스템에서 소재를 먼저 등록해 주세요');
    }).catch(function (e) {
      renderAb();
      abMsg('소재를 읽지 못했습니다 · ' + e.message, 'bad');
    });
  }
  /* 수동: AI로 B안 문구 3개 만들기 (확인·수정 후 등록) */
  function genAdB() {
    if (evoBusy) { abMsg('진화 실행 중입니다 — 끝난 뒤 다시 눌러 주세요', 'bad'); return; }
    var btn = $('adBtnAdB');
    if (btn) btn.disabled = true;
    abMsg('캠페인·광고그룹 확인 중…');
    var gid = '';
    ensureGroup().then(function (g) {
      gid = g.nccAdgroupId || '';
      fillBid(g);
      abMsg('소재·30일 통계 읽는 중…');
      return ensureAds(gid).catch(function () { return true; });
    }).then(function () {
      var m = abModel();
      lastModel = m;
      renderAb();
      abMsg('AI가 ' + (m.dom ? '우성 소재(' + pct(m.dom.ctr) + ') 기준으로 ' : '') + '다음 세대 변이 3개를 쓰는 중…');
      return makeVariants(m);
    }).then(function (vars) {
      var baseTxt = lastModel && lastModel.dom ? (lastModel.dom.head + ' ' + lastModel.dom.desc) : '';
      renderVariants(vars, baseTxt);
      abMsg('B안 ' + vars.length + '개 생성 완료 — 확인하고 등록하세요', 'ok');
      if ($('adBForm')) { try { $('adBForm').scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
    }).catch(function (e) {
      abMsg('AI 생성 실패 · ' + e.message, 'bad');
      if (/NEED_KEY/.test(e.message)) abMsg('AI 생성 실패 · API 키 또는 연동이 필요합니다', 'bad');
    }).then(function () { if (btn) btn.disabled = false; });
  }
  function offLoser() {
    if (!ready()) { abMsg('API 연동이 필요합니다 (고객 ID · Access License · Secret Key)', 'bad'); return; }
    ensureGroup().then(function (g) {
      if (g.offline || !g.nccAdgroupId) throw new Error('API 연동이 필요합니다');
      return ensureAds(g.nccAdgroupId).then(function () { return g; });
    }).then(function (g) {
      var m = abModel();
      renderAb();
      var cand = (m.losers || []).filter(function (r) { return !r.lock; });
      if (!cand.length) {
        abMsg(m.recs.length ? '열성 후보는 있지만 통계적으로 아직 확정되지 않아 끄지 않습니다 (조기 OFF 방지)' : '지금은 끌 만한 열성 소재가 없습니다', 'bad');
        return;
      }
      var r = cand[0];
      abMsg('열성 소재 OFF 중 · ' + (r.head || r.id));
      return putAd(r.id, true).then(function () {
        abMsg('열성 소재 OFF 완료 · ' + (r.head || r.id) + ' (우성 대비 CTR ' + (Math.round((r.ctr - m.domCtr) * 100) / 100) + '%p)', 'ok');
        return ensureAds(g.nccAdgroupId).then(function () { renderAb(); });
      });
    }).catch(function (e) { abMsg('OFF 실패 · ' + e.message, 'bad'); });
  }

  function renderNegList() {
    var t = $('adNegList');
    if (!t) return;
    if (!S.negs || !S.negs.length) { t.innerHTML = '<span class="ad-dim">아직 등록된 제외 키워드가 없습니다.</span>'; return; }
    t.innerHTML = S.negs.map(function (n) {
      var rid = n.nccKeywordId || n.restrictedKeywordId || n.id || '';
      return '<span class="ad-tag" style="display:inline-flex;align-items:center;gap:5px;">' + esc(n.keyword) +
        (rid ? ' <button type="button" class="ad-neg-del" data-rid="' + esc(rid) + '" data-kw="' + esc(n.keyword) + '" aria-label="삭제" style="border:0;background:none;color:#9c7a85;font-weight:700;cursor:pointer;padding:0 2px;font-size:13px;line-height:1;">×</button>' : '') +
        '</span>';
    }).join('');
    t.querySelectorAll('.ad-neg-del').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!ready()) { toast('API 연동이 필요합니다'); return; }
        var gid = $('adGroup') ? $('adGroup').value : '';
        var rid = btn.getAttribute('data-rid');
        var kw = btn.getAttribute('data-kw');
        if (!gid || !rid) return;
        btn.disabled = true;
        state('adLeakState', '"' + kw + '" 제외 해제 중…');
        apiSend('/ncc/adgroups/' + encodeURIComponent(gid) + '/restricted-keywords', 'DELETE', 'ids=' + encodeURIComponent(rid))
          .then(function () {
            state('adLeakState', '"' + kw + '" 제외 키워드에서 뺐습니다', 'ok');
            loadNegs(gid);
          })
          .catch(function (e) {
            btn.disabled = false;
            state('adLeakState', '삭제 실패 · ' + (e && e.message || 'API 오류'), 'bad');
          });
      });
    });
  }

  /* ---------- 6) 미리보기/적용 ---------- */
  function previewHtml() {
    var r = S.report;
    if (!r) return '';
    var html = '<div class="ad-prev-hd">아래 내용으로 광고계정을 바꿉니다 — 확인 후 [적용]을 누르세요</div>';
    html += '<ul class="ad-prev-list">';
    html += '<li>키워드 <b>' + r.off + '개 일시중지</b>, <b>' + r.down + '개 입찰 하향</b>, <b>' + r.up + '개 입찰 상향</b></li>';
    if (r.adOff) html += '<li>소재 <b>' + r.adOff + '개 OFF</b></li>';
    if (r.weight) html += '<li>PC/모바일 입찰 가중치 조정 <b>' + r.weight + '건</b></li>';
    html += '<li>예상 월 절감 <b>' + won(r.saveTotal) + '</b></li>';
    html += '</ul>';
    html += '<div class="ad-prev-warn">되돌리려면 네이버 광고관리에서 직접 되돌려야 합니다. 이 화면은 미리보기이며, 적용 버튼을 눌러야 실제 반영됩니다.</div>';
    return html;
  }

  function doApply() {
    if (!ready()) { toast('API 연동이 필요합니다'); return; }
    var r = S.report;
    if (!r) return;
    var kwBid = [], kwOff = [], adOff = [], weight = [];
    S.plan.forEach(function (p) {
      if (p.verdict === 'off') kwOff.push({ nccKeywordId: p.id, nccAdgroupId: p.gid, userLock: true });
      else if (p.verdict === 'down' || p.verdict === 'up') kwBid.push({ nccKeywordId: p.id, nccAdgroupId: p.gid, bidAmt: p.after, useGroupBidAmt: false });
      else if (p.verdict === 'ad_off') adOff.push({ nccAdId: p.id, userLock: true });
      else if (p.verdict === 'weight') weight.push({ gid: S.adgroupId, pcW: p.pcW, moW: p.moW });
    });
    var steps = [];
    if (kwBid.length) steps.push({ label: '키워드 입찰가', run: function () { return apiSend('/ncc/keywords', 'PUT', 'fields=bidAmt', kwBid); } });
    if (kwOff.length) steps.push({ label: '키워드 일시중지', run: function () { return apiSend('/ncc/keywords', 'PUT', 'fields=userLock', kwOff); } });
    if (adOff.length) {
      var ps = chunks(adOff, 5).map(function (part) {
        return function () {
          return part.reduce(function (chain, a) {
            return chain.then(function () { return apiSend('/ncc/ads/' + a.nccAdId, 'PUT', 'fields=userLock', { nccAdId: a.nccAdId, userLock: true }); });
          }, Promise.resolve());
        };
      });
      steps.push({ label: '소재 OFF', run: function () { return ps.reduce(function (c, f) { return c.then(f); }, Promise.resolve()); } });
    }
    if (weight.length) {
      var w = weight[0];
      steps.push({
        label: '기기 가중치', run: function () {
          return apiSend('/ncc/adgroups/' + w.gid, 'PUT', 'fields=networkBidWeight',
            { nccAdgroupId: w.gid, pcNetworkBidWeight: w.pcW, mobileNetworkBidWeight: w.moW });
        }
      });
    }
    if (!steps.length) { toast('적용할 변경이 없습니다'); return; }

    var i = 0;
    var log = [];
    var bar = $('adApplyLog');
    if (bar) bar.style.display = 'block';
    function next() {
      if (i >= steps.length) {
        if (bar) bar.innerHTML = log.map(function (l) { return '<div>' + l + '</div>'; }).join('') + '<div class="ad-ok">적용 완료 · 다시 분석해 결과를 확인하세요</div>';
        toast('적용 완료');
        logMember(true, true);
        return;
      }
      var st = steps[i++];
      if (bar) bar.innerHTML = log.join('') + '<div>… ' + st.label + ' 적용 중</div>';
      st.run().then(function () {
        log.push('<div class="ad-ok">✓ ' + st.label + ' 완료</div>');
        next();
      }).catch(function (e) {
        log.push('<div class="ad-bad">✗ ' + st.label + ' 실패 · ' + esc(e.message) + '</div>');
        next();
      });
    }
    next();
  }

  /* ---------- 7) 블루오션 키워드 ---------- */
  function findBlue() {
    var seed = ($('adBlueSeed') ? $('adBlueSeed').value : '').trim();
    if (!seed) { toast('지역·시술 키워드를 넣어 주세요 (예: 까치산 속눈썹펌)'); return; }
    state('adBlueState', '연관 키워드 검색량을 읽는 중…');
    var words = seed.split(/[,\s]+/).filter(Boolean).slice(0, 5);
    var jobs = words.map(function (w) {
      return fetch(GAS + '?mode=kw&q=' + encodeURIComponent(w)).then(function (r) { return r.json(); }).catch(function () { return null; });
    });
    Promise.all(jobs).then(function (all) {
      var map = {};
      all.forEach(function (res) {
        if (!res || !res.list) return;
        res.list.forEach(function (x) {
          var mo = +x.mo || 0, pc = +x.pc || 0;
          var total = mo + pc;
          if (total < 100) return;
          var comp = x.comp === '낮음' ? 1 : (x.comp === '중간' ? 2 : 3);
          var ad = +x.ad || 0;
          if (comp === 3 && ad >= 8) return;
          var score = total / (Math.pow(comp, 2) * Math.max(1, ad));
          var cur = map[x.k];
          if (!cur || score > cur.score) map[x.k] = { k: x.k, pc: pc, mo: mo, total: total, comp: x.comp, compN: comp, ad: ad, score: score };
        });
      });
      var list = Object.keys(map).map(function (k) { return map[k]; });
      var mine = {};
      S.keywords.forEach(function (k) { mine[String(k.keyword).replace(/\s+/g, '')] = 1; });
      list = list.filter(function (x) { return !mine[x.k.replace(/\s+/g, '')] && intentOf(x.k) !== 'neg'; });
      list.sort(function (a, b) { return b.score - a.score; });
      S.blue = list.slice(0, 20);
      renderBlue();
      state('adBlueState', list.length ? ('발굴 ' + list.length + '개 · 상위 20개 표시') : '조건에 맞는 키워드가 없습니다');
    });
  }
  function renderBlue() {
    var t = $('adBlueBody');
    if (!t) return;
    var list = S.blue || [];
    if (!list.length) { t.innerHTML = '<tr><td colspan="6" class="ad-empty">발굴 버튼을 눌러 주세요.</td></tr>'; return; }
    t.innerHTML = list.map(function (x, i) {
      return '<tr><td class="ad-center"><input type="checkbox" class="ad-ck ad-blue-ck" data-i="' + i + '" checked></td>' +
        '<td><b>' + esc(x.k) + '</b></td><td class="ad-num">' + num(x.mo) + '</td><td class="ad-num">' + num(x.pc) + '</td>' +
        '<td class="ad-center"><span class="ad-badge is-' + (x.compN === 1 ? 'green' : x.compN === 2 ? 'amber' : 'red') + '">' + esc(x.comp || '—의미') + '</span></td>' +
        '<td class="ad-num">' + num(x.ad) + '</td></tr>';
    }).join('');
  }
  function currentCampaign() {
    var cid = $('adCamp') ? $('adCamp').value : S.campaignId;
    return (S.campaigns || []).filter(function (c) { return c.nccCampaignId === cid; })[0] || null;
  }
  function syncTabsByCampaign() {
    var camp = currentCampaign();
    var tp = camp && camp.campaignTp ? camp.campaignTp : '';
    var isPlaceOrShop = (tp === 'PLACE' || tp === 'SHOPPING');
    var tabs = document.querySelectorAll('#tab-place_ads .allin-tab');
    var firstVisible = null;
    var activeHidden = false;
    tabs.forEach(function (b) {
      var sec = b.getAttribute('data-adsec');
      var hide = isPlaceOrShop && (sec === 'leak' || sec === 'blue');
      b.style.display = hide ? 'none' : '';
      if (!hide && !firstVisible) firstVisible = b;
      if (hide && b.classList.contains('is-on')) activeHidden = true;
    });
    if (activeHidden && firstVisible) firstVisible.click();
  }
  function addBlue() {
    if (!ready()) { toast('API 연동이 필요합니다'); return; }
    var gid = $('adGroup') ? $('adGroup').value : '';
    if (!gid) { toast('광고그룹을 먼저 선택하세요'); return; }
    var camp = currentCampaign();
    if (camp && camp.campaignTp && camp.campaignTp !== 'WEB_SITE') {
      state('adBlueState', '플레이스·쇼핑 캠페인은 키워드 수동 추가를 지원하지 않습니다. 파워링크 캠페인을 선택해 주세요.', 'bad');
      return;
    }
    var picks = [];
    document.querySelectorAll('.ad-blue-ck').forEach(function (c) {
      if (c.checked) { var x = (S.blue || [])[+c.getAttribute('data-i')]; if (x) picks.push(x.k); }
    });
    if (!picks.length) { toast('추가할 키워드를 골라 주세요'); return; }
    var body = picks.map(function (k) { return { keyword: k, bidAmt: 70, useGroupBidAmt: false }; });
    state('adBlueState', picks.length + '개 등록 중…');
    apiSend('/ncc/keywords', 'POST', 'nccAdgroupId=' + encodeURIComponent(gid), body).then(function (r) {
      var ok = 0, fail = 0;
      (r || []).forEach(function (x) { if (x && (x.nccKeywordId || x.resultStatus === 'OK')) ok++; else fail++; });
      state('adBlueState', '등록 요청 완료 — 성공 ' + ok + ' · 실패 ' + fail + ' (심사 후 노출)');
      toast('키워드 ' + picks.length + '개 등록 요청');
    }).catch(function (e) { state('adBlueState', '등록 실패 · ' + e.message, 'bad'); });
  }

  /* ---------- 8) 제외 키워드 등록 ---------- */
  function applyNegative() {
    if (!ready()) { toast('API 연동이 필요합니다'); return; }
    var gid = $('adGroup') ? $('adGroup').value : '';
    if (!gid) { toast('광고그룹을 먼저 선택하세요'); return; }
    var camp = currentCampaign();
    if (camp && camp.campaignTp && camp.campaignTp !== 'WEB_SITE') {
      state('adLeakState', '플레이스·쇼핑 캠페인은 제외 키워드 등록을 지원하지 않습니다. 파워링크 캠페인을 선택해 주세요.', 'bad');
      return;
    }
    var words = negWords();
    if (!words.length) { toast('제외할 단어를 넣어 주세요'); return; }
    var have = {};
    (S.negs || []).forEach(function (n) { have[String(n.keyword)] = 1; });
    var add = words.filter(function (w) { return !have[w]; });
    if (!add.length) { toast('이미 모두 등록돼 있습니다'); return; }
    state('adLeakState', add.length + '개 등록 중…');
    apiSend('/ncc/adgroups/' + encodeURIComponent(gid) + '/restricted-keywords', 'POST', '', add.map(function (w) {
      return { nccAdgroupId: gid, keyword: w, type: 'KEYWORD_PLUS_RESTRICT' };
    })).then(function () {
        state('adLeakState', add.length + '개 제외 등록 완료');
        loadNegs(gid);
      }).catch(function (e) {
        var m = String(e && e.message || '');
        if (/not supported|지원|권한|type|campaign/i.test(m)) m += ' (파워링크 확장검색 광고그룹에서 지원됩니다)';
        state('adLeakState', '등록 실패 · ' + m, 'bad');
      });
  }
  function loadNegs(gid) {
    apiGet('/ncc/adgroups/' + encodeURIComponent(gid) + '/restricted-keywords', 'type=KEYWORD_PLUS_RESTRICT').then(function (r) {
      S.negs = r || []; renderNegList();
    }).catch(function () {});
  }

  /* ---------- 10) 이벤트 ---------- */
  function bind() {
    var tab = document.getElementById('tab-place_ads');
    if (!tab) return;
    /* 2단계 개편(2026-12-04): 소재 A/B 소분류 탭이 사라져 뷰를 열 때 한 번 준비한다 */
    document.addEventListener('dia:v2open', function (ev) {
      var d = ev.detail || {};
      if (d.view !== 'v_place_ads') return;
      try { paintImgExt(); } catch (e) {}
      try { abAuto(); } catch (e) {}
    });

    document.querySelectorAll('#tab-place_ads .allin-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        var sec = b.getAttribute('data-adsec');
        document.querySelectorAll('#tab-place_ads .allin-tab').forEach(function (x) { x.classList.toggle('is-on', x === b); });
        document.querySelectorAll('#tab-place_ads .ad-sec').forEach(function (s) { s.classList.toggle('is-on', s.getAttribute('data-adsec-body') === sec); });
        if (sec === 'set') fillKeyForm();
        if (sec === 'ab') abAuto();
      });
    });

    if ($('adBtnRefresh')) $('adBtnRefresh').addEventListener('click', function () { cache = {}; loadOverview(); if (S.adgroupId) analyze(); });
    if ($('adCamp')) $('adCamp').addEventListener('change', function () {
      S.campaignId = this.value; S.adgroupId = '';
      syncTabsByCampaign();
      renderCampaignSpend();
      loadGroups(this.value).then(function () {
        abAuto();
      });
    });
    if ($('adGroup')) $('adGroup').addEventListener('change', function () {
      var v = this.value;
      S.adgroupId = v;
      var g = null;
      (S.groups || []).forEach(function (x) { if (x.nccAdgroupId === v) g = x; });
      if (g) fillBid(g);
      abAuto();
      paintImgExt();
    });
    if ($('adBtnAnalyze')) $('adBtnAnalyze').addEventListener('click', analyze);

    if ($('adBtnOptimize')) $('adBtnOptimize').addEventListener('click', function () {
      var box = $('adPreview');
      if (!box) return;
      if (box.style.display === 'block') { box.style.display = 'none'; return; }
      box.innerHTML = previewHtml() + '<div class="ad-prev-btns"><button class="btn-primary ad-mini" id="adBtnApply">적용</button><button class="btn-ghost ad-mini" id="adBtnCancel">닫기</button></div>';
      box.style.display = 'block';
      if ($('adBtnApply')) $('adBtnApply').addEventListener('click', doApply);
      if ($('adBtnCancel')) $('adBtnCancel').addEventListener('click', function () { box.style.display = 'none'; });
    });

    /* 제외 */
    if ($('adNegSave')) $('adNegSave').addEventListener('click', function () {
      var v = ($('adNegWords').value || '').replace(/\n/g, ',').trim();
      try { localStorage.setItem(scoped(LS_NEG), v); } catch (e) {}
      renderLeak(); toast('제외 단어를 저장했습니다');
    });
    if ($('adBtnNeg')) $('adBtnNeg').addEventListener('click', applyNegative);

    /* 블루오션 */
    if ($('adBtnBlue')) $('adBtnBlue').addEventListener('click', findBlue);
    if ($('adBtnBlueAdd')) $('adBtnBlueAdd').addEventListener('click', addBlue);

    /* 소재 */
    if ($('adBtnAdB')) $('adBtnAdB').addEventListener('click', genAdB);
    if ($('adBtnAdOff')) $('adBtnAdOff').addEventListener('click', offLoser);
    if ($('adBtnEvo')) $('adBtnEvo').addEventListener('click', evolve);
    if ($('adBtnEvoStop')) $('adBtnEvoStop').addEventListener('click', evolveStop);
    if ($('adBtnBid')) $('adBtnBid').addEventListener('click', applyBid);
    if ($('adBidAmt')) $('adBidAmt').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); applyBid(); } });

    /* 이미지 확장소재 (사진 업로드) */
    if ($('adImgFile')) $('adImgFile').addEventListener('change', function () { pickImg(this.files && this.files[0]); });
    if ($('adImgClear')) $('adImgClear').addEventListener('click', function () { imgReset(); });
    if ($('adImgSend')) $('adImgSend').addEventListener('click', sendImg);

    /* 키 설정 */
    if ($('adKeySave')) $('adKeySave').addEventListener('click', function () {
      keys.customer = ($('adCustomer').value || '').trim();
      keys.lic = ($('adLic').value || '').trim();
      keys.secret = ($('adSecret').value || '').trim();
      saveKeys();
      renderKeyState();
      cache = {};
      toast(hasOwnKeys() ? '내 키를 저장했습니다' : '키를 비웠습니다 · 키를 입력해야 조회됩니다');
      syncKeysToServer();
      loadOverview();
    });
    if ($('adKeyTest')) $('adKeyTest').addEventListener('click', function () {
      keys.customer = ($('adCustomer').value || '').trim();
      keys.lic = ($('adLic').value || '').trim();
      keys.secret = ($('adSecret').value || '').trim();
      cache = {};
      if (!hasOwnKeys()) { state('adKeyState2', '고객 ID · Access License · Secret Key 세 가지를 모두 입력해 주세요', 'bad'); return; }
      state('adKeyState2', '연결 확인 중……');
      apiGet('/billing/bizmoney').then(function (b) {
        state('adKeyState2', '연결 성공 · 비즈머니 ' + won(b.bizmoney), 'ok');
      }).catch(function (e) {
        state('adKeyState2', '연결 실패 · ' + (e.message === 'NEED_KEY' ? '세 키를 모두 입력해야 합니다' : e.message), 'bad');
      });
    });
    if ($('adKeyClear')) $('adKeyClear').addEventListener('click', function () {
      keys = { customer: '', lic: '', secret: '' };
      saveKeys(); fillKeyForm(); renderKeyState(); cache = {}; loadOverview();
      toast('키를 지웠습니다');
    });
  }

  function fillKeyForm() {
    if ($('adCustomer')) $('adCustomer').value = keys.customer || '';
    if ($('adLic')) $('adLic').value = keys.lic || '';
    if ($('adSecret')) $('adSecret').value = keys.secret || '';
  }

  /* ---------- 시작 ---------- */
  /* 씨앗 키워드: 회원이 저장한 내 매장 지역·시술로만 채운다. 모르면 비워 두고 지어내지 않는다. */
  function fillSeed() {
    var seed = $('adBlueSeed');
    if (!seed || seed.value) return;
    var svc = '';
    try { svc = String(localStorage.getItem(scoped('dia_ad_svc')) || ''); } catch (e) {}
    var prof = window.__diaShopProfile || {};
    var loc = REGIONS[0] || String(prof.loc || '').split(/[,\s]/).filter(Boolean)[0] || '';
    if (!svc && prof.svc) svc = String(prof.svc).split(/[,\/·]/)[0].trim();
    var v = (loc + ' ' + svc).trim();
    if (v) seed.value = v;
  }
  function start() {
    loadKeys(); loadRegions(); fillKeyForm(); renderKeyState(); bind();
    /* 페이지 기본값: 매장·지역·시술이 있으면 블루오션 시드로 넣어 준다 */
    fillSeed();
    document.addEventListener('dia:shopinfo', fillSeed);
    /* 내 키가 없으면 서버 연동을 먼저 확인하고 바로 통계를 불러온다 (기기 상관없이) */
    if (hasOwnKeys()) loadOverview();
    else checkLink().then(function () { renderKeyState(); loadOverview(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.DiaAd = { start: start, analyze: analyze };
})();
