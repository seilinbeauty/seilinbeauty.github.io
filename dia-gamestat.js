/* 운영 센터 — 미니게임 플레이 · 강의별 조회수 · 다이아마케팅 프로 통계 연동 (2026-11-29 커비)
   - dia-info.html 의 #ops-pro-game-course (.ops-visit + .ops-vgroups 3칸 카드)에 수치를 채웁니다. */
(function(){
  var FB = window.DiaFB;
  var box = document.getElementById('ops-pro-game-course');
  if(!FB || !box || !FB.dayAnalytics) return;

  function num(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function dayAgo(n){ return new Date(Date.now() + 9 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10); }
  function visible(el){ return !document.hidden && el && el.offsetParent !== null; }
  function esc(s){ return String(s === undefined || s === null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function setVal(id, v, unit){
    var e = document.getElementById(id);
    if(!e) return;
    e.innerHTML = (v === null || v === undefined ? '-' : num(v)) + (unit ? '<small>' + unit + '</small>' : '');
  }

  function paintGames(){
    if(!document.getElementById('gs-today')) return;   // 미니게임 카드 제거(2026-12-24) — 남은 DOM ID 없으면 건너뜀
    if(!visible(box)) return;
    var days = [], i;
    for(i = 0; i < 7; i++) days.push(dayAgo(i));
    Promise.all(days.map(function(d){ return FB.dayAnalytics(d); })).then(function(rows){
      var map = {};
      rows.forEach(function(r){ map[r.day] = r; });
      var today = map[days[0]], yday = map[days[1]];
      var sum = 0, has = 0;
      rows.forEach(function(r){ if(r.game !== null){ sum += r.game; has++; } });
      var val = function(v){ return (v === null || v === undefined) ? '-' : num(v); };
      setVal('gs-today', today ? today.game : null, '회');
      setVal('gs-yday', yday ? yday.game : null, '회');
      setVal('gs-7', has ? sum : null, '회');
      var gs = document.getElementById('gs-games');
      if(gs){
        gs.innerHTML =
          '<span>운세 <b>' + val(today && today.g_fortune) + '</b></span>' +
          '<span>사주 <b>' + val(today && today.g_saju) + '</b></span>' +
          '<span>타로 <b>' + val(today && today.g_tarot) + '</b></span>' +
          '<span>짝맞추기 <b>' + val(today && today.g_mem) + '</b></span>' +
          '<span>반응속도 <b>' + val(today && today.g_react) + '</b></span>' +
          '<span>로또 <b>' + val(today && today.g_lotto) + '</b></span>';
      }
      var gp = document.getElementById('gs-players');
      if(gp){
        var pSum = {};
        rows.forEach(function(r){
          var pm = r && r.players;
          if(!pm) return;
          Object.keys(pm).forEach(function(pk){
            pSum[pk] = (pSum[pk] || 0) + (pm[pk] || 0);
          });
        });
        var pKeys = Object.keys(pSum).filter(function(k){ return pSum[k] > 0; });
        pKeys.sort(function(a, b){ return (pSum[b] - pSum[a]) || String(a).localeCompare(String(b), 'ko'); });
        if(!pKeys.length){
          gp.innerHTML = '<div style="color:#a99aa0;">회원별 플레이 기록은 지금부터 집계됩니다.</div>';
        } else {
          gp.innerHTML = '<div style="font-weight:700;color:#7a6a70;margin-bottom:2px;">최근 7일 플레이 회원</div>' +
            pKeys.slice(0, 8).map(function(k, idx){
              return '<div style="display:flex;justify-content:space-between;gap:6px;">' +
                '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (idx + 1) + '. ' + esc(k) + '</span>' +
                '<b style="color:#c2456a;flex:0 0 auto;">' + num(pSum[k]) + '회</b></div>';
            }).join('');
        }
      }
    }, function(){});
  }

  function paintCourses(){
    if(!visible(box) || !FB.getCourseViews) return;
    FB.getCourseViews(7).then(function(r){
      var days = (r && r.days) || {}, total = (r && r.total) || {};
      var today = days[dayAgo(0)];
      var todaySum = null;
      if(today){
        todaySum = 0;
        for(var k in today){ todaySum += today[k]; }
      }
      var totalSum = 0, hasDay = false;
      for(var d in days){ if(days[d]) hasDay = true; }
      for(var k2 in total){ totalSum += total[k2]; }
      setVal('cv-today', todaySum, '회');
      setVal('cv-7', hasDay ? totalSum : null, '회');

      var keys = Object.keys(total || {}).filter(function(k){ return total[k] > 0; });
      keys.sort(function(a, b){ return (total[b] - total[a]) || String(a).localeCompare(String(b), 'ko'); });
      var top1 = document.getElementById('cv-top1');
      if(top1) top1.textContent = keys.length ? keys[0] : '-';
      var listEl = document.getElementById('cv-top-7');
      if(listEl){
        if(!keys.length){
          listEl.innerHTML = '<div style="color:#bfa7b1;">아직 조회 기록이 없습니다.</div>';
        } else {
          listEl.innerHTML = keys.slice(0, 5).map(function(k, idx){
            return '<div style="display:flex;justify-content:space-between;gap:6px;padding:2px 0;">' +
              '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (idx + 1) + '. ' + esc(k) + '</span>' +
              '<b style="color:#c2456a;flex:0 0 auto;">' + total[k] + '회</b></div>';
          }).join('');
        }
      }
    }, function(){});
  }

  function paintPro(){
    if(!visible(box)) return;
    var url = 'https://firestore.googleapis.com/v1/projects/seilindia/databases/(default)/documents/course_views/dia_tools_stats_v1?key=AIzaSyDQ1PusFvVlbgWyh0pU-2MoW7PzJZHNDKY';
    fetch(url).then(function(r){ return r.ok ? r.json() : null; }).then(function(doc){
      if(!doc || !doc.fields){
        setVal('pgc-pro-today', 0, '회');
        setVal('pgc-pro-7', 0, '회');
        setVal('pgc-pro-all', 0, '회');
        return;
      }
      var f = doc.fields;
      var readMap = function(node){
        var out = {}, mf = node && node.mapValue && node.mapValue.fields;
        if(!mf) return out;
        Object.keys(mf).forEach(function(k){ out[k] = parseInt((mf[k] && mf[k].integerValue) || '0', 10) || 0; });
        return out;
      };
      /* dia_tools_stats_v1 구조: totals.tabs/actions·days.<날짜>.tabs/actions (2026-12-01 수정) */
      var sumMap = function(m){ var s = 0; Object.keys(m).forEach(function(k){ s += m[k]; }); return s; };
      var totNode = (f.totals && f.totals.mapValue && f.totals.mapValue.fields) || {};
      var sumAll = sumMap(readMap(totNode.actions));
      var daysNode = (f.days && f.days.mapValue && f.days.mapValue.fields) || {};
      var daySum = function(d){
        var n = daysNode[d] && daysNode[d].mapValue && daysNode[d].mapValue.fields;
        return n ? sumMap(readMap(n.actions)) : 0;
      };
      var todayCnt = daySum(dayAgo(0));
      var weekCnt = 0;
      for(var i = 0; i < 7; i++) weekCnt += daySum(dayAgo(i));
      setVal('pgc-pro-today', todayCnt, '회');
      setVal('pgc-pro-7', weekCnt, '회');
      setVal('pgc-pro-all', sumAll, '회');
    }, function(){});
  }

  function paint(){ paintGames(); paintCourses(); paintPro(); }
  paint();
  setInterval(paint, 60000);
  /* 운영센터 암호를 풀면 바로 채운다 (열려 있기 전에는 offsetParent가 없어 값을 못 넣는다) */
  try{
    new MutationObserver(function(){
      if(document.body.classList.contains('ops-unlocked')) paint();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }catch(e){}
})();
