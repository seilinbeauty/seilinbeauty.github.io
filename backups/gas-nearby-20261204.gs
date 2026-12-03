/* nearby.gs (2026-12-04 · 커비) — 우리 동네 경쟁샵 찾기.
   내 플레이스의 업종·동네로 네이버 지도 공개 검색 결과를 읽어 실제로 있는 같은 업종 주변 샵을 돌려준다.
   호출: ?mode=place_nearby&url=내 플레이스 링크 (&n=5, &q=검색어 덮어쓰기)
   응답: { ok:true, at, my:{id,shop,category,addr}, query, list:[{id,url,shop,category,addr}] }
   지어낸 번호는 넣지 않는다 — 검색 결과에 실제로 나온 매장만 담고 내 매장 ID는 뺀다. */

function placeNearby_(e) {
  var q = params_(e) || {};
  var raw = String(q.url || q.urls || q.place || '').trim();
  if (!raw) { return json_({ ok: false, error: 'nourl' }); }
  var id = pId_(raw);
  if (!id) { return json_({ ok: false, error: 'noplaceid' }); }
  var n = parseInt(q.n, 10);
  if (!n || n < 1) { n = 5; }
  if (n > 8) { n = 8; }

  var my = pnBase_(id) || {};
  var cat = String(my.category || '').trim();
  var addr = String(my.address || my.roadAddress || '').trim();
  var area = pnArea_(addr);
  var kw = String(q.q || '').trim() || (((area.dong || area.gu) ? ((area.dong || area.gu) + ' ') : '') + cat).trim();
  if (!kw) { return json_({ ok: false, error: 'nokeyword', id: id }); }

  var cands = pnSearch_(kw, n + 10);
  var list = [], seen = {};
  seen[id] = 1;
  for (var i = 0; i < cands.length && list.length < n; i++) {
    var c = cands[i];
    if (!c || !c.id || seen[c.id]) { continue; }
    if (area.gu && c.addr && String(c.addr).indexOf(area.gu) < 0) { continue; }
    seen[c.id] = 1;
    list.push({ id: c.id, url: 'https://m.place.naver.com/place/' + c.id + '/home', shop: c.shop || '', category: c.category || '', addr: c.addr || '' });
  }
  return json_({ ok: true, at: pNow_(), my: { id: id, shop: String(my.shop || ''), category: cat, addr: addr }, query: kw, list: list });
}

/* 내 플레이스 페이지에서 상호·업종·주소를 읽는다 */
function pnBase_(id) {
  var mob = 'https://m.place.naver.com/place/' + id + '/home';
  var tries = [{ url: mob, ua: PLACE_UA }, { url: 'https://place.naver.com/place/' + id + '/home', ua: PLACE_UA_PC }];
  for (var t = 0; t < tries.length; t++) {
    var got;
    try { got = pFetch_(tries[t].url, tries[t].ua); } catch (err) { continue; }
    if (!got || got.code !== 200 || !got.body) { continue; }
    var b = got.body, key = 'PlaceDetailBase:' + id, at = b.indexOf(key);
    if (at < 0) { continue; }
    var s = b.indexOf('{', at), depth = 0, end = -1, inStr = false, esc = false;
    if (s < 0) { continue; }
    for (var p = s; p < b.length; p++) {
      var ch = b.charAt(p);
      if (inStr) {
        if (esc) { esc = false; }
        else if (ch === '\\') { esc = true; }
        else if (ch === '"') { inStr = false; }
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') { depth++; }
      else if (ch === '}') { depth--; if (depth === 0) { end = p; break; } }
    }
    if (end < s) { continue; }
    try {
      var o = JSON.parse(b.slice(s, end + 1));
      var nm = pnDec_(o.name);
      if (nm) {
        return { id: id, shop: nm, category: pnDec_(o.category), address: String(o.address || ''), roadAddress: String(o.roadAddress || '') };
      }
    } catch (err) {}
  }
  return null;
}

function pnArea_(addr) {
  var s = String(addr || '');
  var dong = (s.match(/([가-힣]{2,}동)(?:\s|$)/) || [])[1] || '';
  var gu = (s.match(/([가-힣]{2,}(?:구|시|군))(?:\s|$)/) || [])[1] || '';
  return { dong: dong, gu: gu };
}

function pnDec_(v) {
  return String(v == null ? '' : v).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

/* 네이버 지도 공개 검색 결과(모바일 웹)에서 매장 목록을 읽는다 */
function pnSearch_(kw, want) {
  var u = 'https://m.map.naver.com/search2/search.naver?query=' + encodeURIComponent(kw) + '&sm=hty&style=v5';
  var html = '';
  try { var got = pFetch_(u, PLACE_UA); if (got && got.code === 200) { html = got.body || ''; } } catch (err) {}
  if (!html) {
    try { var j = pFetch_('https://r.jina.ai/' + u, PLACE_UA); if (j && j.code === 200) { html = j.body || ''; } } catch (err) {}
  }
  var out = [];
  if (!html) { return out; }
  var segs = html.split('_list_item');
  for (var i = 1; i < segs.length && out.length < want; i++) {
    var s = segs[i];
    var mid = (s.match(/place\/(\d{6,})\/home/) || [])[1];
    if (!mid) { continue; }
    var nm = (s.match(/<strong class="_item_name[^"]*">([^<]*)<\/strong>/) || [])[1] || '';
    var ct = (s.match(/<em class="_item_category[^"]*">([^<]*)<\/em>/) || [])[1] || '';
    var ad = (s.match(/_item_address[^"]*">(?:<i[^>]*>[^<]*<\/i>)?([^<]*)</) || [])[1] || '';
    out.push({ id: mid, shop: pnDec_(nm), category: pnDec_(ct), addr: pnDec_(ad) });
  }
  return out;
}
