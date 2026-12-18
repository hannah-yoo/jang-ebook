/* ==========================================================================
   장, 장, 장. — 이북 미리보기 (app.js)

   각 쪽은 미리 만들어 둔 고화질 쪽 이미지(내지 2480×3508, 300 DPI 상당, JPEG 품질 94 · 4:4:4)를
   <canvas>에 직접 그려 보여 줍니다. 앞·뒷표지는 문짝처럼 세로로 긴 비율이라, 쪽마다 실제 이미지의
   naturalWidth / naturalHeight 비율에 맞춰 캔버스 표시 크기와 내부 픽셀을 계산합니다.
   캔버스 내부 픽셀은 화면의 devicePixelRatio(최대 3)까지 반영해 레티나·모바일 화면에서도
   쪽 이미지를 선명하게 그립니다.
   <iframe> 임베드 · <img> 태그 노출 · PDF 링크는 쓰지 않습니다.
   쪽 위에는 투명 보호 오버레이를 두고 다운로드·캡처·인쇄·복사를 막습니다.
   ========================================================================== */
(function () {
  'use strict';

  var VOLUMES = [
    { id: 1, label: '1장 서랍장', pages: 15, dir: 'pages/vol-1/' },
    { id: 2, label: '2장 커피장', pages: 15, dir: 'pages/vol-2/' },
    { id: 3, label: '3장 옷장', pages: 15, dir: 'pages/vol-3/' }
  ];

  var ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4];
  var MAX_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1];
  var MAX_CANVAS_PX = 4096;   /* 모바일 캔버스 한도 */
  var MAX_DPR = 3;            /* 레티나(3x) 화면까지 기기 픽셀을 그대로 채움 */
  var LOAD_TIMEOUT_MS = 60000;  /* 느린 연결에서 쪽이 영영 어둡게 남지 않도록 (고화질 쪽 1–4MB 기준) */
  var COPY_LINE = '© 에디터 H · 무단 복제 및 배포 금지';
  var PAGE_W = 2480;          /* 이미지 크기를 읽기 전에만 쓰는 내지 기본 크기 (2480×3508, A4 300 DPI 상당) */
  var PAGE_H = 3508;

  function $(id) { return document.getElementById(id); }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  var els = {
    stageWrap: $('stageWrap'),
    stage: $('stage'),
    frame: $('pageFrame'),
    canvas: $('pageCanvas'),
    shield: $('shield'),
    loader: $('loader'),
    loaderText: $('loaderText'),
    retryBtn: $('retryBtn'),
    privacy: $('privacy'),
    resumeBtn: $('resumeBtn'),
    navPrev: Array.prototype.slice.call(document.querySelectorAll('[data-nav="prev"]')),
    navNext: Array.prototype.slice.call(document.querySelectorAll('[data-nav="next"]')),
    pageInd: $('pageInd'),
    pageJump: $('pageJump'),
    pageNow: $('pageNow'),
    pageTotal: $('pageTotal'),
    jumpForm: $('jumpForm'),
    jumpInput: $('jumpInput'),
    jumpClose: $('jumpClose'),
    zoomOut: $('zoomOut'),
    zoomIn: $('zoomIn'),
    zoomLabel: $('zoomLabel'),
    fitBtn: $('fitBtn'),
    live: $('live'),
    tabs: Array.prototype.slice.call(document.querySelectorAll('.vol-tab'))
  };

  var state = {
    vol: 0,
    page: 1,
    pageCount: 0,
    zoom: 1,
    fitScale: 1,
    fitBoxW: PAGE_W,
    fitBoxH: PAGE_H,
    ptW: PAGE_W,
    ptH: PAGE_H,
    renderSerial: 0,
    loadSerial: 0,
    concealed: false,
    booted: false
  };

  var volLastPage = [1, 1, 1];

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  /* ------------------------------------------------------------------
     쪽 이미지 불러오기 (메모리에만 두고 DOM에 넣지 않습니다)
     ------------------------------------------------------------------ */

  var imgCache = new Map();   /* 'vol:page' -> Promise<HTMLImageElement> */

  var IMG_VERSION = 'v11';   /* 고화질 쪽 이미지 교체 시 브라우저 캐시를 건너뛰도록 */

  function pageSrc(volIdx, pageNum) {
    return VOLUMES[volIdx].dir + pad2(pageNum) + '.jpg?' + IMG_VERSION;
  }

  function loadImage(volIdx, pageNum) {
    var key = volIdx + ':' + pageNum;
    var hit = imgCache.get(key);
    if (hit) return hit;
    var img = new Image();
    img.decoding = 'async';
    img.draggable = false;
    var p = new Promise(function (resolve, reject) {
      var timer = window.setTimeout(function () {
        imgCache.delete(key);
        reject(new Error('쪽 이미지 응답이 없어요: ' + key));
      }, LOAD_TIMEOUT_MS);
      img.onload = function () { window.clearTimeout(timer); resolve(img); };
      img.onerror = function () {
        window.clearTimeout(timer);
        imgCache.delete(key);
        reject(new Error('쪽 이미지를 불러오지 못했어요: ' + key));
      };
      img.src = pageSrc(volIdx, pageNum);
    });
    imgCache.set(key, p);
    return p;
  }

  function pruneCache(volIdx, pageNum) {
    var keep = {};
    keep[volIdx + ':' + (pageNum - 1)] = true;
    keep[volIdx + ':' + pageNum] = true;
    keep[volIdx + ':' + (pageNum + 1)] = true;
    imgCache.forEach(function (_v, k) { if (!keep[k]) imgCache.delete(k); });
  }

  /* ------------------------------------------------------------------
     주소 해시 (#/권호/쪽)
     ------------------------------------------------------------------ */

  function parseHash() {
    var m = /^#\/([123])(?:\/(\d+))?$/.exec(location.hash || '');
    if (!m) return null;
    var vol = parseInt(m[1], 10) - 1;
    var page = m[2] ? parseInt(m[2], 10) : null;
    if (vol < 0 || vol >= VOLUMES.length) return null;
    return { vol: vol, page: page };
  }

  function writeHash() {
    var want = '#/' + VOLUMES[state.vol].id + '/' + state.page;
    if (location.hash === want) return;
    try { history.replaceState(null, '', want); } catch (err) { location.hash = want; }
  }

  /* ------------------------------------------------------------------
     쪽 그리기
     ------------------------------------------------------------------ */

  /* 쪽 이미지를 캔버스에 그립니다. 큰 이미지를 화면 크기로 크게 줄일 때는
     절반씩 나눠 줄여(계단식 다운샘플링) 가장자리 계단 현상과 흐림을 막습니다. */
  function drawPage(ctx, img, cw, ch) {
    var tw = img.naturalWidth || img.width;
    var th = img.naturalHeight || img.height;
    if (!tw || !th || tw < cw * 2 || th < ch * 2) {
      ctx.drawImage(img, 0, 0, cw, ch);
      return;
    }
    var a = document.createElement('canvas');
    var b = document.createElement('canvas');
    var ca = a.getContext('2d', { alpha: false });
    var cb = b.getContext('2d', { alpha: false });
    var src = img, dst = a, dctx = ca;
    while (tw >= cw * 2 && th >= ch * 2) {
      var nw = Math.max(cw, Math.round(tw / 2));
      var nh = Math.max(ch, Math.round(th / 2));
      dst.width = nw;
      dst.height = nh;
      dctx.imageSmoothingEnabled = true;
      dctx.imageSmoothingQuality = 'high';
      dctx.fillStyle = '#FAF8F4';
      dctx.fillRect(0, 0, nw, nh);
      dctx.drawImage(src, 0, 0, nw, nh);
      src = dst;
      if (dst === a) { dst = b; dctx = cb; } else { dst = a; dctx = ca; }
      tw = nw; th = nh;
    }
    ctx.drawImage(src, 0, 0, cw, ch);
  }

  /* 실제 이미지의 가로세로 비율과 무대 크기(state.fitBoxW/H)에 맞춰 캔버스의
     표시 크기를 계산합니다. 비율을 지키면서 어느 한 변이 한계에 닿으면
     나머지 변을 같은 비율로 맞춥니다(쪽마다 비율이 달라도 찌그러지지 않음). */
  function frameSizeFor(z) {
    var w = state.ptW, h = state.ptH;
    var boxW = Math.max(1, Math.round(state.fitBoxW * z));
    var boxH = Math.max(1, Math.round(state.fitBoxH * z));
    var cssW, cssH;
    if (w / h >= state.fitBoxW / state.fitBoxH) {
      cssW = boxW;
      cssH = Math.max(1, Math.round(cssW * h / w));
      if (cssH > boxH) {
        cssH = boxH;
        cssW = Math.max(1, Math.round(cssH * w / h));
      }
    } else {
      cssH = boxH;
      cssW = Math.max(1, Math.round(cssH * w / h));
      if (cssW > boxW) {
        cssW = boxW;
        cssH = Math.max(1, Math.round(cssW * h / w));
      }
    }
    return { w: cssW, h: cssH };
  }

  function renderPage() {
    if (state.concealed) return Promise.resolve(false);
    var serial = ++state.renderSerial;
    var vol = state.vol;
    var pageNum = state.page;
    els.stageWrap.classList.add('is-page-loading');

    return loadImage(vol, pageNum).then(function (img) {
      if (serial !== state.renderSerial || state.concealed) return false;

      state.ptW = img.naturalWidth || PAGE_W;
      state.ptH = img.naturalHeight || PAGE_H;

      var cs = window.getComputedStyle(els.stage);
      var padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      var padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      state.fitBoxW = Math.max(80, Math.floor(els.stage.clientWidth - padX));
      state.fitBoxH = Math.max(80, Math.floor(els.stage.clientHeight - padY));
      state.fitScale = Math.min(state.fitBoxW / state.ptW, state.fitBoxH / state.ptH);

      var size = frameSizeFor(state.zoom);
      var cssW = size.w;
      var cssH = size.h;

      els.frame.style.width = cssW + 'px';
      els.frame.style.height = cssH + 'px';
      els.stageWrap.style.setProperty('--page-w', cssW + 'px');
      els.frame.classList.toggle('is-zoomed', state.zoom > 1.001);
      els.stageWrap.classList.toggle('is-zoomed', state.zoom > 1.001);
      els.canvas.style.width = cssW + 'px';
      els.canvas.style.height = cssH + 'px';

      var dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      var cw = Math.round(cssW * dpr);
      var ch = Math.round(cssH * dpr);
      if (cw > MAX_CANVAS_PX) { ch = Math.round(ch * MAX_CANVAS_PX / cw); cw = MAX_CANVAS_PX; }
      if (ch > MAX_CANVAS_PX) { cw = Math.round(cw * MAX_CANVAS_PX / ch); ch = MAX_CANVAS_PX; }
      cw = Math.max(1, cw);
      ch = Math.max(1, ch);

      var canvas = els.canvas;
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext('2d', { alpha: false });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#FAF8F4';
      ctx.fillRect(0, 0, cw, ch);
      drawPage(ctx, img, cw, ch);

      canvas.classList.add('is-ready');
      els.stageWrap.classList.remove('is-page-loading');
      hideLoader();
      state.booted = true;
      pruneCache(vol, pageNum);
      updateUI();

      /* 이웃 쪽을 미리 받아 두어 넘김을 빠르게 */
      window.setTimeout(function () {
        if (vol !== state.vol) return;
        if (pageNum < state.pageCount) loadImage(vol, pageNum + 1).catch(function () {});
        if (pageNum > 1) loadImage(vol, pageNum - 1).catch(function () {});
      }, 120);

      return true;
    }).catch(function (err) {
      if (serial !== state.renderSerial) return false;
      console.error(err);
      els.stageWrap.classList.remove('is-page-loading');
      showError();
      return false;
    });
  }

  /* ------------------------------------------------------------------
     권호 · 쪽 이동
     ------------------------------------------------------------------ */

  function switchVolume(idx, opts) {
    opts = opts || {};
    if (idx < 0 || idx >= VOLUMES.length) idx = 0;
    if (state.booted) volLastPage[state.vol] = state.page;

    state.vol = idx;
    state.pageCount = VOLUMES[idx].pages;
    var target = opts.page != null ? opts.page : volLastPage[idx];
    state.page = clamp(Math.round(target || 1), 1, state.pageCount);
    volLastPage[idx] = state.page;
    if (!opts.keepZoom) state.zoom = 1;

    updateTabs();
    closeJump();
    showLoader();
    updateUI();
    writeHash();

    var serial = ++state.loadSerial;
    return renderPage().then(function (ok) {
      if (serial !== state.loadSerial) return;
      if (ok) updateUI();
    });
  }

  function goTo(page, opts) {
    if (!state.pageCount) return;
    opts = opts || {};
    var target = clamp(Math.round(page), 1, state.pageCount);
    if (target === state.page && !opts.force) { updateUI(); return; }
    state.page = target;
    volLastPage[state.vol] = target;
    writeHash();
    updateUI();
    if (state.zoom > 1.001) {
      els.stage.scrollLeft = 0;
      els.stage.scrollTop = 0;
    }
    renderPage();
  }

  function next() { goTo(state.page + 1); }
  function prev() { goTo(state.page - 1); }

  /* ------------------------------------------------------------------
     화면 갱신
     ------------------------------------------------------------------ */

  function updateTabs() {
    els.tabs.forEach(function (tab, i) {
      var on = i === state.vol;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
    });
  }

  function updateUI() {
    var total = state.pageCount;
    els.pageNow.textContent = String(state.page);
    els.pageTotal.textContent = total ? String(total) : '–';
    els.jumpInput.max = String(total || 1);
    els.navPrev.forEach(function (b) { b.disabled = !total || state.page <= 1; });
    els.navNext.forEach(function (b) { b.disabled = !total || state.page >= total; });
    els.zoomOut.disabled = state.zoom <= 1.001;
    els.zoomIn.disabled = state.zoom >= MAX_ZOOM - 0.001;
    els.fitBtn.setAttribute('aria-pressed', state.zoom <= 1.001 ? 'true' : 'false');
    els.fitBtn.hidden = state.zoom <= 1.001;
    els.zoomLabel.textContent = state.zoom <= 1.001 ? '맞춤' : Math.round(state.zoom * 100) + '%';
    if (document.activeElement !== els.jumpInput) els.jumpInput.value = String(state.page);
    els.live.textContent = VOLUMES[state.vol].label + ' ' + state.page + '쪽' + (total ? ', 전체 ' + total + '쪽' : '');
    els.canvas.setAttribute('aria-label', VOLUMES[state.vol].label + ' ' + state.page + '쪽');
  }

  function showLoader() {
    els.loader.classList.remove('is-error');
    els.loader.classList.add('is-on');
    els.loaderText.textContent = '불러오는 중…';
    els.retryBtn.hidden = true;
    els.canvas.classList.remove('is-ready');
    els.stageWrap.classList.remove('is-page-loading');
  }

  function hideLoader() {
    els.loader.classList.remove('is-on');
  }

  function showError() {
    els.loader.classList.add('is-on', 'is-error');
    els.loaderText.textContent = '쪽을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
    els.retryBtn.hidden = false;
  }

  /* ------------------------------------------------------------------
     확대 · 맞춤 보기
     ------------------------------------------------------------------ */

  function applyFrameSize(z) {
    var size = frameSizeFor(z);
    var cssW = size.w;
    var cssH = size.h;
    els.frame.style.width = cssW + 'px';
    els.frame.style.height = cssH + 'px';
    els.stageWrap.style.setProperty('--page-w', cssW + 'px');
    els.canvas.style.width = cssW + 'px';
    els.canvas.style.height = cssH + 'px';
    els.frame.classList.toggle('is-zoomed', z > 1.001);
    els.stageWrap.classList.toggle('is-zoomed', z > 1.001);
  }

  /* 다시 그리지 않고 크기만 바꾸는 미리보기 (핀치·휠 확대 중) */
  function previewZoom(z) {
    state.zoom = clamp(z, 1, MAX_ZOOM);
    applyFrameSize(state.zoom);
    updateUI();
  }

  function zoomTo(z) {
    if (!state.pageCount) return;
    z = clamp(z, 1, MAX_ZOOM);
    if (Math.abs(z - state.zoom) < 0.001) return;
    var stage = els.stage;
    var sr = stage.getBoundingClientRect();
    var fr = els.frame.getBoundingClientRect();
    var cx = fr.width ? (sr.left + sr.width / 2 - fr.left) / fr.width : 0.5;
    var cy = fr.height ? (sr.top + sr.height / 2 - fr.top) / fr.height : 0.5;

    state.zoom = z;
    applyFrameSize(z);

    if (z > 1.001) {
      var fr2 = els.frame.getBoundingClientRect();
      stage.scrollLeft += (fr2.left + fr2.width * cx) - (sr.left + sr.width / 2);
      stage.scrollTop += (fr2.top + fr2.height * cy) - (sr.top + sr.height / 2);
    } else {
      stage.scrollLeft = 0;
      stage.scrollTop = 0;
    }
    updateUI();
    renderPage();
  }

  function zoomIn() {
    for (var i = 0; i < ZOOM_STEPS.length; i++) {
      if (ZOOM_STEPS[i] > state.zoom + 0.001) { zoomTo(ZOOM_STEPS[i]); return; }
    }
  }

  function zoomOut() {
    var prevStep = 1;
    for (var i = 0; i < ZOOM_STEPS.length; i++) {
      if (ZOOM_STEPS[i] < state.zoom - 0.001) prevStep = ZOOM_STEPS[i];
    }
    zoomTo(prevStep);
  }

  /* ------------------------------------------------------------------
     쪽 번호 입력 이동
     ------------------------------------------------------------------ */

  function openJump() {
    if (!state.pageCount) return;
    els.jumpForm.hidden = false;
    document.documentElement.classList.add('is-jumping');
    els.pageInd.setAttribute('aria-expanded', 'true');
    els.jumpInput.max = String(state.pageCount);
    els.jumpInput.value = String(state.page);
    window.setTimeout(function () {
      try { els.jumpInput.focus(); els.jumpInput.select(); } catch (err) { /* noop */ }
    }, 0);
  }

  function closeJump() {
    if (!els.jumpForm) return;
    els.jumpForm.hidden = true;
    document.documentElement.classList.remove('is-jumping');
    els.pageInd.setAttribute('aria-expanded', 'false');
  }

  /* ------------------------------------------------------------------
     화면 가림 (창 비활성화 · 캡처 도구 전환 · PrintScreen)
     ------------------------------------------------------------------ */

  var revealTimer = null;

  function conceal() {
    if (revealTimer) { clearTimeout(revealTimer); revealTimer = null; }
    if (state.concealed) return;
    state.concealed = true;
    state.renderSerial++;
    /* 캔버스의 픽셀을 실제로 비워 화면에 남지 않게 합니다 */
    els.canvas.width = 0;
    els.canvas.height = 0;
    els.canvas.classList.remove('is-ready');
    els.stageWrap.classList.remove('is-page-loading');
    els.stageWrap.classList.add('is-concealed');
    els.privacy.setAttribute('aria-hidden', 'false');
  }

  function reveal() {
    if (revealTimer) { clearTimeout(revealTimer); revealTimer = null; }
    if (!state.concealed) return;
    state.concealed = false;
    els.stageWrap.classList.remove('is-concealed');
    els.privacy.setAttribute('aria-hidden', 'true');
    els.shield.classList.remove('is-panning');
    if (state.pageCount) renderPage();
  }

  function scheduleReveal() {
    if (!state.concealed) return;
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = window.setTimeout(function () {
      revealTimer = null;
      if (document.hidden) return;
      if (document.hasFocus() || document.visibilityState === 'visible') reveal();
    }, 180);
  }

  function copyDeter() {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(COPY_LINE).catch(function () {});
      }
    } catch (err) { /* noop */ }
  }

  /* ------------------------------------------------------------------
     키보드
     ------------------------------------------------------------------ */

  function onKeyDown(e) {
    var k = (e.key || '').toLowerCase();
    var mod = e.ctrlKey || e.metaKey;

    /* PrintScreen */
    if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
      e.preventDefault();
      conceal();
      copyDeter();
      return;
    }
    /* 개발자 도구 */
    if (e.key === 'F12' || e.code === 'F12') { e.preventDefault(); return; }

    /* 저장 · 인쇄 · 소스 보기 · 검사 · 콘솔 조합 */
    if (mod && !e.altKey) {
      if (k === 's' || k === 'p' || k === 'u') { e.preventDefault(); return; }
      if (e.shiftKey && (k === 'i' || k === 'c' || k === 'j' || k === 's' || k === 'p')) { e.preventDefault(); return; }
      if (k === 'c') { e.preventDefault(); return; }
      return; /* 다른 브라우저 단축키는 그대로 둠 */
    }

    var t = e.target;
    var inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable === true);
    if (inField) {
      if (e.key === 'Escape') { closeJump(); if (t.blur) t.blur(); e.preventDefault(); }
      return;
    }

    if (state.concealed) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reveal(); }
      return;
    }

    if (mod || e.altKey) return;

    switch (e.key) {
      case 'ArrowLeft':
      case 'PageUp':
        e.preventDefault();
        prev();
        break;
      case 'ArrowRight':
      case 'PageDown':
        e.preventDefault();
        next();
        break;
      case ' ':
        if (t && t.closest && t.closest('button, a, [role="tab"]')) return;
        e.preventDefault();
        next();
        break;
      case 'Home':
        e.preventDefault();
        goTo(1);
        break;
      case 'End':
        e.preventDefault();
        goTo(state.pageCount);
        break;
      case '+':
      case '=':
        e.preventDefault();
        zoomIn();
        break;
      case '-':
      case '_':
        e.preventDefault();
        zoomOut();
        break;
      case '0':
        e.preventDefault();
        zoomTo(1);
        break;
      case 'Escape':
        closeJump();
        break;
      default:
        break;
    }
  }

  function onKeyUp(e) {
    if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
      e.preventDefault();
      conceal();
      copyDeter();
    }
  }

  /* ------------------------------------------------------------------
     포인터 · 터치 제스처 (보호 오버레이에서 가로챔)
     ------------------------------------------------------------------ */

  var pointers = new Map();
  var gesture = null;
  var wheelTimer = null;

  function onShieldDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { els.shield.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      gesture = {
        mode: 'tap',
        startX: e.clientX, startY: e.clientY,
        startT: performance.now(),
        scrollL: els.stage.scrollLeft,
        scrollT: els.stage.scrollTop,
        moved: false
      };
    } else if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      var dist = Math.sqrt(Math.pow(pts[0].x - pts[1].x, 2) + Math.pow(pts[0].y - pts[1].y, 2));
      gesture = { mode: 'pinch', startDist: Math.max(1, dist), startZoom: state.zoom, moved: true };
    }
    e.preventDefault();
  }

  function onShieldMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!gesture) return;
    if (gesture.mode === 'pinch') {
      if (pointers.size >= 2) {
        var pts = Array.from(pointers.values());
        var dist = Math.sqrt(Math.pow(pts[0].x - pts[1].x, 2) + Math.pow(pts[0].y - pts[1].y, 2));
        previewZoom(gesture.startZoom * (dist / gesture.startDist));
      }
      e.preventDefault();
      return;
    }
    var dx = e.clientX - gesture.startX;
    var dy = e.clientY - gesture.startY;
    if (!gesture.moved && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      gesture.moved = true;
      if (state.zoom > 1.001) {
        gesture.mode = 'pan';
        els.shield.classList.add('is-panning');
      } else {
        gesture.mode = 'swipe';
      }
    }
    if (gesture.mode === 'pan') {
      els.stage.scrollLeft = gesture.scrollL - dx;
      els.stage.scrollTop = gesture.scrollT - dy;
      e.preventDefault();
    }
  }

  function onShieldUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!gesture) return;

    if (gesture.mode === 'pinch') {
      if (pointers.size < 2) {
        gesture = null;
        renderPage();
      }
      return;
    }
    if (e.type === 'pointercancel') {
      els.shield.classList.remove('is-panning');
      gesture = null;
      return;
    }

    var dx = e.clientX - gesture.startX;
    var dy = e.clientY - gesture.startY;
    var dt = performance.now() - gesture.startT;

    if (gesture.mode === 'pan') {
      els.shield.classList.remove('is-panning');
      gesture = null;
      return;
    }

    if (gesture.mode === 'swipe') {
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        if (dx < 0) next(); else prev();
      }
      gesture = null;
      return;
    }

    /* 탭: 왼쪽 32% 이전, 오른쪽 32% 다음 (맞춤 보기일 때만) */
    if (!gesture.moved && dt < 700 && pointers.size === 0 && state.zoom <= 1.001) {
      var r = els.shield.getBoundingClientRect();
      if (r.width > 0) {
        var rx = (e.clientX - r.left) / r.width;
        if (rx < 0.32) prev();
        else if (rx > 0.68) next();
      }
    }
    gesture = null;
  }

  function onShieldWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) return; /* 일반 휠은 확대 중 스크롤로 */
    e.preventDefault();
    var factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    previewZoom(state.zoom * factor);
    if (wheelTimer) clearTimeout(wheelTimer);
    wheelTimer = window.setTimeout(function () {
      wheelTimer = null;
      renderPage();
    }, 170);
  }

  /* ------------------------------------------------------------------
     복제 방지 리스너
     ------------------------------------------------------------------ */

  function bindProtection() {
    function blockAlways(e) { e.preventDefault(); return false; }
    function blockContent(e) {
      var t = e.target;
      if (t && t.tagName === 'INPUT') return;
      e.preventDefault();
      return false;
    }

    document.addEventListener('contextmenu', blockAlways, true);
    document.addEventListener('dragstart', blockAlways, true);
    document.addEventListener('drag', blockAlways, true);
    document.addEventListener('selectstart', blockContent, true);
    document.addEventListener('copy', blockContent, true);
    document.addEventListener('cut', blockContent, true);

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);

    window.addEventListener('blur', conceal);
    window.addEventListener('pagehide', conceal);
    window.addEventListener('focus', scheduleReveal);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) conceal(); else scheduleReveal();
    });
    window.addEventListener('beforeprint', conceal);
    window.addEventListener('afterprint', scheduleReveal);

    els.privacy.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      reveal();
    }, { passive: false });
    els.resumeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      reveal();
    });
  }

  /* ------------------------------------------------------------------
     UI 이벤트 연결
     ------------------------------------------------------------------ */

  function bindUI() {
    els.navPrev.forEach(function (b) { b.addEventListener('click', prev); });
    els.navNext.forEach(function (b) { b.addEventListener('click', next); });

    els.tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        if (i !== state.vol) switchVolume(i);
      });
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var dir = e.key === 'ArrowRight' ? 1 : -1;
        var ni = (i + dir + els.tabs.length) % els.tabs.length;
        els.tabs[ni].focus();
        switchVolume(ni);
      });
    });

    els.pageInd.addEventListener('click', function (e) {
      e.stopPropagation();
      if (els.jumpForm.hidden) openJump(); else closeJump();
    });

    els.jumpForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var n = parseInt(els.jumpInput.value, 10);
      closeJump();
      if (isFinite(n)) goTo(n);
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    });

    els.jumpClose.addEventListener('click', function () { closeJump(); });

    document.addEventListener('pointerdown', function (e) {
      if (!els.jumpForm.hidden && !els.pageJump.contains(e.target)) closeJump();
    }, true);

    els.zoomIn.addEventListener('click', zoomIn);
    els.zoomOut.addEventListener('click', zoomOut);
    els.fitBtn.addEventListener('click', function () { zoomTo(1); });

    els.retryBtn.addEventListener('click', function () {
      hideLoader();
      renderPage();
    });

    els.shield.addEventListener('pointerdown', onShieldDown, { passive: false });
    els.shield.addEventListener('pointermove', onShieldMove, { passive: false });
    els.shield.addEventListener('pointerup', onShieldUp);
    els.shield.addEventListener('pointercancel', onShieldUp);
    els.shield.addEventListener('wheel', onShieldWheel, { passive: false });
    els.shield.addEventListener('dragstart', function (e) { e.preventDefault(); });

    window.addEventListener('hashchange', function () {
      var h = parseHash();
      if (!h) return;
      if (h.vol !== state.vol) {
        switchVolume(h.vol, { page: h.page != null ? h.page : volLastPage[h.vol] });
      } else if (h.page != null && h.page !== state.page) {
        goTo(h.page);
      }
    });

    var resizeTimer = null;
    function onResize() {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        resizeTimer = null;
        if (state.pageCount && !state.concealed) renderPage();
      }, 110);
    }
    if (window.ResizeObserver) {
      new ResizeObserver(onResize).observe(els.stage);
    } else {
      window.addEventListener('resize', onResize);
    }
    window.addEventListener('orientationchange', function () {
      window.setTimeout(onResize, 260);
    });
  }

  /* ------------------------------------------------------------------
     시작
     ------------------------------------------------------------------ */

  function start() {
    bindUI();
    bindProtection();
    updateTabs();
    updateUI();

    var h = parseHash();
    var vol = h ? h.vol : 0;
    var page = h && h.page != null ? h.page : 1;
    switchVolume(vol, { page: page });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
