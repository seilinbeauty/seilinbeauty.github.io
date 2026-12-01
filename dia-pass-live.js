/* 다이아 완료패스 보유 현황 — 실시간 연동 (2026-12-01 커비)
   ─ 화면에 박아 둔 숫자 대신, 페이지를 열 때마다 최신 장부를 읽어 다시 그립니다.
   ─ 읽는 차례
       1) 파이어스토어 meta/passes — 완료패스 장부(누구나 읽기). 스태프가 고치면 바로 반영됩니다.
       2) 사이트에 함께 올린 dia-pass-data.js — 1)이 없거나 연결이 안 될 때 쓰는 최신 사본.
       3) 파이어스토어 meta/members 의 patch[닉네임].b — 2)보다 나중에 지급된 장수(그 회원의 현재 장수)를 덮어씁니다.
          patch[닉네임].removed 가 있으면(방 퇴장) 그 회원은 목록에서 뺍니다.
   ─ 기준 날짜는 장부에 적힌 날짜를 그대로 씁니다(없으면 한국 날짜 오늘).
   ─ 쓰는 곳: dia-pass.html (완료패스 공지 카드) · dia-info.html (운영 센터 KPI·카드) */
(function(){
  'use strict';
  var FB = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/';
  var KEY = 'AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';

  function esc(s){
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function kstToday(){
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }

  // 운영 데이터 묶음(meta/…) 한 개 읽기 — 실패하면 null
  function fbDoc(mid){
    if(!window.fetch) return Promise.resolve(null);
    var opt = { cache: 'no-store' };
    var ctl = window.AbortController ? new AbortController() : null;
    if(ctl){ opt.signal = ctl.signal; setTimeout(function(){ try{ ctl.abort(); }catch(e){} }, 8000); }
    var url = FB + 'documents/meta/' + encodeURIComponent(mid) + '?key=' + KEY;
    return fetch(url, opt).then(function(r){
      if(!r.ok) return null;
      return r.json();
    }, function(){ return null; }).then(function(doc){
      if(!doc || !doc.fields) return null;
      var f = doc.fields, obj = null;
      try{ obj = f.data && f.data.stringValue ? JSON.parse(f.data.stringValue) : null; }catch(e){ obj = null; }
      return { data: obj, updatedAt: (f.updatedAt && f.updatedAt.timestampValue) || '' };
    });
  }

  // 화면에 그릴 한 벌로 정리한다
  function collect(){
    return Promise.all([fbDoc('passes'), fbDoc('members')]).then(function(pair){
      var server = pair[0], mem = pair[1];
      var src = (server && server.data && server.data.holders && server.data.holders.length)
        ? server.data : (window.DIA_PASS_DATA || { holders: [] });
      var holders = (src.holders || []).map(function(h){
        return { name: String(h.name || ''), nick: String(h.nick || ''),
                 pass: Number(h.pass) || 0, deputy: !!h.deputy };
      });
      var date = String(src.updated || src.date || '') || kstToday();

      // meta/members — 나중에 지급된 장수와 퇴장 표시
      var patch = (mem && mem.data && mem.data.patch) || {};
      var memDate = mem && mem.updatedAt ? String(mem.updatedAt).slice(0, 10) : '';
      var touched = false;
      Object.keys(patch).forEach(function(nk){
        var x = patch[nk] || {};
        var i = -1, k;
        for(k = 0; k < holders.length; k++){
          if(holders[k].nick === nk || holders[k].name === nk){ i = k; break; }
        }
        if(x.removed){
          if(i > -1){ holders.splice(i, 1); touched = true; }
          return;
        }
        if(i > -1 && x.b !== undefined && memDate && memDate > date){
          holders[i].pass = Number(x.b) || 0;
          touched = true;
        }
      });
      if(touched && memDate) date = memDate;

      holders = holders.filter(function(h){ return h.pass > 0; });
      holders.sort(function(a, b){ return b.pass - a.pass; });  // 장수 많은 순(같으면 장부 차례 그대로)
      var total = holders.reduce(function(n, h){ return n + h.pass; }, 0);
      var max = holders.length ? holders[0].pass : 0;
      return { date: date, holders: holders, total: total, shops: holders.length, max: max };
    }, function(){
      var src = window.DIA_PASS_DATA || { holders: [] };
      var holders = (src.holders || []).slice().filter(function(h){ return Number(h.pass) > 0; })
        .map(function(h){ return { name: h.name, nick: h.nick, pass: Number(h.pass), deputy: !!h.deputy }; })
        .sort(function(a, b){ return b.pass - a.pass; });
      return { date: String(src.updated || '') || kstToday(), holders: holders,
               total: holders.reduce(function(n, h){ return n + h.pass; }, 0),
               shops: holders.length, max: holders.length ? holders[0].pass : 0 };
    });
  }

  function bar(pass, max, unit){
    var w = Math.max(3, Math.round(pass * 100 / (max || 1) * (unit || 1)) / (unit || 1));
    return w;
  }

  // ── 완료패스 공지(dia-pass.html) 카드
  function renderBoard(d){
    var dateEl = document.querySelector('[data-pass-date]');
    if(dateEl) dateEl.textContent = d.date + ' 기준 · 매일 갱신';
    var kpi = { total: d.total, shops: d.shops, max: d.max };
    Object.keys(kpi).forEach(function(k){
      var el = document.querySelector('[data-pass-kpi="' + k + '"]');
      if(el) el.textContent = kpi[k];
    });
    var list = document.querySelector('[data-pass-list]');
    if(!list) return;
    if(!d.holders.length){
      list.innerHTML = '<div class="pass-item">지금 보유 중인 원장님이 없습니다.</div>';
      return;
    }
    var html = '', mx = d.max || 1;
    d.holders.forEach(function(h, i){
      html += '<div class="pass-item pass-row' + (i < 3 ? ' is-top' : '') + '">'
        + '<div class="pass-line">'
        + '<span class="pass-rank">' + (i + 1) + '</span>'
        + '<span class="pass-name">' + esc(h.name) + (h.deputy ? ' <span class="pass-tag">부관리자</span>' : '') + '</span>'
        + '<span class="pass-num">' + h.pass + '<span class="pass-unit">장</span></span>'
        + '</div>'
        + '<div class="pass-bar"><span style="width:' + bar(h.pass, mx) + '%"></span></div>'
        + '</div>';
    });
    list.innerHTML = html;
  }

  // ── 운영 센터(dia-info.html) KPI 숫자와 '완료패스 보유 현황' 카드
  function renderOps(d){
    var kpi = document.querySelector('[data-dia-pass-total]');
    if(kpi) kpi.textContent = d.total;
    var shopLine = document.querySelector('[data-dia-pass-shops-line]');
    if(shopLine) shopLine.textContent = '매장 ' + d.shops + '곳';
    var card = document.querySelector('[data-dia-pass-ops]');
    if(!card) return;
    var cap = card.querySelector('[data-dia-pass-cap]');
    if(cap) cap.textContent = '보유 상위 5곳 · 총 ' + d.total + '장';
    var mx = d.max || 1;
    var topEl = card.querySelector('[data-dia-pass-top]');
    if(topEl){
      var html = '';
      d.holders.slice(0, 5).forEach(function(h, i){
        html += '<div style="margin-bottom:7px;">'
          + '<div style="display:flex;justify-content:space-between;font-size:13.5px;color:#4a4a4a;margin-bottom:6px;">'
          + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (i + 1) + '위 · ' + esc(h.name) + '</span>'
          + '<span style="font-weight:700;color:#c2456a;white-space:nowrap;margin-left:10px;">' + h.pass + '장</span></div>'
          + '<div style="height:11px;border-radius:999px;background:#f6eef1;overflow:hidden;">'
          + '<div style="width:' + bar(h.pass, mx, 10) + '%;height:100%;border-radius:999px;background:linear-gradient(90deg,#f4b7c8,#d55576);"></div></div>'
          + '</div>';
      });
      if(!d.holders.length) html = '<div style="padding:14px 0;text-align:center;font-size:12.5px;color:#b9a9af;">보유 중인 원장님이 없습니다.</div>';
      topEl.innerHTML = html;
    }
    var restEl = card.querySelector('[data-dia-pass-rest]');
    if(restEl){
      var html2 = '';
      d.holders.slice(5).forEach(function(h, i){
        html2 += '<div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:#6a6a6a;padding:4px 0;">'
          + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (i + 6) + '위 · ' + esc(h.name) + '</span>'
          + '<span style="font-weight:700;color:#c2456a;white-space:nowrap;">' + h.pass + '장</span></div>';
      });
      restEl.innerHTML = html2;
    }
    // KPI '완료패스 보유'를 눌렀을 때 열리는 목록도 같은 숫자로
    if(window.OPS_DATA && typeof window.OPS_DATA === 'object'){
      window.OPS_DATA.pass = d.holders.map(function(h){ return [h.name, h.pass]; });
    }
  }

  function draw(d){
    try{ renderBoard(d); }catch(e){}
    try{ renderOps(d); }catch(e){}
  }
  function load(){
    return collect().then(draw, function(){});
  }

  var started = 0;
  function boot(){
    started = Date.now();
    load();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 다른 탭을 보고 돌아오면 한 번 새로 읽는다 (1분 안에 또 열면 건너뛴다)
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState === 'visible' && Date.now() - started > 60000){
      started = Date.now();
      load();
    }
  });

  window.DiaPassLive = { load: load, collect: collect, draw: draw };
})();
