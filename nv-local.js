/* nv-local.js (2026-12-01 · 커비) — 네이버 지역(플레이스) 검색 상위 5곳 조회
   다이아 마케팅 프로의 3개 기능이 공통으로 쓴다.
     ① 플레이스 순위 확인 · 경쟁샵 비교 → 실제 1~5위 목록 + 내 매장 포함 여부
     ② 상권·입지 분석 → 이 동네 실제 네이버 상위 5곳
     ③ 지역별 영업·협업 리스트 → 표 + 복사

   자료원은 두 가지이고, 호출부는 바꾸지 않은 채 한 줄로 갈아끼운다.
     A (기본) 사이트 측 열람 프록시 — m.search.naver.com 플레이스 탭 원문을 받아 파싱.
        계정·키가 필요 없다. 값이 막히면 '차단됨'으로 남기고 숫자를 지어내지 않는다.
     B (공식) 창고 Apps Script `mode=naver_local` — 네이버 검색(지역) Open API를 서버에서 호출.
        키가 생기면 아래 ENDPOINT에 그 웹앱 주소를 넣기만 하면 B가 먼저 쓰인다.
          window.NV_LOCAL_ENDPOINT = "https://script.google.com/macros/s/.../exec";
        또는 localStorage.setItem("dia_nv_local_endpoint", "https://.../exec")

   응답 규격(두 자료원 공통)
     { ok:true, source:'place'|'api', at:'2026-12-01 21:40', total:374,
       items:[{rank, id, name, category, address, road, link, x, y}] }
     { ok:false, error:'blocked'|'empty'|'badquery', message:'' }
*/
(function (w) {
  "use strict";

  var JINA = "https://r.jina.ai/";
  var SEARCH = "https://m.search.naver.com/search.naver?where=m_place&query=";
  var CACHE_KEY = "dia_nv_local_cache_v1";
  var TTL = 30 * 60 * 1000; /* 30분 — 같은 키워드 반복 조회로 상대 서버를 두드리지 않는다 */

  function nowKst() {
    try {
      return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");
    } catch (e) { return ""; }
  }

  function endpoint() {
    var v = "";
    try { v = String(w.NV_LOCAL_ENDPOINT || ""); } catch (e) {}
    if (!v) { try { v = String(localStorage.getItem("dia_nv_local_endpoint") || ""); } catch (e) {} }
    return /^https:\/\//.test(v) ? v : "";
  }

  function cacheGet(k) {
    try {
      var all = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "{}");
      var e = all[k];
      if (e && (Date.now() - e.ts) < TTL) return e.v;
    } catch (e) {}
    return null;
  }
  function cachePut(k, v) {
    try {
      var all = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "{}");
      all[k] = { ts: Date.now(), v: v };
      var ks = Object.keys(all);
      if (ks.length > 20) { delete all[ks[0]]; }
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch (e) {}
  }

  /* ---------- 원문 받기 ---------- */
  function fetchOnce(url, headers) {
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, 60000);
    return fetch(url, { cache: "no-store", headers: headers || {}, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (t) { clearTimeout(timer); return t || ""; })
      .catch(function () { clearTimeout(timer); return ""; });
  }

  /* 자동 수집을 잠깐 막는 경우가 있어 한 번 더 시도한다 */
  function fetchPage(url) {
    return fetchOnce(JINA + url, { "x-respond-with": "html" }).then(function (t) {
      if (t && t.length > 2000) return t;
      return new Promise(function (res) { setTimeout(function () { res(); }, 1200); })
        .then(function () { return fetchOnce(JINA + url, { "x-respond-with": "html" }); });
    });
  }

  /* ---------- 파싱 ---------- */
  function unesc(s) {
    s = String(s == null ? "" : s);
    s = s.replace(/\\u002F/gi, "/").replace(/\\u003C/gi, "<").replace(/\\u003E/gi, ">")
         .replace(/\\u0026/gi, "&").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    if (s.indexOf("\\u") >= 0) {
      s = s.replace(/\\u([0-9a-fA-F]{4})/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); });
    }
    return s.replace(/\s+/g, " ").trim();
  }
  function field(block, key) {
    var m = block.match(new RegExp('"' + key + '":"((?:[^"\\\\]|\\\\.)*)"'));
    return m ? unesc(m[1]) : "";
  }

  /* 모바일 플레이스 검색 원문 → 상위 업체 목록(노출 순서) */
  function parsePlaceHtml(html) {
    var h = String(html || "");
    var out = { total: -1, items: [] };
    var mt = h.match(/"PlaceListBusinesses"[\s\S]{0,500}?"total":(\d+)/);
    if (mt) out.total = Number(mt[1]);
    var ids = [], re = /"PlaceListBusinessesItem:(\d{4,}):(\d{4,})":\{/g, m;
    while ((m = re.exec(h))) {
      if (out.items.length >= 5) break;
      if (ids.indexOf(m[1]) >= 0) continue;
      ids.push(m[1]);
      var start = m.index, nxt = h.indexOf('"PlaceListBusinessesItem:', m.index + 10);
      var blk = h.slice(start, nxt > start ? nxt : start + 8000);
      var name = field(blk, "name");
      if (!name) continue;
      var id = m[1];
      out.items.push({
        rank: out.items.length + 1,
        id: id,
        name: name,
        category: field(blk, "category"),
        address: field(blk, "fullAddress") || field(blk, "commonAddress"),
        road: field(blk, "roadAddress"),
        link: "https://m.place.naver.com/place/" + id + "/home",
        x: field(blk, "x"),
        y: field(blk, "y")
      });
    }
    return out;
  }

  /* ---------- 자료원 A: 사이트 측 열람 프록시 ---------- */
  function viaPlace(q) {
    return fetchPage(SEARCH + encodeURIComponent(q)).then(function (html) {
      if (!html || html.length < 2000) return { ok: false, error: "blocked" };
      if (!/PlaceListBusinessesItem/.test(html)) {
        var alt = parsePlaceHtml(html);
        if (!alt.items.length) return { ok: false, error: "blocked" };
      }
      var p = parsePlaceHtml(html);
      if (!p.items.length) return { ok: false, error: "empty" };
      return { ok: true, source: "place", at: nowKst(), total: p.total, items: p.items };
    });
  }

  /* ---------- 자료원 B: 창고 Apps Script(mode=naver_local) ---------- */
  function viaApi(q) {
    var base = endpoint();
    if (!base) return Promise.resolve({ ok: false, error: "no_endpoint" });
    var url = base + (base.indexOf("?") >= 0 ? "&" : "?") + "mode=naver_local&q=" + encodeURIComponent(q) + "&display=5";
    return fetchOnce(url, { "Accept": "application/json" }).then(function (t) {
      var d = null;
      try { d = JSON.parse(t); } catch (e) { d = null; }
      if (!d || d.ok !== true) {
        return { ok: false, error: (d && d.error) || "api_fail", message: (d && d.message) || "" };
      }
      var items = (d.items || []).slice(0, 5).map(function (x, i) {
        return {
          rank: i + 1,
          id: String(x.id || ""),
          name: String(x.title || x.name || ""),
          category: String(x.category || ""),
          address: String(x.address || x.roadAddress || ""),
          road: String(x.roadAddress || ""),
          link: String(x.link || (x.id ? "https://m.place.naver.com/place/" + x.id + "/home" : "")),
          x: String(x.mapx || x.x || ""),
          y: String(x.mapy || x.y || "")
        };
      });
      if (!items.length) return { ok: false, error: "empty" };
      return { ok: true, source: d.source || "api", at: d.at || nowKst(), total: Number(d.total || 0), items: items };
    });
  }

  /* ---------- 공개 ---------- */
  /* 외부에서 부르는 유일한 조회 함수. 자료원 B가 설정돼 있으면 B, 실패하면 A로 내려간다. */
  function search(q, opts) {
    var query = String(q || "").replace(/\s+/g, " ").trim();
    opts = opts || {};
    if (query.length < 2) return Promise.resolve({ ok: false, error: "badquery" });
    var key = (endpoint() ? "api|" : "place|") + query;
    if (!opts.force) { var hit = cacheGet(key); if (hit) return Promise.resolve(hit); }
    var run = endpoint() ? viaApi(query).then(function (r) { return r.ok ? r : viaPlace(query); }) : viaPlace(query);
    return run.then(function (r) {
      if (r && r.ok) cachePut(key, r);
      return r;
    });
  }

  /* 내 매장이 목록의 몇 위인지 — 플레이스 id 우선, 없으면 상호명으로 찾는다 */
  function matchMine(items, mine) {
    mine = mine || {};
    var id = String(mine.id || "").replace(/\D/g, "");
    var name = String(mine.name || "").replace(/\s+/g, "").replace(/[^\w가-힣]/g, "");
    for (var i = 0; i < (items || []).length; i++) {
      var it = items[i];
      if (id && String(it.id) === id) return { rank: it.rank, item: it, by: "id" };
    }
    if (name && name.length >= 2) {
      for (var j = 0; j < items.length; j++) {
        var n = String(items[j].name || "").replace(/\s+/g, "").replace(/[^\w가-힣]/g, "");
        if (n === name || n.indexOf(name) >= 0 || name.indexOf(n) >= 0) {
          return { rank: items[j].rank, item: items[j], by: "name" };
        }
      }
    }
    return { rank: 0, item: null, by: "" };
  }

  function placeId(u) {
    var m = String(u || "").match(/place\/(\d{5,})|entry\/place\/(\d{5,})|p\/entry\/place\/(\d{5,})|\/(\d{7,})(?:\?|\/|$)/);
    return m ? (m[1] || m[2] || m[3] || m[4] || "") : "";
  }

  function listText(items, head) {
    var lines = [head || "네이버 상위 5곳"];
    (items || []).forEach(function (it) {
      lines.push(it.rank + "위 · " + it.name + (it.category ? " (" + it.category + ")" : "") + " · " + (it.address || it.road || "") + " · " + it.link);
    });
    return lines.join("\n");
  }

  w.NVLocal = {
    search: search,
    matchMine: matchMine,
    placeId: placeId,
    listText: listText,
    parsePlaceHtml: parsePlaceHtml,
    endpoint: endpoint,
    setEndpoint: function (u) {
      try {
        w.NV_LOCAL_ENDPOINT = String(u || "");
        localStorage.setItem("dia_nv_local_endpoint", String(u || ""));
      } catch (e) {}
    },
    nowKst: nowKst
  };
})(window);
