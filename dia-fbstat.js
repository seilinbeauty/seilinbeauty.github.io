/* 운영 센터 — 파이어베이스 읽기 사용량 카드 (2026-11-24 커비)
   - 무료 Spark 한도(하루 문서 읽기 5만 건) 대비 오늘 얼마나 썼는지 보여줍니다.
   - 값을 세는 곳: 참여 링크 화면이 파이어스토어에서 그날 목록을 읽을 때마다 그 문서 수만큼
     stats/{날짜} 문서에 더합니다(사이트 자체 집계). 서버·유료 기능 없이 이 방식만 씁니다.
   - 운영 센터(dia-info.html)의 '방문자' 칸 아래에 붙습니다. dia-fb.js 가 먼저 불려 있어야 합니다. */
(function(){
  var FB = window.DiaFB;
  var anchor = document.querySelector('#ops-stats .ops-kpi') || document.getElementById('ops-visit');
  if(!FB || !anchor || document.getElementById('ops-fb')) return;

  var LIMIT = 50000; // 무료 한도: 하루 문서 읽기 5만 건
  var st = document.createElement('style');
  st.textContent =
    '.ops-fb{margin:0 0 14px;border:1px solid #f0e2e7;border-radius:16px;background:#fff;padding:15px 16px 13px;box-sizing:border-box;}' +
    '.ops-fb-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}' +
    '.ops-fb-t{font-size:13px;font-weight:800;color:#4a353c;}' +
    '.ops-fb-s{font-size:11.5px;font-weight:700;color:#bfa7b1;}' +
    '.ops-fb-row{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;margin-top:10px;}' +
    '.ops-fb-n{font-size:26px;font-weight:900;color:#c2456a;line-height:1;letter-spacing:-.5px;}' +
    '.ops-fb-n small{font-size:12px;font-weight:700;color:#b08a97;margin-left:4px;letter-spacing:0;}' +
    '.ops-fb-p{margin-left:auto;font-size:12.5px;font-weight:800;color:#6a5a60;}' +
    '.ops-fb-bar{margin-top:10px;height:8px;border-radius:999px;background:#f7eef1;overflow:hidden;}' +
    '.ops-fb-bar i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#ffb3c9,#ff5d8f);transition:width .4s;}' +
    '.ops-fb-bar.warn i{background:linear-gradient(90deg,#ffd0a8,#e8890c);}' +
    '.ops-fb-bar.hot i{background:linear-gradient(90deg,#ffb0b0,#d23b5e);}' +
    '.ops-fb-sub{margin-top:9px;display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;color:#9a8a90;}' +
    '.ops-fb-sub b{color:#5c4a50;font-weight:800;}' +
    '.ops-fb-note{margin-top:9px;font-size:11px;color:#bfa7b1;line-height:1.55;}';
  document.head.appendChild(st);

  var box = document.createElement('div');
  box.className = 'ops-fb'; box.id = 'ops-fb';
  box.setAttribute('data-ops-sec', 'fb');
  box.setAttribute('data-ops-title', '파이어베이스 읽기 사용량');
  box.innerHTML =
    '<div class="ops-fb-hd"><span class="ops-fb-t">파이어베이스 읽기 사용량</span>' +
    '<span class="ops-fb-s">무료 한도 하루 5만 건 (Spark)</span></div>' +
    '<div class="ops-fb-row"><div class="ops-fb-n" id="fb-n">-</div><div class="ops-fb-p" id="fb-p"></div></div>' +
    '<div class="ops-fb-bar" id="fb-bar"><i id="fb-fill"></i></div>' +
    '<div class="ops-fb-sub" id="fb-sub"></div>' +
    '<div class="ops-fb-note">무료 한도는 하루 단위로 매일 0시(한국)에 새로 주어집니다. 오늘 0시부터 지금까지 참여 링크 화면이 파이어스토어에서 읽은 문서 수입니다. 사이트가 직접 세는 값이라 암호 확인용 읽기는 빠져 있어 실제보다 조금 적게 나옵니다.</div>';
  anchor.parentNode.insertBefore(box, anchor);

  var dutyBox = document.createElement('div');
  dutyBox.className = 'ops-fb';
  dutyBox.id = 'ops-expected-duty';
  dutyBox.setAttribute('data-ops-sec', 'expectedduty');
  dutyBox.setAttribute('data-ops-title', '미참 봉사자');
  dutyBox.innerHTML =
    '<div class="ops-fb-hd"><span class="ops-fb-t">미참 봉사자</span>' +
    '<span class="ops-fb-s" id="duty-exp-sync">미완료 · 지각 · 한 번도 참여 안 함 (실시간 창고 기준)</span></div>' +
    '<div class="ops-fb-row"><div class="ops-fb-n" id="duty-exp-n">-<small>명</small></div><div class="ops-fb-p" id="duty-exp-sum"></div></div>' +
    '<div id="duty-exp-list" style="margin-top:10px;display:flex;flex-direction:column;gap:5px;"></div>' +
    '<div id="duty-exp-msg-wrap" style="margin-top:10px;border:1px solid #f0dbe3;border-radius:12px;background:#fff8fa;padding:10px 11px;">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
        '<span style="font-size:11.5px;font-weight:800;color:#8c425a;">💬 카톡 발송용 봉사 안내 멘트 (자동 생성)</span>' +
        '<button type="button" id="duty-exp-copy" style="border:0;border-radius:8px;background:#ff5d8f;color:#fff;font-size:11px;font-weight:800;padding:4px 10px;cursor:pointer;">멘트 복사</button>' +
      '</div>' +
      '<textarea id="duty-exp-msg" readonly rows="5" style="width:100%;box-sizing:border-box;border:1px solid #f3e2e8;border-radius:8px;background:#fff;padding:7px 9px;font-size:11.5px;line-height:1.5;color:#4a353c;resize:vertical;font-family:inherit;"></textarea>' +
    '</div>' +
    '<div class="ops-fb-note">이번 주(월~일) 참여한 회원 중 아직 완료하지 않았거나(미완료) 마감 후 완료(지각)한 명단입니다. 월요일에는 저번 주 봉사자도 함께 표시합니다.</div>' +
    '<div id="duty-exp-nopart" style="margin-top:12px;border-top:1px dashed #f0dbe3;padding-top:12px;"></div>';
  anchor.parentNode.insertBefore(dutyBox, box.nextSibling);

  // 미참여 · 최근 60일 신규 섹션을 이 박스 안으로 합침
  (function(){
    var inc = document.getElementById('ops-inactive-new');
    var slot = document.getElementById('duty-exp-nopart');
    if(inc && slot){
      var groups = inc.querySelector('.ops-vgroups');
      if(groups) slot.appendChild(groups);
      if(inc.parentNode) inc.parentNode.removeChild(inc);
    }
  })();
  var copyBtn = document.getElementById('duty-exp-copy');
  if(copyBtn){
    copyBtn.addEventListener('click', function(){
      var ta = document.getElementById('duty-exp-msg');
      if(!ta || !ta.value) return;
      var done = function(){ copyBtn.textContent = '복사됨 ✓'; setTimeout(function(){ copyBtn.textContent = '멘트 복사'; }, 1400); };
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(ta.value).then(done, function(){ ta.select(); document.execCommand('copy'); done(); });
      } else { ta.select(); document.execCommand('copy'); done(); }
    });
  }
  if(window.__OPS_LAYOUT_REFRESH__) window.__OPS_LAYOUT_REFRESH__();
  if(window.__OPS_LAYOUT_REFRESH__) window.__OPS_LAYOUT_REFRESH__();

  function comma(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function dayAgo(n){ return new Date(Date.now() + 9 * 3600 * 1000 - n * 86400000).toISOString().slice(0, 10); }

  function paint(){
    var t = FB.kstDay();
    Promise.all([FB.stat(t), FB.stat(dayAgo(1))]).then(function(r){
      var today = r[0] || 0, yday = r[1] || 0;
      var pct = Math.min(100, (today / LIMIT) * 100);
      document.getElementById('fb-n').innerHTML = comma(today) + '<small>건</small>';
      document.getElementById('fb-p').textContent = '한도의 ' + (pct < 0.1 ? '0.1' : pct.toFixed(1)) + '%';
      var bar = document.getElementById('fb-bar');
      bar.className = 'ops-fb-bar' + (pct >= 80 ? ' hot' : (pct >= 50 ? ' warn' : ''));
      document.getElementById('fb-fill').style.width = (pct < 0.5 && today > 0 ? 0.5 : pct) + '%';
      document.getElementById('fb-sub').innerHTML =
        '<span>남은 한도 <b>' + comma(Math.max(0, LIMIT - today)) + '건</b></span>' +
        '<span>어제 <b>' + comma(yday) + '건</b></span>' +
        '<span>한도 <b>매일 0시에 새로</b></span>';
    });
  }
  function esc(s){ return String(s === undefined || s === null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  function paintDuty(){
    if(!FB.getWarehouse) return;
    FB.getWarehouse().then(function(wh){
      if(!wh || !wh.days) return;
      var t = wh.today || FB.kstDay();
      // 이번 주(월~일, 한국 기준) 범위
      function kstDate(key){ return new Date(key + 'T00:00:00+09:00'); }
      function keyOf(d){
        var k = new Date(d.getTime() + 9*3600*1000);
        return k.toISOString().slice(0,10);
      }
      var today = kstDate(t);
      var offset = (today.getUTCDay() + 6) % 7;   // 월=0
      var weekStart = keyOf(new Date(today.getTime() - offset*86400000));
      var weekEnd = keyOf(new Date(today.getTime() + (6-offset)*86400000));
      var map = {}, joinN = 0, compN = 0, lateN = 0;
      Object.keys(wh.days || {}).sort().forEach(function(dk){
        if(dk < weekStart || dk > t) return;
        var d = wh.days[dk] || {};
        var shops = Array.isArray(d.shops) ? d.shops : [];
        var c = d.counts || {};
        joinN += (c.join_people || shops.length || 0);
        compN += (c.comp_people || 0);
        lateN += (c.late_people || 0);
        shops.forEach(function(s){
          if(!s) return;
          var nm = s.sender || s.shop || '';
          if(!nm) return;
          var st = s.status || '';
          if(!s.pass && (st === '미완료' || st === '지각')){
            var prev = map[nm];
            if(!prev || String(dk) >= String(prev.day)){
              map[nm] = { name: nm, join: s.join || '-', status: st, day: dk };
            }
          }
        });
      });
      // 월요일에는 저번 주 미참 봉사자도 함께 보여준다 (2026-11-29 지시)
      var isMon = (offset === 0);
      if(isMon){
        Object.keys(wh.days || {}).sort().forEach(function(dk){
          if(dk >= weekStart) return;
          var d = wh.days[dk] || {};
          if(String(dk) < keyOf(new Date(today.getTime() - 7*86400000))) return;
          (Array.isArray(d.shops) ? d.shops : []).forEach(function(s){
            if(!s) return;
            var nm = s.sender || s.shop || '';
            if(!nm) return;
            var st = s.status || '';
            if(!s.pass && (st === '미완료' || st === '지각')){
              var prev = map[nm];
              if(!prev || String(dk) >= String(prev.day)){
                map[nm] = { name: nm, join: s.join || '-', status: st, day: dk, prev: true };
              }
            }
          });
        });
      }
      var expected = Object.keys(map).map(function(k){ return map[k]; });
      expected.sort(function(a,b){ return String(a.day) < String(b.day) ? -1 : 1; });
      var nEl = document.getElementById('duty-exp-n');
      var sumEl = document.getElementById('duty-exp-sum');
      var syncEl = document.getElementById('duty-exp-sync');
      var listEl = document.getElementById('duty-exp-list');
      if(nEl) nEl.innerHTML = comma(expected.length) + '<small>명</small>';
      if(sumEl) sumEl.textContent = '이번 주(' + String(weekStart).slice(5).replace('-','/') + '~' + String(weekEnd).slice(5).replace('-','/') + ') 참여 ' + joinN + '명 · 완료 ' + compN + '명 · 지각 ' + lateN + '명';
      if(syncEl && wh.syncedAt) syncEl.textContent = '이번 주 집계 · ' + String(wh.syncedAt).slice(11, 16) + ' 기준';
      if(listEl){
        if(!expected.length){
          listEl.innerHTML = '<div style="font-size:12px;color:#8a9a8f;padding:6px 0;">이번 주 미참 봉사자가 없습니다.</div>';
        } else {
          listEl.innerHTML = expected.map(function(s){
            var isLate = s.status === '지각';
            var bg = isLate ? '#fff3e8' : '#fdf2f6';
            var fg = isLate ? '#c8640a' : '#c2456a';
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:10px;background:#fffafc;border:1px solid #f7eaef;font-size:12px;">' +
              '<span style="color:#4a353c;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.name) + '</span>' +
              '<span style="display:flex;align-items:center;gap:6px;flex:0 0 auto;">' +
                (s.prev ? '<span style="font-size:10.5px;font-weight:800;color:#8a7b81;">지난주</span>' : '') +
                '<span style="font-size:11px;color:#9a8a90;">' + esc(String(s.day).slice(5).replace('-','/')) + ' 참여</span>' +
                '<span style="font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:' + bg + ';color:' + fg + ';">' + esc(s.status) + '</span>' +
              '</span>' +
            '</div>';
          }).join('');
        }
      }
      var msgEl = document.getElementById('duty-exp-msg');
      if(msgEl){
        var md = String(weekStart).slice(5).replace('-', '/') + '~' + String(weekEnd).slice(5).replace('-', '/');
        if(!expected.length){
          msgEl.value = '[💎 다이아 품앗이 안내]\n이번 주(' + md + ') 기준 미참 봉사자가 없습니다.';
        } else {
          var lines = expected.map(function(s, idx){
            return (idx + 1) + '. ' + s.name + ' (' + (s.prev ? '지난주 ' : '') + String(s.day).slice(5).replace('-', '/') + ' 참여 · ' + s.status + ')';
          }).join('\n');
          msgEl.value = '[💎 다이아 품앗이 미참 봉사자 안내 (' + md + ')]\n이번 주 참여 후 아직 완료 인증이 확인되지 않은 원장님 명단입니다.\n\n' +
            lines + '\n\n⏰ 완료 인증을 남겨 주세요. 미완료·지각 시 봉사 대상자로 전환됩니다.';
        }
      }
    }).catch(function(){});
  }

  paint();
  paintDuty();
  setInterval(function(){ if(!document.hidden){ paint(); paintDuty(); } }, 60000);
})();
