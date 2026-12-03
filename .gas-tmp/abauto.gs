/* ============================================================================
   abauto.gs (2026-12-03 · 커비) — [AB진화] 캠페인 하루 1회 자동 CTR 진화

   목적
     피클 크레딧 없이 하루 1회, 이름에 '[AB진화]' 가 들어간 캠페인만 골라
     클릭률(CTR) 기준으로 소재를 진화시킨다. 기존 본 캠페인
     ('세이린뷰티', '세이린 파워링크' 등)과 그 소재는 절대 건드리지 않는다.

   연결 (Code.gs doGet·doPost 맨 앞)
     if (mz.indexOf('ab_') === 0) return ab_(e);

   모드
     mode=ab_auto_set      user, ig, pin, cid, gid, on(1|0), bid
       → { ok:true, on, cid, gid, campaign, lastRunAt, lastLog, trigger }
       on=1 은 실제 네이버에서 그 캠페인 이름에 '[AB진화]' 가 있는지 확인한 뒤 등록.
     mode=ab_auto_status   user, ig, pin, cid, gid
       → { ok:true, on, cid, gid, lastRunAt, lastLog, trigger, runs }
     mode=ab_auto_probe    pw=0423, user, cid, gid   (읽기만 · 판정 미리보기)
     mode=ab_auto_run      pw=0423, user, cid, gid   (지금 1회 실행)
     mode=ab_auto_list     pw=0423                   (등록 현황)
     mode=ab_auto_setup    pw=0423                   (매일 09:00 트리거 설치)

   매일 트리거 함수
     abAutoEvolveDaily()

   저장(PropertiesService)
     abauto_idx      : 등록 키 목록 (JSON 배열)
     abauto_<키>     : { u, i, key, cid, gid, on, bid, at,
                        lastRunAt, lastLog, runs }
     회원 API 키는 여기에 복사하지 않는다 — naverm/navermy 가 보관한
     nadm_key_<회원키> 를 그대로 읽어 쓴다.
   ============================================================================ */

var AB_TAG = '[AB진화]';
var AB_PW = '0423';
var AB_KEY_PRE = 'abauto_';
var AB_IDX = 'abauto_idx';
var AB_LOG_SHEET = 'AB진화로그';
var AB_SAMPLE_LO = 100;   /* 우성 후보 최소 노출 */
var AB_SAMPLE_OK = 300;   /* 열성 확정 최소 노출 */
var AB_RISK = ['할인', '무료', '이벤트', '쿠폰', '증정', '선착순', '1위', '최저', '최고', '보장', '도보', '부작용'];
var AB_F = '["impCnt","clkCnt","salesAmt","ctr","cpc"]';

/* ── 라우터 ───────────────────────────────────────────────────────────────── */
function ab_(e) {
  var p = (typeof params_ === 'function') ? params_(e) : ((e && e.parameter) || {});
  var mode = String(p.mode || '');
  if (mode === 'ab_auto_set') return json_(abSet_(p));
  if (mode === 'ab_auto_status') return json_(abStatus_(p));
  if (String(p.pw || '') !== AB_PW) return json_({ ok: false, error: 'unauthorized' });
  if (mode === 'ab_auto_probe') return json_(abProbe_(p));
  if (mode === 'ab_auto_run') return json_(abRun_(p));
  if (mode === 'ab_auto_list') return json_({ ok: true, items: abList_(), trigger: abTriggerCount_() });
  if (mode === 'ab_auto_setup') return json_(abSetup_());
  return json_({ ok: false, error: 'bad_mode' });
}

function abProps_() { return PropertiesService.getScriptProperties(); }

function abSlug_(s) {
  return String(s || '').trim().replace(/[^0-9A-Za-z가-힣_.-]/g, '_').slice(0, 32) || 'guest';
}

function abId_(nick, cid, gid) { return abSlug_(nick) + '__' + String(cid) + '__' + String(gid); }

function abIdxList_() {
  try {
    var v = JSON.parse(abProps_().getProperty(AB_IDX) || '[]');
    return (v && v.length !== undefined) ? v : [];
  } catch (e) { return []; }
}

function abGet_(id) {
  try {
    var raw = abProps_().getProperty(AB_KEY_PRE + id);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function abPut_(rec) {
  var props = abProps_();
  var id = rec.id || abId_(rec.u, rec.cid, rec.gid || '');
  rec.id = id;
  props.setProperty(AB_KEY_PRE + id, JSON.stringify(rec));
  var idx = abIdxList_();
  if (idx.indexOf(id) < 0) { idx.push(id); props.setProperty(AB_IDX, JSON.stringify(idx)); }
  return rec;
}

/* ── 회원 확인 (사이트 로그인과 같은 4자리 PIN) ───────────────────────────── */
function abAuth_(p) {
  if (typeof namyAuth_ === 'function') return namyAuth_(p.user, p.pin);
  return { ok: false, error: 'need_login' };
}

function abFindKey_(p) {
  if (typeof namyFind_ === 'function') return namyFind_(p.user, p.ig, p.nick);
  return null;
}

function abTriggerCount_() {
  try {
    return ScriptApp.getProjectTriggers().filter(function (t) {
      return t.getHandlerFunction() === 'abAutoEvolveDaily';
    }).length;
  } catch (e) { return -1; }
}

/* ── 네이버 검색광고 호출 (본인 키로 · 쿼리 값 안전 인코딩) ─────────────── */
function abQ_(qs) {
  return String(qs || '').split('&').filter(function (s) { return !!s; }).map(function (kv) {
    var i = kv.indexOf('=');
    if (i < 0) return encodeURIComponent(kv);
    return kv.slice(0, i) + '=' + encodeURIComponent(kv.slice(i + 1));
  }).join('&');
}

function abReq_(path, method, qs, body, keys) {
  var ts = String(Date.now());
  var sig = Utilities.base64Encode(Utilities.computeHmacSha256Signature(ts + '.' + method + '.' + path, keys.secret));
  var opt = {
    method: String(method || 'GET').toLowerCase(),
    headers: {
      'X-Timestamp': ts,
      'X-API-KEY': keys.lic,
      'X-Customer': String(keys.customer),
      'X-Signature': sig,
      'Content-Type': 'application/json; charset=UTF-8'
    },
    muteHttpExceptions: true,
    followRedirects: true
  };
  if (body && method !== 'GET') opt.payload = body;
  var q = abQ_(qs);
  var url = 'https://api.searchad.naver.com' + path + (q ? '?' + q : '');
  try {
    var res = UrlFetchApp.fetch(url, opt);
    var txt = res.getContentText() || '';
    var json = null;
    try { json = txt ? JSON.parse(txt) : null; } catch (e1) { json = null; }
    return { code: res.getResponseCode(), text: txt, json: json };
  } catch (err) {
    return { code: 0, text: '', json: null, error: String(err) };
  }
}

function abKeysOf_(keyName) {
  var pre = (typeof NAMY_KEY_PRE !== 'undefined') ? NAMY_KEY_PRE : (typeof NADM_KEY_PRE !== 'undefined' ? NADM_KEY_PRE : 'nadm_key_');
  try {
    var raw = abProps_().getProperty(pre + keyName) || '';
    var rec = raw ? JSON.parse(raw) : null;
    if (rec && rec.customer && rec.lic && rec.secret) return rec;
  } catch (e) { }
  return null;
}

/* ── 소재 판정 ─────────────────────────────────────────────────────────────── */
function abClip_(s, n) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  return s.slice(0, n).replace(/[\s,·\/]+$/, '');
}

function abRows_(ads, stats) {
  var by = {};
  (stats || []).forEach(function (s) { by[String(s.id)] = s; });
  return (ads || []).filter(function (a) { return !a.delFlag; }).map(function (a) {
    var s = by[String(a.nccAdId)] || {};
    var ad = a.ad || {};
    return {
      id: String(a.nccAdId),
      head: String(ad.headline || (ad.info && ad.info.name) || '').trim(),
      desc: String(ad.description || '').trim(),
      imp: +s.impCnt || 0,
      clk: +s.clkCnt || 0,
      ctr: +s.ctr || 0,
      cpc: +s.cpc || 0,
      cost: +s.salesAmt || 0,
      lock: !!a.userLock,
      type: String(a.type || ''),
      ad: ad
    };
  });
}

/* 우성 = 노출 100회↑ 중 CTR 최고(동률이면 CPC 낮은 쪽). 열성 = 노출 300회↑ 이면서
   우성 CTR의 70% 미만 또는 CPC 1.4배 초과. 300회 미만은 절대 끄지 않는다. */
function abModel_(rows) {
  var judged = rows.filter(function (r) { return r.imp >= 1; });
  var cand = judged.filter(function (r) { return r.imp >= AB_SAMPLE_LO; });
  var pool = (cand.length ? cand : judged).slice().sort(function (x, y) {
    return (y.ctr - x.ctr) || (x.cpc - y.cpc);
  });
  var dom = pool[0] || null;
  var losers = [];
  if (dom && dom.ctr > 0) {
    losers = rows.filter(function (r) {
      return !r.lock && r.id !== dom.id && r.imp >= AB_SAMPLE_OK &&
        (r.ctr < dom.ctr * 0.7 || (dom.cpc > 0 && r.cpc > dom.cpc * 1.4));
    }).sort(function (x, y) { return (x.ctr - y.ctr) || (y.cpc - x.cpc); });
  }
  return {
    dom: dom,
    losers: losers,
    active: rows.filter(function (r) { return !r.lock; }).length,
    judged: judged.length
  };
}

/* ── AI 변이 ───────────────────────────────────────────────────────────────── */
function abRisk_(text, base) {
  var out = [], t = String(text || ''), b = String(base || '');
  AB_RISK.forEach(function (w) { if (t.indexOf(w) >= 0 && b.indexOf(w) < 0) out.push(w); });
  (t.match(/\d+/g) || []).forEach(function (n) { if (b.indexOf(n) < 0 && out.indexOf(n) < 0) out.push(n); });
  return out;
}

function abPrompt_(camp, grp, dom, isPlace) {
  var ref = dom || { head: '', desc: '', imp: 0, clk: 0, ctr: 0, cpc: 0 };
  var L = [];
  L.push('너는 네이버 검색광고 소재 카피라이터다. 목표는 오직 클릭률(CTR)을 올리는 것이다. 지금 1등 우성 소재의 CTR(' + (Math.round(ref.ctr * 100) / 100) + '%)보다 더 높은 CTR을 내는 다음 세대 변이 3개를 쓴다.');
  L.push('[광고주 상황] 캠페인: ' + String((camp && camp.name) || '') + (isPlace ? '(플레이스)' : '(파워링크)') + ' · 광고그룹: ' + String((grp && grp.name) || ''));
  L.push('[우성 유전자 · 계승] 제목 "' + ref.head + '" / 설명 "' + ref.desc + '" — 노출 ' + ref.imp + ', 클릭 ' + ref.clk + ', CTR ' + (Math.round(ref.ctr * 100) / 100) + '%, CPC ' + Math.round(ref.cpc) + '원');
  L.push((isPlace ? '규칙: 홍보문구 30자 이내(공백 포함). 세 변이는 강조점을 하나씩 다르게 잡는다 — ①시술 결과·유지력 ②편의·예약 ③신뢰·재방문.' : '규칙: 제목 15자 이내, 설명 30자 이내(공백 포함). 세 변이는 강조점을 하나씩 다르게 잡는다 — ①시술 결과·유지력 ②편의·예약 ③신뢰·재방문.'));
  L.push('세 변이의 제목은 첫 단어부터 달라야 하고, 우성 제목을 그대로 복사하지 않는다. 과장·최상급(최고·1위·100%·보장·부작용없) 금지, 이모지·따옴표 금지.');
  L.push('사실 규칙: 가격·할인·무료·이벤트·쿠폰·증정·거리(도보·몇 분)·역명·숫자(기간·인원·%)는 위 우성 소재 원문이나 캠페인·광고그룹 이름에 있는 것만 쓴다. 원문에 없으면 절대 쓰지 않는다. 새 사실을 만들지 않는다.');
  L.push('출력: 정확히 3줄. 각 줄은 "제목|설명|후킹각도" 형식. 후킹각도는 8자 이내. 번호·머리말·설명문 금지.');
  return L.join('\n');
}

function abAi_(camp, grp, dom, isPlace) {
  if (typeof aiGen_ !== 'function') return { ok: false, error: 'no_ai' };
  var out;
  try {
    out = aiGen_({ parameter: { prompt: abPrompt_(camp, grp, dom, isPlace) } });
  } catch (e) {
    return { ok: false, error: 'ai_fail', message: String(e) };
  }
  var raw = '';
  try { raw = out.getContent ? out.getContent() : String(out); } catch (e2) { raw = ''; }
  var j = null;
  try { j = JSON.parse(raw); } catch (e3) { j = null; }
  if (!j || !j.ok) return { ok: false, error: 'ai_fail', message: String((j && (j.error || j.message || j.text)) || raw).slice(0, 160) };
  return { ok: true, text: String(j.text || j.result || j.answer || '') };
}

function abParse_(txt) {
  var out = [];
  String(txt || '').replace(/```[a-zA-Z]*/g, '').split(/\n+/).forEach(function (raw) {
    var s = String(raw || '').trim().replace(/^[\s\-*•·\d.)\]]+/, '').replace(/["“”']/g, '').trim();
    if (!s) return;
    var parts = s.split(/\s*[|｜]\s*/);
    if (parts.length < 2) {
      var mh = s.match(/제목\s*[:：]\s*([^\/|]+)/), md = s.match(/설명\s*[:：]\s*([^\/|]+)/);
      if (mh && md) parts = [mh[1], md[1]]; else return;
    }
    var head = abClip_(parts[0], 15), desc = abClip_(parts[1], 30);
    if (!head || !desc) return;
    out.push({ head: head, desc: desc });
  });
  return out.slice(0, 3);
}

/* 등록 본문 — gh-pages-seilin/dia-ad.js 의 registerAd 와 같은 모양 */
function abAdBody_(gid, base, head, desc, isPlace) {
  if (isPlace) {
    var ad = { description: abClip_(desc || head, 30) };
    if (base && base.ad) {
      if (base.ad.images) ad.images = base.ad.images;
      if (base.ad.info) ad.info = base.ad.info;
    }
    return [{ nccAdgroupId: gid, type: 'LOCAL_AD', ad: ad, adAttr: {} }];
  }
  var bp = (base && base.ad && base.ad.pc) || {}, bm = (base && base.ad && base.ad.mobile) || {};
  var link = bm.final || bp.final || 'https://m.place.naver.com/place/1216460388';
  var pc = { final: bp.final || link }, mo = { final: link };
  if (bp.display) pc.display = bp.display;
  if (bm.display) mo.display = bm.display;
  return [{
    nccAdgroupId: gid,
    type: (base && base.type) || 'TEXT_45',
    ad: { headline: head, description: desc, pc: pc, mobile: mo },
    adAttr: {}
  }];
}

/* ── 한 광고그룹 진화 (읽기 → 판정 → OFF → 변이 등록) ─────────────────────
   dry=1 이면 아무것도 바꾸지 않고 판정만 돌려준다. */
function abEvolveGroup_(camp, grp, keys, dry, bid) {
  var res = { ok: false, campaign: String(camp.name || ''), group: String(grp.name || ''), cid: String(camp.nccCampaignId), gid: String(grp.nccAdgroupId), log: [], off: [], reg: '', dom: '', change: 0 };

  var ar = abReq_('/ncc/ads', 'GET', 'nccAdgroupId=' + encodeURIComponent(res.gid), '', keys);
  if (ar.code < 200 || ar.code >= 300 || !ar.json) {
    res.error = 'ads_read_fail ' + ar.code;
    return res;
  }
  var ads = ar.json || [];
  var ids = ads.filter(function (a) { return !a.delFlag; }).map(function (a) { return a.nccAdId; });
  var stats = [];
  if (ids.length) {
    var sr = abReq_('/stats', 'GET', 'ids=' + ids.join(',') + '&fields=' + AB_F + '&datePreset=last30days&timeIncrement=allDays', '', keys);
    if (sr.code >= 200 && sr.code < 300 && sr.json && sr.json.data) stats = sr.json.data;
  }
  var rows = abRows_(ads, stats);
  var m = abModel_(rows);
  res.rows = rows.length;
  res.dom = m.dom ? m.dom.head : '';
  res.domCtr = m.dom ? m.dom.ctr : 0;
  res.losers = m.losers.map(function (r) { return r.head || r.id; });
  res.active = m.active;
  res.need = (m.losers.length > 0) || (m.active < 3);
  res.isPlace = String(camp.campaignTp || '') === 'PLACE';

  if (dry) { res.ok = true; return res; }
  if (!rows.length) { res.error = 'no_ads'; return res; }

  /* 광고그룹이 OFF 였으면 ON (자동 진화 ON = 계속 돌린다는 뜻) */
  if (grp.userLock) {
    var go = abReq_('/ncc/adgroups/' + encodeURIComponent(res.gid), 'PUT', 'fields=userLock', JSON.stringify({ nccAdgroupId: res.gid, userLock: false }), keys);
    if (go.code >= 200 && go.code < 300) { res.log.push('그룹 ON'); res.change++; }
    else res.log.push('그룹 ON 실패(' + go.code + ')');
  }

  /* 열성 확정 소재만 OFF (노출 300회 미만 조기 OFF 금지) */
  m.losers.forEach(function (r) {
    var pr = abReq_('/ncc/ads/' + encodeURIComponent(r.id), 'PUT', 'fields=userLock', JSON.stringify({ nccAdId: r.id, userLock: true }), keys);
    if (pr.code >= 200 && pr.code < 300) {
      res.off.push(r.head || r.id);
      res.log.push('열성 OFF ' + (r.head || r.id));
      res.change++;
    } else {
      res.log.push('열성 OFF 실패 ' + (r.head || r.id) + '(' + pr.code + ')');
    }
  });

  /* 입찰가(지정한 경우만) */
  var wantBid = Math.floor(+bid || 0);
  if (wantBid >= 70 && wantBid !== (Math.floor(+grp.bidAmt) || 0)) {
    var br = abReq_('/ncc/adgroups/' + encodeURIComponent(res.gid), 'PUT', 'fields=bidAmt', JSON.stringify({ nccAdgroupId: res.gid, bidAmt: wantBid }), keys);
    if (br.code >= 200 && br.code < 300) { res.log.push('입찰가 ' + wantBid + '원'); res.change++; }
    else res.log.push('입찰가 실패(' + br.code + ')');
  }

  /* 다음 세대: 열성이 꺼졌거나 활성 소재가 3개 미만일 때만 */
  var activeNow = rows.filter(function (r) { return !r.lock && res.off.indexOf(r.head || r.id) < 0; }).length;
  if (m.losers.length > 0 || activeNow < 3) {
    var ref = m.dom || rows[0];
    var baseTxt = (ref.head + ' ' + ref.desc + ' ' + String(camp.name || '') + ' ' + String(grp.name || ''));
    var ai = abAi_(camp, grp, m.dom, res.isPlace);
    if (!ai.ok) {
      res.log.push('AI 실패(' + (ai.error || '') + ')');
    } else {
      var vars = abParse_(ai.text), pick = null;
      for (var i = 0; i < vars.length; i++) {
        var vtxt = res.isPlace ? vars[i].desc : (vars[i].head + ' ' + vars[i].desc);
        if (!abRisk_(vtxt, baseTxt).length) { pick = vars[i]; break; }
      }
      if (!pick) {
        res.log.push('AI 문구에 원문에 없는 표현 → 자동 등록 멈춤');
      } else {
        var body = abAdBody_(res.gid, ref, pick.head, pick.desc, res.isPlace);
        var pr2 = abReq_('/ncc/ads', 'POST', '', JSON.stringify(body), keys);
        var okPost = pr2.code >= 200 && pr2.code < 300;
        if (okPost) {
          var nid = '';
          try { if (pr2.json && pr2.json[0]) nid = String(pr2.json[0].nccAdId || ''); } catch (e4) { }
          res.reg = (res.isPlace ? pick.desc : (pick.head + ' / ' + pick.desc)) + (nid ? ' (' + nid + ')' : '');
          res.log.push('변이 등록 ' + res.reg);
          res.change++;
        } else {
          res.log.push('변이 등록 실패(' + pr2.code + ') ' + String(pr2.text || '').slice(0, 80));
        }
      }
    }
  } else {
    res.log.push('활성 ' + activeNow + '개 · 열성 없음 → 변이 등록 안 함');
  }

  res.ok = true;
  return res;
}

/* ── 한 등록 건 실행 ─────────────────────────────────────────────────────── */
function abRunRec_(rec) {
  var now = Utilities.formatDate(new Date(), (typeof TZ !== 'undefined' ? TZ : 'Asia/Seoul'), "yyyy-MM-dd'T'HH:mm:ss'+09:00'");
  var out = { nick: rec.u, cid: rec.cid, gid: rec.gid, ok: false, log: [] };
  var keys = abKeysOf_(rec.key);
  if (!keys) { out.error = 'no_key'; }
  else {
    var cr = abReq_('/ncc/campaigns', 'GET', '', '', keys);
    var camp = null;
    if (cr.code >= 200 && cr.code < 300 && cr.json) {
      (cr.json || []).forEach(function (c) { if (String(c.nccCampaignId) === String(rec.cid)) camp = c; });
    }
    if (!camp) out.error = 'no_campaign';
    else if (String(camp.name || '').indexOf(AB_TAG) < 0) { out.error = 'not_ab'; out.campaign = String(camp.name); }
    else if (camp.userLock) { out.error = 'campaign_off'; out.campaign = String(camp.name); }
    else {
      out.campaign = String(camp.name);
      var gr = abReq_('/ncc/adgroups', 'GET', 'nccCampaignId=' + encodeURIComponent(rec.cid), '', keys);
      var grp = null;
      if (gr.code >= 200 && gr.code < 300 && gr.json) {
        (gr.json || []).forEach(function (g) { if (String(g.nccAdgroupId) === String(rec.gid)) grp = g; });
      }
      if (!grp && !rec.gid) grp = (gr.json || [])[0] || null;
      if (!grp) out.error = 'no_group';
      else {
        var r = abEvolveGroup_(camp, grp, keys, false, rec.bid);
        out = r;
        out.nick = rec.u;
        out.ok = !!r.ok;
      }
    }
  }
  var txt = out.error ? ('오류 ' + out.error) : (out.log.length ? out.log.join(' · ') : '변경 없음');
  rec.lastRunAt = now;
  rec.lastLog = txt.slice(0, 300);
  rec.runs = (+rec.runs || 0) + 1;
  abPut_(rec);
  abLogRow_(rec, out, txt, now);
  return out;
}

function abLogRow_(rec, r, txt, now) {
  try {
    var ss = sheet_().getParent();
    var sh = ss.getSheetByName(AB_LOG_SHEET);
    if (!sh) {
      sh = ss.insertSheet(AB_LOG_SHEET);
      sh.appendRow(['일시', '회원', '캠페인', '광고그룹', '우성 소재', '열성 OFF', '등록한 변이', '결과']);
      sh.setFrozenRows(1);
    }
    sh.appendRow([
      now, String(rec.u || ''), String(r.campaign || ''), String(r.group || ''),
      String(r.dom || ''), (r.off || []).join(' / '), String(r.reg || ''), String(txt).slice(0, 500)
    ]);
  } catch (e) { }
}

/* ── 매일 1회 (트리거) ───────────────────────────────────────────────────── */
function abAutoEvolveDaily() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return [];
  var out = [];
  try {
    var idx = abIdxList_();
    for (var i = 0; i < idx.length; i++) {
      var rec = abGet_(idx[i]);
      if (!rec || String(rec.on) !== '1') continue;
      try { out.push(abRunRec_(rec)); }
      catch (e) {
        rec.lastRunAt = Utilities.formatDate(new Date(), (typeof TZ !== 'undefined' ? TZ : 'Asia/Seoul'), "yyyy-MM-dd'T'HH:mm:ss'+09:00'");
        rec.lastLog = ('오류 ' + String(e)).slice(0, 300);
        abPut_(rec);
        out.push({ nick: rec.u, cid: rec.cid, gid: rec.gid, ok: false, error: String(e) });
      }
    }
    try { Logger.log('abAutoEvolveDaily ' + JSON.stringify(out).slice(0, 2000)); } catch (e5) { }
  } finally {
    try { lock.releaseLock(); } catch (e6) { }
  }
  return out;
}

/* ── 사이트에서 부르는 등록/해제/상태 ────────────────────────────────────── */
function abSet_(p) {
  var auth = abAuth_(p);
  if (!auth.ok) return auth;
  var on = String(p.on == null ? '1' : p.on) === '1' ? '1' : '0';
  var cid = String(p.cid || '').trim();
  var gid = String(p.gid || '').trim();
  if (!cid) return { ok: false, error: 'no_campaign' };

  var found = abFindKey_(p);
  var nick = String(p.user || (found && found.rec && found.rec.nick) || '').trim();
  if (!nick) return { ok: false, error: 'need_user' };
  if (!found) return { ok: false, error: 'no_key' };

  var rec = abGet_(abId_(nick, cid, gid)) || {};
  var campName = String(rec.campaign || '');

  /* 켤 때는 실제 네이버에서 '[AB진화]' 캠페인이 맞는지 확인한다 */
  if (on === '1') {
    var keys = abKeysOf_(found.key);
    if (!keys) return { ok: false, error: 'no_key' };
    var cr = abReq_('/ncc/campaigns', 'GET', '', '', keys);
    if (cr.code < 200 || cr.code >= 300 || !cr.json) return { ok: false, error: 'read_fail', code: cr.code };
    var camp = null;
    (cr.json || []).forEach(function (c) { if (String(c.nccCampaignId) === cid) camp = c; });
    if (!camp) return { ok: false, error: 'no_campaign' };
    campName = String(camp.name || '');
    if (campName.indexOf(AB_TAG) < 0) return { ok: false, error: 'not_ab', campaign: campName };
  }

  rec.id = abId_(nick, cid, gid);
  rec.u = nick;
  rec.i = String(p.ig || '');
  rec.key = String(found.key);
  rec.cid = cid;
  rec.gid = gid;
  rec.on = on;
  rec.campaign = campName;
  rec.bid = Math.floor(+p.bid || 0) || (rec.bid || 0);
  rec.at = Utilities.formatDate(new Date(), (typeof TZ !== 'undefined' ? TZ : 'Asia/Seoul'), "yyyy-MM-dd'T'HH:mm:ss'+09:00'");
  abPut_(rec);

  return {
    ok: true, on: rec.on, cid: cid, gid: gid, campaign: campName,
    lastRunAt: String(rec.lastRunAt || ''), lastLog: String(rec.lastLog || ''),
    trigger: abTriggerCount_(), runs: +rec.runs || 0
  };
}

function abStatus_(p) {
  var auth = abAuth_(p);
  if (!auth.ok) return auth;
  var found = abFindKey_(p);
  var nick = String(p.user || (found && found.rec && found.rec.nick) || '').trim();
  if (!nick) return { ok: false, error: 'need_user' };
  var cid = String(p.cid || '').trim();
  var gid = String(p.gid || '').trim();

  var hit = null, list = [];
  abIdxList_().forEach(function (id) {
    var r = abGet_(id);
    if (!r) return;
    if (String(r.u) !== nick) return;
    list.push({ cid: r.cid, gid: r.gid, on: r.on, lastRunAt: r.lastRunAt || '', lastLog: r.lastLog || '', campaign: r.campaign || '' });
    if (gid && String(r.gid) === gid) hit = r;
    else if (!hit && cid && !gid && String(r.cid) === cid) hit = r;
  });
  if (!hit && cid && !gid) hit = null;

  return {
    ok: true,
    on: hit ? String(hit.on) : '0',
    cid: cid, gid: gid,
    campaign: hit ? String(hit.campaign || '') : '',
    lastRunAt: hit ? String(hit.lastRunAt || '') : '',
    lastLog: hit ? String(hit.lastLog || '') : '',
    runs: hit ? (+hit.runs || 0) : 0,
    registered: !!hit,
    trigger: abTriggerCount_(),
    all: list
  };
}

function abList_() {
  var out = [];
  abIdxList_().forEach(function (id) {
    var r = abGet_(id);
    if (r) out.push({ nick: r.u, cid: r.cid, gid: r.gid, on: r.on, campaign: r.campaign || '', lastRunAt: r.lastRunAt || '', lastLog: r.lastLog || '', runs: r.runs || 0 });
  });
  return out;
}

/* ── 운영센터/검증용 (pw=0423) ───────────────────────────────────────────── */
function abProbe_(p) {
  var found = abFindKey_(p);
  if (!found) return { ok: false, error: 'no_key' };
  var keys = abKeysOf_(found.key);
  if (!keys) return { ok: false, error: 'no_key' };
  var cid = String(p.cid || '').trim(), gid = String(p.gid || '').trim();
  var cr = abReq_('/ncc/campaigns', 'GET', '', '', keys);
  if (cr.code < 200 || cr.code >= 300 || !cr.json) return { ok: false, error: 'read_fail', code: cr.code };
  var camp = null;
  (cr.json || []).forEach(function (c) { if (String(c.nccCampaignId) === cid) camp = c; });
  if (!camp) return { ok: false, error: 'no_campaign' };
  var gr = abReq_('/ncc/adgroups', 'GET', 'nccCampaignId=' + encodeURIComponent(cid), '', keys);
  var grp = null;
  (gr.json || []).forEach(function (g) { if (String(g.nccAdgroupId) === gid) grp = g; });
  if (!grp) return { ok: false, error: 'no_group', campaign: String(camp.name) };
  var r = abEvolveGroup_(camp, grp, keys, true, 0);
  r.campaignName = String(camp.name || '');
  r.campaignLock = !!camp.userLock;
  r.groupLock = !!grp.userLock;
  r.bid = +grp.bidAmt || 0;
  return r;
}

function abRun_(p) {
  var found = abFindKey_(p);
  if (!found) return { ok: false, error: 'no_key' };
  var keys = abKeysOf_(found.key);
  if (!keys) return { ok: false, error: 'no_key' };
  var cid = String(p.cid || '').trim(), gid = String(p.gid || '').trim();
  var cr = abReq_('/ncc/campaigns', 'GET', '', '', keys);
  if (cr.code < 200 || cr.code >= 300 || !cr.json) return { ok: false, error: 'read_fail', code: cr.code };
  var camp = null;
  (cr.json || []).forEach(function (c) { if (String(c.nccCampaignId) === cid) camp = c; });
  if (!camp) return { ok: false, error: 'no_campaign' };
  if (String(camp.name || '').indexOf(AB_TAG) < 0) return { ok: false, error: 'not_ab', campaign: String(camp.name) };
  var gr = abReq_('/ncc/adgroups', 'GET', 'nccCampaignId=' + encodeURIComponent(cid), '', keys);
  var grp = null;
  (gr.json || []).forEach(function (g) { if (String(g.nccAdgroupId) === gid) grp = g; });
  if (!grp) return { ok: false, error: 'no_group' };
  var r = abEvolveGroup_(camp, grp, keys, false, p.bid);
  abLogRow_({ u: String(p.user || found.rec.nick || ''), cid: cid, gid: gid }, r, r.error ? ('오류 ' + r.error) : (r.log.join(' · ') || '변경 없음'),
    Utilities.formatDate(new Date(), (typeof TZ !== 'undefined' ? TZ : 'Asia/Seoul'), "yyyy-MM-dd'T'HH:mm:ss'+09:00'"));
  return r;
}

/* ── 매일 09:00 트리거 설치 (없을 때만) ─────────────────────────────────── */
function abSetup_() {
  var have = abTriggerCount_();
  if (have > 0) return { ok: true, trigger: have, created: false };
  ScriptApp.newTrigger('abAutoEvolveDaily').timeBased().atHour(9).nearMinute(5).everyDays(1).create();
  return { ok: true, trigger: abTriggerCount_(), created: true };
}
