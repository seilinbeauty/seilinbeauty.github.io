/* ============================================================================
   abauto.gs (2026-12-03 · 커비) — [AB진화] 캠페인 6시간마다 자동 CTR 진화 (v46)

   목적
     피클 크레딧 없이 6시간마다, 이름에 '[AB진화]' 가 들어간 캠페인만 골라
     클릭률(CTR) 기준으로 소재를 진화시킨다. 기존 본 캠페인
     ('세이린뷰티', '세이린 파워링크' 등)과 그 소재는 절대 건드리지 않는다.

   판정 엔진 (수리통계)
     1) Jeffreys 사전분포 Beta(0.5,0.5) 베이지안 사후비교
        - lgamma(Lanczos g=7) + 정규화 불완전 베타(연속분수)
        - 코사인 변환 + 사후 평균±3sd 분할 + 적응 심슨(초기 48구간 · 허용오차 1e-11)
        - P(우성 CTR > 소재 CTR), 기대손실 E[max(θ우성-θi,0)]
     2) Wilson 95% 신뢰구간
     3) 합동 단측 Z검정 p-value + Bonferroni/Holm 다중비교 보정 α_adj = 0.05/(k-1)
     4) 신생 소재 보호(노출 < 50 절대 OFF 금지), 클릭 0건(노출 >= 150) 우선 교체,
        접전은 최대 500회까지 보류
     5) 노출 부스터 — 그룹 ON 인데 노출이 극히 낮으면 입찰가 +10~20원(상한 내)
     6) AI 변이 — 교차 2개 + 돌연변이 1개
     7) 클릭률 상승 사례 자동 수집(AB성공사례 시트) → 다음 세대 AI 프롬프트에 자동 주입

   v46 추가 (2026-12-03)
     · 창고 시트 'AB성공사례' — 승리소재/패배소재 ID 쌍당 1행만 기록
       조건: 패배확률 >= 95% 또는 노출 100회↑에서 우성 CTR 1.3배↑ (우성 노출 100회↑)
     · mode=ab_auto_cases  최근·상승폭 상위 사례 → 문구·CTR·상승폭·핵심요인만 (회원·키 제외)
     · AI 프롬프트에 "실제로 클릭률이 올랐던 검증 사례" 자동 포함
     · 플레이스 대행 실전 규칙 — 홍보문구 5~16자 내외, 추상적 자기자랑 대신 구체적 조건·팩트

   연결 (Code.gs doGet·doPost 맨 앞)
     if (mz.indexOf('ab_') === 0) return ab_(e);

   모드
     mode=ab_auto_set      user, ig, pin, cid, gid, on(1|0), bid
     mode=ab_auto_status   user, ig, pin, cid, gid
     mode=ab_auto_probe    pw=0423, user, cid, gid   (읽기만 · 판정 미리보기)
     mode=ab_auto_run      pw=0423, user, cid, gid   (지금 1회 실행)
     mode=ab_auto_list     pw=0423                   (등록 현황)
     mode=ab_auto_setup    pw=0423                   (6시간 트리거 설치)
     mode=ab_auto_cases    user, pin, n               (수집된 클릭률 상승 사례 · 회원 본인 것)
     mode=ab_auto_case_scan pw=0423, user, cid, gid    (읽기 전용 판정 후 사례만 수집)

   6시간 트리거 함수
     abAutoEvolve6h()   (abAutoEvolveDaily 는 호환용 별칭)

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
var AB_CASE_SHEET = 'AB성공사례';
var AB_CASE_HEAD = ['기록시각', '회원', '업종·목적', '캠페인', '승리소재', '패배소재', '승리CTR', '패배CTR', '상승폭', '핵심요인(단어·각도)'];
var AB_CASE_SEEN = 'abcase_seen';   /* 중복 방지 — 승리ID>패배ID 목록 */
var AB_CASE_TOP = 8;                /* 조회 기본 건수 */
var AB_CASE_PROMPT = 3;             /* AI 프롬프트에 넣는 건수 */
var AB_CASE_MIN_IMP = 100;          /* CTR 우위 1.3배 규칙의 최소 노출 */
var AB_CASE_MULT = 1.3;             /* 우성 CTR 이 열성의 1.3배 이상이면 확정 */
var AB_F = '["impCnt","clkCnt","salesAmt","ctr","cpc"]';

/* ── 판정 파라미터 ───────────────────────────────────────────────────────── */
var AB_PRIOR = 0.5;      /* Jeffreys 사전분포 Beta(0.5,0.5) */
var AB_SIMPSON = 48;     /* 초기 심슨 구간 수(적응 분할의 시작값) */
var AB_EPS = 1e-11;      /* 적응 심슨 허용오차 */
var AB_DEPTH = 22;       /* 최대 재귀 깊이 */
var AB_ALPHA = 0.05;     /* 1종 오류 */
var AB_SIG = 0.95;       /* 베이지안 패배 확률 임계 */
var AB_EL_MIN = 0.001;   /* 기대손실 임계 (CTR 0.1%p) */
var AB_PROTECT = 50;     /* 신생 소재 보호 — 이 노출 미만은 절대 OFF 금지 */
var AB_SAMPLE_LO = 100;  /* 조기 판정 최소 노출 */
var AB_ZERO_IMP = 150;   /* 무반응(클릭 0) 교체 노출 */
var AB_HOLD_MAX = 500;   /* 접전 시 최대 보류 노출 */
var AB_BID_CAP = 200;    /* 부스터 기본 입찰 상한(원) */
var AB_LOW_Y = 5;        /* 어제 노출이 이 값 미만이면 저노출 */
var AB_LOW_7 = 40;       /* 7일 노출이 이 값 미만이면 저노출 */
var AB_RISK = ['할인', '무료', '이벤트', '쿠폰', '증정', '선착순', '1위', '최저', '최고', '보장', '도보', '부작용'];
/* 성공사례 핵심요인 추출용 설득 각도 사전 */
var AB_ANGLE = [
  ['구체성', ['일', '일차', '시간', '분', '회', '단계', '완성', '배', '개월']],
  ['결과·유지력', ['유지', '지속', '오래', '자연', '결과', '볼륨', '컬', '노글루']],
  ['편의·예약', ['예약', '당일', '바로', '간편', '편한', '맞춤', '1:1', '원데이']],
  ['사회적 증거', ['후기', '소문', '재방문', '인기', '많이', '전문숍', '연예인']],
  ['손실회피', ['놓치', '미루', '지금', '마감', '아까']],
  ['희소성', ['한정', '선착', '자리', '오늘만']],
  ['권위', ['전문', '자격', '학원', '협회', '수상', '교육']],
  ['혜택', ['할인', '무료', '이벤트', '쿠폰', '증정']],
  ['지역', ['역', '동', '구', '도보']]
];

/* ── 라우터 ───────────────────────────────────────────────────────────────── */
function ab_(e) {
  var p = (typeof params_ === 'function') ? params_(e) : ((e && e.parameter) || {});
  var mode = String(p.mode || '');
  if (mode === 'ab_auto_set') return json_(abSet_(p));
  if (mode === 'ab_auto_status') return json_(abStatus_(p));
  if (mode === 'ab_auto_cases') return json_(abCasesApi_(p));
  if (String(p.pw || '') !== AB_PW) return json_({ ok: false, error: 'unauthorized' });
  if (mode === 'ab_auto_probe') return json_(abProbe_(p, false));
  if (mode === 'ab_auto_case_scan') return json_(abProbe_(p, true));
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
      var h = t.getHandlerFunction();
      return h === 'abAutoEvolve6h' || h === 'abAutoEvolveDaily';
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

/* ── 소재 수집 ─────────────────────────────────────────────────────────────── */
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

/* ============================================================================
   수리통계 엔진 — 순수 JS, 외부 라이브러리 없음
   ============================================================================ */

/* lgamma — Lanczos g=7, n=9 (오차 ~1e-15) */
var AB_LANCZOS = [676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012,
  9.9843695780195716e-6, 1.5056327351493116e-7];

function abLgamma_(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - abLgamma_(1 - x);
  x -= 1;
  var a = 0.99999999999980993, t = x + 7.5;
  for (var i = 0; i < 8; i++) a += AB_LANCZOS[i] / (x + i + 1);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function abLnBeta_(a, b) { return abLgamma_(a) + abLgamma_(b) - abLgamma_(a + b); }

/* 정규화 불완전 베타 I_x(a,b) — 연속분수(Lentz) */
function abBetacf_(a, b, x) {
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

function abIbeta_(a, b, x) {
  if (!(x > 0)) return 0;
  if (x >= 1) return 1;
  var bt = Math.exp(abLgamma_(a + b) - abLgamma_(a) - abLgamma_(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return bt * abBetacf_(a, b, x) / a;
  return 1 - bt * abBetacf_(b, a, 1 - x) / b;
}

/* 사후분포 Beta(k+0.5, n-k+0.5) */
function abPost_(k, n) {
  k = Math.max(0, +k || 0);
  n = Math.max(k, +n || 0);
  var a = k + AB_PRIOR, b = (n - k) + AB_PRIOR;
  return { a: a, b: b, k: k, n: n, lnB: abLnBeta_(a, b), mean: a / (a + b) };
}

function abBetaPdf_(x, p) {
  if (!(x > 0) || !(x < 1)) return 0;
  return Math.exp((p.a - 1) * Math.log(x) + (p.b - 1) * Math.log(1 - x) - p.lnB);
}

/* 사후비교: P(θbest > θchal), 기대손실 E[max(θbest-θchal,0)]
   x = (1-cos(πu))/2 코사인 변환으로 양 끝 밀집·특이점 제거 후,
   두 사후분포의 평균±3sd 를 분할점으로 나눈 적응 심슨(허용오차 1e-11). */
function abSimp_(f, a, b, fa, fm, fb) { return (b - a) / 6 * (fa + 4 * fm + fb); }
function abAdapt_(f, a, b, eps, whole, fa, fm, fb, depth) {
  var m = (a + b) / 2, lm = (a + m) / 2, rm = (m + b) / 2;
  var flm = f(lm), frm = f(rm);
  var left = abSimp_(f, a, m, fa, flm, fm), right = abSimp_(f, m, b, fm, frm, fb);
  if (depth <= 0 || Math.abs(left + right - whole) <= 15 * eps) {
    return left + right + (left + right - whole) / 15;
  }
  return abAdapt_(f, a, m, eps / 2, left, fa, flm, fm, depth - 1) +
         abAdapt_(f, m, b, eps / 2, right, fm, frm, fb, depth - 1);
}
function abUof_(x) {
  x = Math.min(1, Math.max(0, x));
  return Math.acos(1 - 2 * x) / Math.PI;
}
function abCrit_(pb, pc) {
  var pts = [0, 0.5, 1], ps = [pb, pc];
  for (var i = 0; i < 2; i++) {
    var p = ps[i], a = p.a, b = p.b, mean = a / (a + b);
    var sd = Math.sqrt(a * b / ((a + b) * (a + b) * (a + b + 1)));
    var ks = [-3, -1, 0, 1, 3];
    for (var j = 0; j < ks.length; j++) pts.push(abUof_(mean + ks[j] * sd));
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
function abCompare_(best, chal) {
  var pb = abPost_(best.clk, best.imp);
  var pc = abPost_(chal.clk, chal.imp);
  var pts = abCrit_(pb, pc);
  function px(u) { return (1 - Math.cos(Math.PI * u)) / 2; }
  function jac(u) { return (Math.PI / 2) * Math.sin(Math.PI * u); }
  var fP = function (u) {
    var x = px(u);
    return abBetaPdf_(x, pb) * abIbeta_(pc.a, pc.b, x) * jac(u);
  };
  var fL = function (u) {
    var x = px(u);
    var Fc = abIbeta_(pc.a, pc.b, x);
    var Gc = pc.mean * abIbeta_(pc.a + 1, pc.b, x);
    var el = x * Fc - Gc;
    if (el < 0) el = 0;
    return abBetaPdf_(x, pb) * el * jac(u);
  };
  function run(f) {
    var tot = 0;
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      var fa = f(a), fm = f((a + b) / 2), fb = f(b);
      tot += abAdapt_(f, a, b, AB_EPS, abSimp_(f, a, b, fa, fm, fb), fa, fm, fb, AB_DEPTH);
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
function abWilson_(k, n, z) {
  z = z || 1.959963984540054;
  k = Math.max(0, +k || 0);
  n = Math.max(0, +n || 0);
  if (!n) return { lo: 0, hi: 0 };
  var p = k / n;
  var d = 1 + z * z / n;
  var c = p + z * z / (2 * n);
  var s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return { lo: Math.max(0, (c - s) / d), hi: Math.min(1, (c + s) / d) };
}

/* erfc — Numerical Recipes (상대오차 < 1.2e-7) */
function abErfc_(x) {
  var z = Math.abs(x), t = 1 / (1 + 0.5 * z);
  var ans = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
      t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? ans : 2 - ans;
}

function abNormSf_(z) { return 0.5 * abErfc_(z / Math.SQRT2); }

/* 합동(pooled) 단측 Z검정 — H1: CTR_best > CTR_i, p-value */
function abZP_(kb, nb, ki, ni) {
  kb = +kb || 0; nb = +nb || 0; ki = +ki || 0; ni = +ni || 0;
  if (!nb || !ni) return 1;
  var p = (kb + ki) / (nb + ni);
  var se = Math.sqrt(p * (1 - p) * (1 / nb + 1 / ni));
  if (!(se > 0)) return 1;
  return abNormSf_((kb / nb - ki / ni) / se);
}

function abPct_(v, d) { d = (d == null ? 2 : d); return (Math.round((+v || 0) * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
function abFmtP_(p) { return (+p < 0.0001) ? '<0.0001' : String(Math.round(+p * 10000) / 10000); }

/* ── 판정 ─────────────────────────────────────────────────────────────────
   우성 = 노출 100회↑ 중 CTR 최고(동률이면 CPC 낮은 쪽).
   열성 = 아래 3가지 중 하나.
     ① 무반응 교체: 노출 >= 150 이고 클릭 0 (우성 클릭 >= 3)
     ② 조기 확정  : 노출 >= 100 · p < α_adj(Bonferroni) · 패배확률 >= 95% · 기대손실 >= 0.1%p
     ③ 500회 확정 : 접전으로 보류해 왔는데 500회에서 CTR 70% 미만 또는 CPC 1.4배 초과
   신생 소재(노출 < 50)는 절대 끄지 않는다. */
function abModel_(rows) {
  var judged = rows.filter(function (r) { return r.imp >= 1; });
  var cand = judged.filter(function (r) { return r.imp >= AB_SAMPLE_LO; });
  var pool = (cand.length ? cand : judged).slice().sort(function (x, y) {
    return (y.ctr - x.ctr) || (x.cpc - y.cpc);
  });
  var dom = pool[0] || null;

  var rivals = dom ? rows.filter(function (r) { return r.id !== dom.id; }) : [];
  var m = rivals.length;
  var alphaAdj = AB_ALPHA / Math.max(1, m);

  rows.forEach(function (r) {
    r.ci = abWilson_(r.clk, r.imp);
    r.protect = r.imp < AB_PROTECT;
    r.zero = (r.imp >= AB_ZERO_IMP && r.clk === 0);
    r.pLose = 0; r.pv = 1; r.el = 0; r.sig = false;
    r.offReady = false; r.why = '';
    if (dom && r.id !== dom.id && r.imp > 0) {
      var c = abCompare_(dom, r);
      r.pLose = c.p;
      r.el = c.el;
      r.pv = abZP_(dom.clk, dom.imp, r.clk, r.imp);
      r.sig = (r.pv < alphaAdj);
    }
  });

  var losers = [], holds = [], watch = [];
  if (dom) {
    dom.offReady = false;
    dom.why = '우성 · 기준 (패배확률 0%)';
    dom.pLose = 0; dom.pv = 0; dom.el = 0;
    rivals.forEach(function (r) {
      if (r.lock) { r.why = '이미 OFF'; return; }
      if (r.zero) {
        if (dom.clk >= 3) {
          r.offReady = true;
          r.why = '무반응 교체 · 노출 ' + r.imp + '회 클릭 0';
          losers.push(r);
        } else {
          r.why = '무반응 후보 · 우성 클릭이 3건 미만이라 대기';
          watch.push(r);
        }
        return;
      }
      if (r.protect) { r.why = '신생 보호 · 노출 ' + r.imp + '회 (<' + AB_PROTECT + ')'; holds.push(r); return; }
      if (r.imp >= AB_SAMPLE_LO && dom.imp >= AB_SAMPLE_LO && r.sig && r.pLose >= AB_SIG && r.el >= AB_EL_MIN) {
        r.offReady = true;
        r.why = '조기 확정 · 패배 ' + Math.round(r.pLose * 1000) / 10 + '% · p ' + abFmtP_(r.pv) + ' < α ' + (Math.round(alphaAdj * 10000) / 10000) + ' · 기대손실 ' + abPct_(r.el * 100) + '%p';
        losers.push(r);
        return;
      }
      if (r.imp >= AB_HOLD_MAX) {
        if (r.ctr < dom.ctr * 0.7 || (dom.cpc > 0 && r.cpc > dom.cpc * 1.4)) {
          r.offReady = true;
          r.why = '500회 확정 · CTR ' + abPct_(r.ctr) + '% (우성 ' + abPct_(dom.ctr) + '%)';
          losers.push(r);
        } else {
          r.why = '접전 · 500회 판정 종료 (비슷함)';
          holds.push(r);
        }
        return;
      }
      r.why = '접전 · 보류 (노출 ' + r.imp + '/' + AB_HOLD_MAX + ')';
      watch.push(r);
    });
    losers.sort(function (x, y) { return (x.ctr - y.ctr) || (y.pLose - x.pLose); });
  }

  return {
    dom: dom,
    losers: losers,
    holds: holds,
    watch: watch,
    alphaAdj: alphaAdj,
    comparisons: m,
    active: rows.filter(function (r) { return !r.lock; }).length,
    judged: judged.length
  };
}

/* ============================================================================
   AB성공사례 — 통계적으로 확정된 우성·열성 대결을 1행씩 자동 수집
   ============================================================================ */
function abStamp_() {
  return Utilities.formatDate(new Date(), (typeof TZ !== 'undefined' ? TZ : 'Asia/Seoul'), "yyyy-MM-dd'T'HH:mm:ss'+09:00'");
}

function abCaseSheet_(create) {
  var ss = null, sh = null;
  try { ss = sheet_().getParent(); sh = ss.getSheetByName(AB_CASE_SHEET); } catch (e) { return null; }
  if (!sh && create) {
    try {
      sh = ss.insertSheet(AB_CASE_SHEET);
      sh.getRange(1, 1, 1, AB_CASE_HEAD.length).setValues([AB_CASE_HEAD]);
      sh.setFrozenRows(1);
      sh.setColumnWidth(1, 150);
      sh.setColumnWidth(5, 300);
      sh.setColumnWidth(6, 300);
      sh.setColumnWidth(10, 200);
    } catch (e2) { return null; }
  }
  return sh;
}

function abCaseSeen_() {
  try {
    var v = JSON.parse(abProps_().getProperty(AB_CASE_SEEN) || '[]');
    return (v && v.length !== undefined) ? v : [];
  } catch (e) { return []; }
}

function abCaseKey_(winId, loseId) { return String(winId) + '>' + String(loseId); }

/* 시트에 적는 소재 문구 — 파워링크는 제목/설명, 플레이스는 홍보문구 */
function abCaseTxt_(r) {
  var h = String((r && r.head) || '').trim();
  var d = String((r && r.desc) || '').trim();
  if (h && d && h !== d) return abClip_(h + ' / ' + d, 90);
  return abClip_(h || d || ('소재 ' + String((r && r.id) || '').slice(-6)), 90);
}

function abCaseNum_(v) { return (Math.round((+v || 0) * 100) / 100).toFixed(2); }
function abNumOf_(s) { var m = String(s == null ? '' : s).match(/-?\d+(\.\d+)?/); return m ? +m[0] : 0; }

function abCaseWords_(t) {
  return String(t || '').replace(/[^0-9A-Za-z가-힣]+/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 2; });
}

function abAngles_(t) {
  var out = [], s = String(t || '');
  for (var i = 0; i < AB_ANGLE.length; i++) {
    var kws = AB_ANGLE[i][1];
    for (var j = 0; j < kws.length; j++) {
      if (s.indexOf(kws[j]) >= 0) { out.push(AB_ANGLE[i][0]); break; }
    }
  }
  return out;
}

/* 핵심요인 — 승리 문구에만 있는 단어 + 승리 문구에만 있는 각도 */
function abCaseFactor_(wTxt, lTxt) {
  var w = abCaseWords_(wTxt), l = abCaseWords_(lTxt), seen = {}, pick = [];
  l.forEach(function (x) { seen[x] = 1; });
  w.forEach(function (x) {
    if (!seen[x] && pick.indexOf(x) < 0 && !/^(그리고|까지|부터|에서|으로|하고|있는|하는)$/.test(x)) pick.push(x);
  });
  var wa = abAngles_(wTxt), la = abAngles_(lTxt);
  var only = wa.filter(function (a) { return la.indexOf(a) < 0; });
  var ang = (only.length ? only : wa).slice(0, 2);
  var parts = [];
  if (pick.length) parts.push('단어 ' + pick.slice(0, 3).join('·'));
  if (ang.length) parts.push('각도 ' + ang.join('·'));
  return abClip_(parts.join(' / ') || '같은 단어 · 구조만 다름', 60);
}

function abPurpose_(camp, grp) {
  var t = String((camp && camp.name) || '') + ' ' + String((grp && grp.name) || '');
  if (/(수강|학원|아카데미|창업|교육|원데이|클래스|자격|수료)/.test(t)) return '아카데미 수강·창업';
  if (/(플레이스|매장|시술|예약|샵)/.test(t)) return '매장 시술 예약';
  return abClip_(String((camp && camp.name) || '광고'), 24);
}

/* 승리ID>패배ID 중복이면 쓰지 않는다 — 성공 시 true */
function abCaseAdd_(nick, camp, grp, win, lose) {
  if (!win || !lose || !win.id || !lose.id) return false;
  var key = abCaseKey_(win.id, lose.id);
  var seen = abCaseSeen_();
  if (seen.indexOf(key) >= 0) return false;
  var sh = abCaseSheet_(true);
  if (!sh) return false;
  var wTxt = abCaseTxt_(win), lTxt = abCaseTxt_(lose);
  var wc = Math.round((+win.ctr || 0) * 100) / 100, lc = Math.round((+lose.ctr || 0) * 100) / 100;
  var rise = Math.round((wc - lc) * 100) / 100;
  var mult = lc > 0 ? Math.round((wc / lc) * 100) / 100 : 0;
  sh.appendRow([
    abStamp_(), String(nick || ''), abPurpose_(camp, grp), String((camp && camp.name) || ''),
    wTxt, lTxt, abCaseNum_(wc), abCaseNum_(lc),
    /* '+' 로 시작하면 Google Sheets 가 수식으로 읽어 #ERROR! 가 되므로 기호를 붙이지 않는다 */
    abCaseNum_(rise) + '%p' + (mult ? ' (×' + mult + ')' : ''),
    abCaseFactor_(wTxt, lTxt)
  ]);
  seen.push(key);
  if (seen.length > 800) seen = seen.slice(seen.length - 800);
  try { abProps_().setProperty(AB_CASE_SEEN, JSON.stringify(seen)); } catch (e) { }
  return true;
}

/* 수집 조건 — 패배확률 >= 95% 또는 노출 100회↑에서 우성 CTR 1.3배↑ (우성 노출 100회↑) */
function abCaseCollect_(m, rows, camp, grp, nick) {
  var out = [];
  if (!m || !m.dom) return out;
  var dom = m.dom;
  if (dom.imp < AB_SAMPLE_LO || !(dom.ctr > 0)) return out;
  (rows || []).forEach(function (r) {
    if (r.id === dom.id || !(r.imp > 0)) return;
    if (r.imp < AB_PROTECT) return;
    if (!(r.ctr < dom.ctr)) return;
    var stat = (r.pLose >= AB_SIG) || (r.imp >= AB_CASE_MIN_IMP && dom.ctr >= r.ctr * AB_CASE_MULT);
    if (!stat) return;
    if (abCaseAdd_(nick, camp, grp, dom, r)) out.push(abCaseKey_(dom.id, r.id));
  });
  return out;
}

/* 조회 — 상승폭 큰 순. 회원 이름·키는 밖으로 내보내지 않는다 */
function abCases_(limit, nick) {
  var sh = abCaseSheet_(false);
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, AB_CASE_HEAD.length).getValues();
  var out = [];
  vals.forEach(function (r) {
    var win = String(r[4] || ''), lose = String(r[5] || '');
    if (!win && !lose) return;
    if (nick && String(r[1] || '') !== nick) return;
    out.push({
      at: String(r[0] || ''), purpose: String(r[2] || ''), campaign: String(r[3] || ''),
      win: win, lose: lose, winCtr: +r[6] || 0, loseCtr: +r[7] || 0,
      rise: abNumOf_(r[8]), factor: String(r[9] || '')
    });
  });
  out.sort(function (a, b) { return (b.rise - a.rise) || (String(b.at) < String(a.at) ? -1 : 1); });
  var lim = Math.max(1, Math.min(50, +limit || AB_CASE_TOP));
  return out.slice(0, lim).map(function (c) {
    var at = c.at.length >= 16 ? c.at.slice(5, 16).replace('T', ' ') : c.at;
    return {
      at: at, purpose: c.purpose, campaign: c.campaign, win: c.win, lose: c.lose,
      winCtr: c.winCtr, loseCtr: c.loseCtr, rise: c.rise,
      mult: c.loseCtr > 0 ? Math.round((c.winCtr / c.loseCtr) * 100) / 100 : 0,
      factor: c.factor
    };
  });
}

function abCasesTop_(n, nick) { return abCases_(n, nick); }

function abCasesApi_(p) {
  var nick = '';
  var admin = String(p.pw || '') === AB_PW;
  if (admin) nick = String(p.user || '').trim();
  else {
    var auth = abAuth_(p);
    if (!auth.ok) return { ok: false, error: (auth.error || 'need_login') };
    var found = abFindKey_(p);
    nick = String(p.user || (found && found.rec && found.rec.nick) || '').trim();
    if (!nick) return { ok: false, error: 'need_user' };
  }
  var n = +p.n || AB_CASE_TOP;
  var list = abCases_(n, nick);
  return { ok: true, cases: list, count: list.length, sheet: AB_CASE_SHEET };
}

/* ── AI 변이 (교차 2 + 돌연변이 1) ─────────────────────────────────────────── */
function abRisk_(text, base) {
  var out = [], t = String(text || ''), b = String(base || '');
  AB_RISK.forEach(function (w) { if (t.indexOf(w) >= 0 && b.indexOf(w) < 0) out.push(w); });
  (t.match(/\d+/g) || []).forEach(function (n) { if (b.indexOf(n) < 0 && out.indexOf(n) < 0) out.push(n); });
  return out;
}

function abPrompt_(camp, grp, dom, isPlace, cases) {
  var ref = dom || { head: '', desc: '', imp: 0, clk: 0, ctr: 0, cpc: 0 };
  var L = [];
  L.push('너는 네이버 검색광고 소재 카피라이터이자 유전 알고리즘 운영자다. 목표는 오직 클릭률(CTR)이다. 지금 1등 우성 소재의 CTR(' + (Math.round(ref.ctr * 100) / 100) + '%)보다 높은 CTR을 내는 다음 세대 변이 3개를 만든다.');
  L.push('[광고주 상황] 캠페인: ' + String((camp && camp.name) || '') + (isPlace ? '(플레이스)' : '(파워링크)') + ' · 광고그룹: ' + String((grp && grp.name) || ''));
  L.push('[우성 유전자 · 계승] 제목 "' + ref.head + '" / 설명 "' + ref.desc + '" — 노출 ' + ref.imp + ', 클릭 ' + ref.clk + ', CTR ' + (Math.round(ref.ctr * 100) / 100) + '%, CPC ' + Math.round(ref.cpc) + '원');
  if (cases && cases.length) {
    L.push('[실제로 클릭률이 올랐던 검증 사례] 이 계정에서 통계로 확정된 우성/열성 대결 기록이다. 이긴 문구가 무엇을 앞세웠는지(단어·각도·구조)만 참고한다. 문구를 그대로 베끼지 않는다. 숫자·혜택·가격은 이 사례에서 옮겨 쓰지 않는다(아래 사실 규칙 엄수).');
    var shown = 0, usedWin = {};
    for (var ci = 0; ci < cases.length && shown < AB_CASE_PROMPT; ci++) {
      var c = cases[ci];
      var wk = abClip_(c.win, 40);
      if (usedWin[wk]) continue;
      usedWin[wk] = 1; shown++;
      L.push('· 우성 "' + abClip_(c.win, 60) + '" CTR ' + c.winCtr + '% vs 열성 "' + abClip_(c.lose, 60) + '" CTR ' + c.loseCtr + '% (상승폭 +' + c.rise + '%p) · 핵심요인 ' + abClip_(c.factor, 50));
    }
  }
  L.push((isPlace ? '규칙: 홍보문구 5~16자 내외(공백 포함, 최대 30자). 길어지면 잘리거나 등록이 거절된다. 짧고 선명한 한 문장으로 쓴다.' : '규칙: 제목 15자 이내, 설명 30자 이내(공백 포함).'));
  if (isPlace) {
    L.push('플레이스 대행 실전 규칙: "최고"·"1위"·"완벽" 같은 추상적 자기자랑 대신, 손님의 결정 장벽을 바로 없애는 구체적 조건·팩트를 앞세운다. 좋은 예: "당일예약 가능", "1:1 맞춤 시술", "초보 가능", "역 도보 3분". 단, 좋은 예는 형식일 뿐이며 사실 여부는 아래 사실 규칙대로 우성 소재 원문·캠페인·광고그룹 이름에 있는 것만 쓴다. 없는 혜택·거리·할인을 지어내면 등록하지 않는다.');
  } else {
    L.push('파워링크 대행 실전 규칙: 제목·설명 모두 추상적 수식어(최고·완벽·최상)보다 클릭을 부르는 구체적 팩트(대상·방식·시간·결과·차별점)를 앞세운다. 숫자·기간·혜택은 아래 사실 규칙대로 원문에 있는 것만 쓴다.');
  }
  L.push('변이 1·2는 교차(Crossover): 우성 소재의 핵심 단어·표현·문장 구조를 계승하되, 제목의 첫 단어와 설명의 어순을 서로 다르게 재조합해 새 조합을 만든다. 우성 제목을 그대로 복사하지 않는다. 두 변이의 강조점은 각각 ①시술 결과·유지력 ②편의·예약 중 하나씩 맡는다.');
  L.push('변이 3은 돌연변이(Mutation): 우성에 없는 설득 각도를 하나 골라 완전히 다른 프레임으로 쓴다 — 손실회피(지금 미루면 놓치는 것), 사회적 증거(많이 찾음·재방문·후기), 희소성(자리·시간), 권위(전문가·자격) 중 택1. 단, 손실회피·희소성 표현이라도 원문에 없는 혜택·기간·인원·숫자를 절대 만들지 않는다.');
  L.push('사실 규칙: 가격·할인·무료·이벤트·쿠폰·증정·거리·역명·숫자(기간·인원·%)는 위 우성 소재 원문이나 캠페인·광고그룹 이름에 있는 것만 쓴다. 원문에 없으면 절대 쓰지 않는다. 새 사실을 만들지 않는다. 과장·최상급(최고·1위·100%·보장·부작용없) 금지, 이모지·따옴표 금지.');
  L.push('출력: 정확히 3줄. 1~2번째 줄은 "교차|제목|설명|후킹각도", 3번째 줄은 "돌연|제목|설명|후킹각도". 후킹각도는 8자 이내. 번호·머리말·설명문 금지.');
  return L.join('\n');
}

function abAi_(camp, grp, dom, isPlace, cases) {
  if (typeof aiGen_ !== 'function') return { ok: false, error: 'no_ai' };
  var out;
  try {
    out = aiGen_({ parameter: { prompt: abPrompt_(camp, grp, dom, isPlace, cases) } });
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
    var kind = '';
    var k0 = String(parts[0] || '').trim();
    if (/^(교차|돌연|변이|CROSS|MUT)/i.test(k0) && parts.length >= 3) {
      kind = /^돌연|^MUT/i.test(k0) ? '돌연' : '교차';
      parts = parts.slice(1);
    }
    var head = abClip_(parts[0], 15), desc = abClip_(parts[1], 30);
    if (!head || !desc) return;
    out.push({ kind: kind, head: head, desc: desc });
  });
  return out.slice(0, 3);
}

/* 등록 본문 — gh-pages-seilin/dia-ad.js 의 registerAd 와 같은 모양
   POST /ncc/ads 는 배열이 아니라 단일 소재 객체를 받는다(배열은 400 JSON parse error). */
function abAdBody_(gid, base, head, desc, isPlace) {
  if (isPlace) {
    var ad = { description: abClip_(desc || head, 30) };
    if (base && base.ad) {
      if (base.ad.images) ad.images = base.ad.images;
      if (base.ad.info) ad.info = base.ad.info;
    }
    return { nccAdgroupId: gid, type: 'LOCAL_AD', ad: ad, adAttr: {} };
  }
  var bp = (base && base.ad && base.ad.pc) || {}, bm = (base && base.ad && base.ad.mobile) || {};
  var link = bm.final || bp.final || 'https://m.place.naver.com/place/1216460388';
  var pc = { final: bp.final || link }, mo = { final: link };
  if (bp.display) pc.display = bp.display;
  if (bm.display) mo.display = bm.display;
  return {
    nccAdgroupId: gid,
    type: (base && base.type) || 'TEXT_45',
    ad: { headline: abClip_(head, 15), description: abClip_(desc, 45), pc: pc, mobile: mo },
    adAttr: {}
  };
}

/* ── 노출 부스터 ───────────────────────────────────────────────────────────
   그룹이 ON 인데 어제 노출 < 5 또는 7일 노출 < 40 이면 입찰가를 +10~20원.
   상한 = min(200원, 현재의 2배, 사용자 지정가가 현재보다 높을 때 그 값). */
function abBidCap_(cur, userBid) {
  var cap = AB_BID_CAP;
  if (cur * 2 < cap) cap = cur * 2;
  if (userBid > cur && userBid < cap) cap = userBid;
  cap = Math.floor(cap / 10) * 10;          /* 네이버 입찰은 10원 단위만 허용(85원 → 400) */
  return Math.max(cur, cap);
}

function abGroupImp_(gid, preset, keys) {
  /* abReq_ 가 query 값을 한 번 인코딩하므로 여기서는 원문으로 넘긴다 */
  var r = abReq_('/stats', 'GET',
    'id=' + gid + '&fields=["impCnt","clkCnt"]&datePreset=' + preset + '&timeIncrement=allDays', '', keys);
  if (r.code >= 200 && r.code < 300 && r.json && r.json.data && r.json.data[0]) {
    return +r.json.data[0].impCnt || 0;
  }
  return -1;
}

function abBoost_(grp, keys, rec, res) {
  var gid = String(grp.nccAdgroupId || '');
  var cur = Math.floor(+grp.bidAmt || 0);
  if (!cur || cur < 70) return;
  var cap = abBidCap_(cur, Math.floor(+((rec || {}).bid) || 0));
  var iy = abGroupImp_(gid, 'yesterday', keys);
  var i7 = abGroupImp_(gid, 'last7days', keys);
  res.impY = iy; res.imp7 = i7;
  if (iy < 0 || i7 < 0) return;                 /* 통계를 못 읽으면 손대지 않는다 */
  if (!(iy < AB_LOW_Y || i7 < AB_LOW_7)) return; /* 노출이 도는 그룹은 그대로 */
  if (cur >= cap) {
    res.log.push('노출 부족(어제 ' + iy + '·7일 ' + i7 + ') · 입찰 상한 ' + cap + '원 도달');
    return;
  }
  var step = (i7 < 1 ? 20 : 10);            /* 네이버 입찰은 10원 단위 */
  var nb = Math.min(cap, cur + step);
  nb = Math.floor(nb / 10) * 10;
  if (nb - cur < 10) nb = Math.min(cap, cur + 10);
  if (nb <= cur) {
    res.log.push('노출 부족(어제 ' + iy + '·7일 ' + i7 + ') · 입찰 상한 ' + cap + '원 도달');
    return;
  }
  var br = abReq_('/ncc/adgroups/' + encodeURIComponent(gid), 'PUT', 'fields=bidAmt',
    JSON.stringify({ nccAdgroupId: gid, bidAmt: nb }), keys);
  if (br.code >= 200 && br.code < 300) {
    res.bidFrom = cur; res.bidTo = nb; res.change++;
    res.log.push('노출 부족(어제 ' + iy + '·7일 ' + i7 + ') → 입찰 ' + cur + '→' + nb + '원');
  } else {
    var ec = '';
    try { if (br.json && br.json.code) ec = '·' + br.json.code; } catch (e7) { }
    res.log.push('입찰 상향 실패(' + br.code + ec + ')');
  }
}

/* ── 한 광고그룹 진화 (읽기 → 판정 → OFF → 부스터 → 변이 등록) ─────────────
   dry=1 이면 아무것도 바꾸지 않고 판정만 돌려준다. */
function abEvolveGroup_(camp, grp, keys, dry, bid, nick, collect) {
  var res = {
    ok: false, campaign: String(camp.name || ''), group: String(grp.name || ''),
    cid: String(camp.nccCampaignId), gid: String(grp.nccAdgroupId), log: [], off: [], reg: '',
    dom: '', change: 0, alphaAdj: 0, comparisons: 0, bidFrom: 0, bidTo: 0, impY: -1, imp7: -1, cases: 0
  };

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
  res.alphaAdj = m.alphaAdj;
  res.comparisons = m.comparisons;
  res.need = (m.losers.length > 0) || (m.active < 3);
  res.isPlace = String(camp.campaignTp || '') === 'PLACE';
  res.view = rows.map(function (r) {
    return {
      head: r.head, imp: r.imp, clk: r.clk, ctr: r.ctr, cpc: r.cpc,
      ci: [Math.round(r.ci.lo * 10000) / 100, Math.round(r.ci.hi * 10000) / 100],
      pLose: Math.round(r.pLose * 1000) / 10,
      pv: Math.round(r.pv * 10000) / 10000,
      el: Math.round(r.el * 10000) / 100,
      offReady: !!r.offReady, why: r.why
    };
  });

  /* 성공 사례 자동 수집 — 통계적으로 확정된 우성 vs 열성을 1행씩 (읽기 전용 · 캠페인 무변경) */
  if (collect) {
    var got = [];
    try { got = abCaseCollect_(m, rows, camp, grp, nick); } catch (eC) { got = []; }
    res.cases = got.length;
    if (got.length) res.log.push('클릭률 상승 사례 ' + got.length + '건 수집');
  }

  if (dry) { res.ok = true; return res; }
  if (!rows.length) { res.error = 'no_ads'; return res; }

  /* 광고그룹이 OFF 였으면 ON (자동 진화 ON = 계속 돌린다는 뜻) */
  if (grp.userLock) {
    var go = abReq_('/ncc/adgroups/' + encodeURIComponent(res.gid), 'PUT', 'fields=userLock', JSON.stringify({ nccAdgroupId: res.gid, userLock: false }), keys);
    if (go.code >= 200 && go.code < 300) { res.log.push('그룹 ON'); res.change++; }
    else res.log.push('그룹 ON 실패(' + go.code + ')');
  }

  /* 판정된 열성만 OFF */
  m.losers.forEach(function (r) {
    var pr = abReq_('/ncc/ads/' + encodeURIComponent(r.id), 'PUT', 'fields=userLock', JSON.stringify({ nccAdId: r.id, userLock: true }), keys);
    if (pr.code >= 200 && pr.code < 300) {
      res.off.push(r.head || r.id);
      res.log.push('열성 OFF ' + (r.head || r.id) + ' (' + r.why + ')');
      res.change++;
    } else {
      res.log.push('열성 OFF 실패 ' + (r.head || r.id) + '(' + pr.code + ')');
    }
  });

  /* 지켜보는 소재가 있으면 한 줄 남긴다 */
  if (!m.losers.length && (m.holds.length || m.watch.length)) {
    var w0 = (m.holds[0] || m.watch[0]);
    res.log.push('판정 보류 · ' + (m.holds.length + m.watch.length) + '개 (' + (w0.head || '') + ' ' + w0.why + ')');
  }

  /* 입찰가(사용자가 지정한 경우만) */
  var wantBid = Math.floor(+bid || 0);
  if (wantBid >= 70 && wantBid !== (Math.floor(+grp.bidAmt) || 0)) {
    var br = abReq_('/ncc/adgroups/' + encodeURIComponent(res.gid), 'PUT', 'fields=bidAmt', JSON.stringify({ nccAdgroupId: res.gid, bidAmt: wantBid }), keys);
    if (br.code >= 200 && br.code < 300) { res.log.push('입찰가 ' + wantBid + '원'); res.change++; }
    else res.log.push('입찰가 실패(' + br.code + ')');
  }

  /* 노출 부스터 — 그룹이 ON 이고 노출이 극히 낮을 때만 */
  if (!grp.userLock) abBoost_(grp, keys, { bid: Math.floor(+bid || 0) }, res);

  /* 다음 세대: 열성이 꺼졌거나 활성 소재가 3개 미만일 때만 */
  var activeNow = rows.filter(function (r) { return !r.lock && res.off.indexOf(r.head || r.id) < 0; }).length;
  if (m.losers.length > 0 || activeNow < 3) {
    var ref = m.dom || rows[0];
    var baseTxt = (ref.head + ' ' + ref.desc + ' ' + String(camp.name || '') + ' ' + String(grp.name || ''));
    var ai = abAi_(camp, grp, m.dom, res.isPlace, abCasesTop_(AB_CASE_PROMPT, nick));
    if (!ai.ok) {
      res.log.push('AI 실패(' + (ai.error || '') + ')');
    } else {
      var vars = abParse_(ai.text), pick = null, fallback = null;
      for (var i = 0; i < vars.length; i++) {
        var vtxt = res.isPlace ? vars[i].desc : (vars[i].head + ' ' + vars[i].desc);
        if (!abRisk_(vtxt, baseTxt).length) {
          if (!fallback) fallback = vars[i];
          var dlen = String(vars[i].desc || '').length;
          if (!res.isPlace || (dlen >= 5 && dlen <= 16)) { pick = vars[i]; break; }
        }
      }
      if (!pick) pick = fallback;
      if (!pick) {
        res.log.push('AI 문구에 원문에 없는 표현 → 자동 등록 멈춤');
      } else {
        var body = abAdBody_(res.gid, ref, pick.head, pick.desc, res.isPlace);
        var pr2 = abReq_('/ncc/ads', 'POST', '', JSON.stringify(body), keys);
        if (pr2.code >= 200 && pr2.code < 300) {
          var nid = '';
          try {
            var pj = pr2.json;
            if (pj && pj.nccAdId) nid = String(pj.nccAdId);
            else if (pj && pj[0]) nid = String(pj[0].nccAdId || '');
          } catch (e4) { }
          res.reg = (pick.kind ? pick.kind + ' ' : '') + (res.isPlace ? pick.desc : (pick.head + ' / ' + pick.desc)) + (nid ? ' (' + nid + ')' : '');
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
        var r = abEvolveGroup_(camp, grp, keys, false, rec.bid, rec.u, true);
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
      sh.appendRow(['일시', '회원', '캠페인', '광고그룹', '우성 소재', '열성 OFF', '등록한 변이', '입찰', '결과']);
      sh.setFrozenRows(1);
    } else if (!sh.getRange(1, 9).getValue()) {
      sh.getRange(1, 9).setValue('입찰');
    }
    sh.appendRow([
      now, String(rec.u || ''), String(r.campaign || ''), String(r.group || ''),
      String(r.dom || ''), (r.off || []).join(' / '), String(r.reg || ''),
      (r.bidTo ? (r.bidFrom + '→' + r.bidTo + '원') : ''),
      String(txt).slice(0, 500)
    ]);
  } catch (e) { }
}

/* ── 6시간마다 1회 (트리거) ─────────────────────────────────────────────── */
function abAutoEvolve6h() {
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
    try { Logger.log('abAutoEvolve6h ' + JSON.stringify(out).slice(0, 2000)); } catch (e5) { }
  } finally {
    try { lock.releaseLock(); } catch (e6) { }
  }
  return out;
}

/* 예전 트리거 호환용 별칭 */
function abAutoEvolveDaily() { return abAutoEvolve6h(); }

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
    ok: true, on: rec.on, cid: cid, gid: gid, campaign: campName, bid: +rec.bid || 0,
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

  return {
    ok: true,
    on: hit ? String(hit.on) : '0',
    cid: cid, gid: gid,
    campaign: hit ? String(hit.campaign || '') : '',
    bid: hit ? (+hit.bid || 0) : 0,
    interval: 6,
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
function abProbe_(p, collect) {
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
  var r = abEvolveGroup_(camp, grp, keys, true, 0, String(p.user || (found.rec && found.rec.nick) || ''), !!collect);
  r.campaignName = String(camp.name || '');
  r.groupName = String(grp.name || '');
  r.collect = !!collect;
  r.campaignLock = !!camp.userLock;
  r.groupLock = !!grp.userLock;
  r.bid = +grp.bidAmt || 0;
  r.engine = { prior: 'Jeffreys Beta(0.5,0.5)', simpson: AB_SIMPSON, alpha: AB_ALPHA, sig: AB_SIG, elMin: AB_EL_MIN, protect: AB_PROTECT, sampleLo: AB_SAMPLE_LO, zeroImp: AB_ZERO_IMP, holdMax: AB_HOLD_MAX, bidCap: AB_BID_CAP };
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
  var r = abEvolveGroup_(camp, grp, keys, false, p.bid, String(p.user || found.rec.nick || ''), true);
  abLogRow_({ u: String(p.user || found.rec.nick || ''), cid: cid, gid: gid }, r, r.error ? ('오류 ' + r.error) : (r.log.join(' · ') || '변경 없음'),
    Utilities.formatDate(new Date(), (typeof TZ !== 'undefined' ? TZ : 'Asia/Seoul'), "yyyy-MM-dd'T'HH:mm:ss'+09:00'"));
  return r;
}

/* ── 6시간 트리거 설치 (없을 때만 · 기존 일일 트리거는 제거) ─────────────── */
function abSetup_() {
  var have = abTriggerCount_();
  if (have > 0) return { ok: true, trigger: have, created: false };
  ScriptApp.newTrigger('abAutoEvolve6h').timeBased().everyHours(6).create();
  return { ok: true, trigger: abTriggerCount_(), created: true };
}
