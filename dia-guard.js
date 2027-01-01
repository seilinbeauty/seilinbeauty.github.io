/* 사이트 전체 공통 — 개발자도구·소스보기·페이지 저장 단축키·우클릭 차단 (2027-01-01)
   - seilinbeauty.com 모든 HTML 페이지가 </body> 직전에 이 파일을 불러온다.
   - 막는 대상: F12 / Ctrl+Shift+I·J·C·K / Cmd+Option+I·J·C·K / Ctrl+U·Cmd+Option+U / Ctrl+S·Cmd+S / 일반 화면 우클릭
   - 입력칸(input·textarea·contenteditable) 안에서는 우클릭(붙여넣기·복사)과 Ctrl+S(에디터 저장)를 막지 않는다.
   - 클릭·스크롤·폼 제출·기존 페이지 핸들러는 건드리지 않는다(preventDefault만 하고 전파는 막지 않음).
   - debugger·우회 플래그 같은 코드는 넣지 않는다. */
(function () {
  if (window.__diaGuardOn) return;
  window.__diaGuardOn = true;

  function isEditable(t) {
    var el = t;
    while (el && el.nodeType === 1) {
      var tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
      if (el.isContentEditable) return true;
      var ce = el.getAttribute && el.getAttribute('contenteditable');
      if (ce !== null && ce !== undefined && String(ce).toLowerCase() !== 'false') return true;
      el = el.parentNode;
    }
    return false;
  }

  function hit(e, code, letter) {
    if (e.code === code) return true;
    var k = e.key ? String(e.key).toLowerCase() : '';
    return k === letter;
  }

  function onKey(e) {
    var key = e.key || '';
    /* F12 개발자도구 */
    if (key === 'F12' || e.keyCode === 123 || e.code === 'F12') {
      e.preventDefault();
      return;
    }
    var ctrl = !!e.ctrlKey, meta = !!e.metaKey, alt = !!e.altKey, shift = !!e.shiftKey;

    /* Ctrl+Shift+I·J·C·K (Windows/Linux) · Cmd+Option+I·J·C·K (macOS) */
    if (hit(e, 'KeyI', 'i') || hit(e, 'KeyJ', 'j') || hit(e, 'KeyC', 'c') || hit(e, 'KeyK', 'k')) {
      if (ctrl && shift && !alt) { e.preventDefault(); return; }
      if (meta && alt && !shift) { e.preventDefault(); return; }
    }
    /* Ctrl+U / Cmd+Option+U: 페이지 소스 보기 */
    if (hit(e, 'KeyU', 'u') && !shift) {
      if (ctrl && !alt) { e.preventDefault(); return; }
      if (meta && alt) { e.preventDefault(); return; }
    }
    /* Ctrl+S / Cmd+S: 페이지 저장 — 입력칸·에디터 안에서는 허용 */
    if (hit(e, 'KeyS', 's') && !shift && !alt && (ctrl || meta)) {
      if (isEditable(e.target)) return;
      e.preventDefault();
      return;
    }
  }

  function onContext(e) {
    if (isEditable(e.target)) return;
    e.preventDefault();
  }

  try {
    window.addEventListener('keydown', onKey, { capture: true, passive: false });
    window.addEventListener('contextmenu', onContext, { capture: true, passive: false });
  } catch (err) {
    /* 아주 오래된 브라우저: 옵션 객체 미지원 시 capture 플래그만으로 등록 */
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('contextmenu', onContext, true);
  }
})();
