/* 2D Penthouse Lounge Map Renderer */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var STATUS = {
    working: { label: '작업 중', color: '#79c2ff' },
    meeting: { label: '회의 중', color: '#caa5ff' },
    idle:    { label: '대기',    color: '#e5b869' },
    resting: { label: '휴식',    color: '#f2b880' },
    offline: { label: '오프라인', color: '#77716a' }
  };

  var LOOKS = {
    seika: { skin: '#f3d2b8', hair: '#241916', style: 'bob',  suit: '#3f68c4', accent: '#f0e3cd' },
    kyle:  { skin: '#f0c8a8', hair: '#201918', style: 'short', suit: '#4a5568', accent: '#e2e8f0' },
    cloie: { skin: '#f6d8c2', hair: '#3b241c', style: 'wave', suit: '#7c4d6b', accent: '#f5e1ee' },
    aika:  { skin: '#f5d5be', hair: '#231715', style: 'long', suit: '#5b4269', accent: '#f3e5f5' },
    peika: { skin: '#f2cfb5', hair: '#2c201b', style: 'pony', suit: '#3a5f58', accent: '#e0f2ef' },
    reika: { skin: '#f4d3bc', hair: '#291a20', style: 'bun',  suit: '#52487a', accent: '#ebe6fa' }
  };

  // 정규화 좌표 (0..1, 0..1) — 넓은 라운지·창가·1.5배 히노키탕
  var ANCHORS = {
    main: [
      [0.145, 0.79], [0.28, 0.78], [0.225, 0.79], [0.46, 0.77], [0.55, 0.86], [0.51, 0.82]
    ],
    work: [
      [0.36, 0.84], [0.46, 0.86], [0.54, 0.83], [0.28, 0.82], [0.52, 0.88]
    ],
    meet: [
      [0.27, 0.75], [0.51, 0.74], [0.35, 0.73], [0.44, 0.75], [0.56, 0.76]
    ]
  };

  var ROOMS = {
    main: { label: '라운지', icon: '🔥', cx: 0.22, cy: 0.84 },
    work: { label: '히노키탕', icon: '♨️', cx: 0.79, cy: 0.68 },
    meet: { label: '비 오는 창가', icon: '🌧️', cx: 0.46, cy: 0.74 }
  };

  var opts = {};
  var canvas, overlay, pinsEl, g, ro;
  var people = {}, tags = {}, tagSig = '';
  var running = false, raf = 0, lastT = 0, motionOn = true;
  var seikaMode = 'auto';
  var lastW = 0, lastH = 0;

  var cam = { zoom: 1, panX: 0, panY: 0 };
  var camTween = null;
  var bgRect = { x: 0, y: 0, w: 1600, h: 900 };

  var bgImg = new Image(); bgImg.src = 'assets/lounge-2d-bg.png?v=36';
  function loadImg(src) { var im = new Image(); im.src = src + '?v=36'; return im; }
  var SPRITES = {
    seika: {
      work: loadImg('assets/avatars/seika-sheet-work.png'),
      rest: loadImg('assets/avatars/seika-sheet-sit.png'),
      walk: loadImg('assets/avatars/seika-sheet-walk.png'),
      hinoki: loadImg('assets/avatars/seika-sheet-hinoki.png'),
      lie: loadImg('assets/avatars/seika-sheet-lie.png')
    },
    aika: {
      work: loadImg('assets/avatars/aika-sprite-working.png'),
      rest: loadImg('assets/avatars/aika-sprite-resting.png'),
      walk: loadImg('assets/avatars/aika-sprite-working.png'),
      hinoki: loadImg('assets/avatars/aika-sprite-pool.png'),
      lie: loadImg('assets/avatars/aika-sprite-resting.png')
    },
    reika: {
      work: loadImg('assets/avatars/leika-sheet-work.png'),
      rest: loadImg('assets/avatars/leika-sheet-sit.png'),
      walk: loadImg('assets/avatars/leika-sheet-walk.png'),
      hinoki: loadImg('assets/avatars/leika-sheet-hinoki.png'),
      lie: loadImg('assets/avatars/leika-sheet-lie.png')
    },
    cloie: {
      work: loadImg('assets/avatars/cloie-sheet-work.png'),
      rest: loadImg('assets/avatars/cloie-sheet-sit.png'),
      walk: loadImg('assets/avatars/cloie-sheet-walk.png'),
      hinoki: loadImg('assets/avatars/cloie-sheet-hinoki.png'),
      lie: loadImg('assets/avatars/cloie-sheet-lie.png')
    },
    peika: {
      work: loadImg('assets/avatars/peika-sheet-work.png'),
      rest: loadImg('assets/avatars/peika-sheet-sit.png'),
      walk: loadImg('assets/avatars/peika-sheet-walk.png'),
      hinoki: loadImg('assets/avatars/peika-sheet-hinoki.png'),
      lie: loadImg('assets/avatars/peika-sheet-lie.png')
    },
    kyle: {
      work: loadImg('assets/avatars/kyle-sheet-work.png'),
      rest: loadImg('assets/avatars/kyle-sheet-sit.png'),
      walk: loadImg('assets/avatars/kyle-sheet-walk.png'),
      hinoki: loadImg('assets/avatars/kyle-sheet-hinoki.png'),
      lie: loadImg('assets/avatars/kyle-sheet-lie.png')
    }
  };

  function seikaLook(st) {
    var mode = seikaMode;
    if (mode === 'auto') mode = (st === 'working' || st === 'meeting') ? 'working' : 'resting';
    return mode === 'working' ? 'work' : 'rest';
  }

  function hexRgb(h) {
    h = (h || '#888').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(h, a) { var c = hexRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function shade(h, k) {
    var c = hexRgb(h);
    var f = function (v) { return Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); };
    return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
  }

  function computeBgRect() {
    var w = lastW || 1280, h = lastH || 720;
    var iw = (bgImg.complete && bgImg.naturalWidth) ? bgImg.naturalWidth : 1408;
    var ih = (bgImg.complete && bgImg.naturalHeight) ? bgImg.naturalHeight : 768;
    var sc = Math.max(w / iw, h / ih);
    var bw = iw * sc, bh = ih * sc;
    bgRect = {
      x: (w - bw) * 0.5,
      y: (h - bh) * 0.62,
      w: bw,
      h: bh
    };
  }

  function P(nx, ny) {
    return {
      x: bgRect.x + nx * bgRect.w,
      y: bgRect.y + ny * bgRect.h
    };
  }

  function anchorFor(room, idx) {
    var list = ANCHORS[room] || ANCHORS.main;
    return list[idx % list.length];
  }

  function clampCam() {
    var w = lastW || 1280, h = lastH || 720;
    var minZ = 1, maxZ = 2.2;
    cam.zoom = Math.max(minZ, Math.min(maxZ, cam.zoom));
    var maxPanX = Math.max(0, (bgRect.w * cam.zoom - w) * 0.5 + 40);
    var maxPanY = Math.max(0, (bgRect.h * cam.zoom - h) * 0.5 + 40);
    cam.panX = Math.max(-maxPanX, Math.min(maxPanX, cam.panX));
    cam.panY = Math.max(-maxPanY, Math.min(maxPanY, cam.panY));
  }

  function setZoom(z, cx, cy) {
    var w = lastW || 1280, h = lastH || 720;
    cx = cx == null ? w * 0.5 : cx;
    cy = cy == null ? h * 0.5 : cy;
    var prev = cam.zoom;
    var next = Math.max(1, Math.min(2.2, z));
    var ratio = next / prev;
    cam.panX = cx - (cx - cam.panX) * ratio;
    cam.panY = cy - (cy - cam.panY) * ratio;
    cam.zoom = next;
    clampCam();
    layoutOverlay();
  }

  function resetCam(animate) {
    if (!animate) { cam.zoom = 1; cam.panX = 0; cam.panY = 0; layoutOverlay(); return; }
    camTween = {
      sx: cam.panX, sy: cam.panY, sz: cam.zoom,
      tx: 0, ty: 0, tz: 1,
      t: 0, dur: 0.35
    };
  }

  function focusRoom(room) {
    var r = ROOMS[room];
    if (!r) return;
    var pt = P(r.cx, r.cy);
    var w = lastW || 1280, h = lastH || 720;
    var tz = 1.25;
    var tx = w * 0.5 - pt.x * tz;
    var ty = h * 0.55 - pt.y * tz;
    camTween = { sx: cam.panX, sy: cam.panY, sz: cam.zoom, tx: tx, ty: ty, tz: tz, t: 0, dur: 0.38 };
  }

  function spaPos(p) {
    var st = p.status || 'idle';
    if (p.id === 'peika' && (st === 'idle' || st === 'resting')) return { x: 0.755, y: 0.655, inWater: 'hinoki' };
    if (p.id === 'aika' && (st === 'idle' || st === 'resting')) return { x: 0.825, y: 0.655, inWater: 'hinoki' };
    if (p.id === 'reika' && (st === 'idle' || st === 'resting')) return { x: 0.895, y: 0.648, inWater: 'hinoki' };
    if (p.id === 'cloie' && (st === 'idle' || st === 'resting')) return { x: 0.435, y: 0.605, inWater: 'bed' };
    return null;
  }

  function placePerson(p, instant) {
    var spa = spaPos(p);
    if (spa) {
      p.x = spa.x; p.y = spa.y; p.tx = spa.x; p.ty = spa.y; p.moving = false;
      return;
    }
    var a = anchorFor(p.room || 'main', p.slot);
    var jx = ((p.slot % 3) - 1) * 0.012;
    var jy = (((p.slot + 1) % 2) - 0.5) * 0.01;
    var tx = Math.max(0.14, Math.min(0.56, a[0] + jx));
    var ty = Math.max(0.72, Math.min(0.89, a[1] + jy));
    if (instant) {
      p.x = tx; p.y = ty; p.tx = tx; p.ty = ty; p.moving = false;
    } else {
      p.tx = tx; p.ty = ty; p.moving = true;
    }
  }

  function drawFireplaceFX(g2, t) {
    var fp = P(0.058, 0.53);
    var sc = bgRect.w / 1408;
    var pulse = 0.85 + Math.sin(t * 6.5) * 0.1 + Math.sin(t * 11.7) * 0.05;

    g2.save();
    g2.globalCompositeOperation = 'lighter';

    // 벽난로 내부 은은한 불빛 광휘만 유지 (가짜 삼각형 불꽃 제거)
    var gr = g2.createRadialGradient(fp.x, fp.y, 4 * sc, fp.x, fp.y - 6 * sc, 125 * sc * pulse);
    gr.addColorStop(0, 'rgba(255,180,80,0.30)');
    gr.addColorStop(0.45, 'rgba(255,105,30,0.14)');
    gr.addColorStop(1, 'rgba(255,80,20,0)');
    g2.fillStyle = gr;
    g2.beginPath(); g2.arc(fp.x, fp.y - 6 * sc, 125 * sc * pulse, 0, TAU); g2.fill();

    // 히노키탕 은은한 김
    var stPos = P(0.84, 0.61);
    for (var k = 0; k < 3; k++) {
      var sx = stPos.x + (k - 1) * 32 * sc + Math.sin(t * 0.9 + k * 2) * 10 * sc;
      var sy = stPos.y - ((t * 12 + k * 24) % 48) * sc;
      var sa = Math.max(0, 0.14 * (1 - ((t * 12 + k * 24) % 48) / 48));
      var sg = g2.createRadialGradient(sx, sy, 2 * sc, sx, sy, 34 * sc);
      sg.addColorStop(0, 'rgba(255,235,215,' + sa.toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(255,235,215,0)');
      g2.fillStyle = sg;
      g2.beginPath(); g2.arc(sx, sy, 34 * sc, 0, TAU); g2.fill();
    }

    g2.restore();

    // 창밖 잔잔한 빗줄기
    var w0 = P(0.30, 0.23), w1 = P(0.855, 0.64);
    g2.save();
    g2.beginPath();
    g2.rect(w0.x, w0.y, w1.x - w0.x, w1.y - w0.y);
    g2.clip();
    g2.strokeStyle = 'rgba(195,215,245,0.22)';
    g2.lineWidth = Math.max(0.8, 1.1 * sc);
    for (var r = 0; r < 55; r++) {
      var rx = w0.x + (((r * 73.1 + t * 28) % 100) / 100) * (w1.x - w0.x);
      var ry = w0.y + (((r * 37.7 + t * 185) % 100) / 100) * (w1.y - w0.y);
      g2.beginPath();
      g2.moveTo(rx, ry);
      g2.lineTo(rx - 3.5 * sc, ry + 15 * sc);
      g2.stroke();
    }
    g2.restore();
  }

  function charHeightPx(p) {
    var spa = spaPos(p);
    if (spa) return spa.inWater === 'bed' ? bgRect.h * 0.145 : bgRect.h * 0.155;
    var depth = 0.86 + Math.max(0, p.y - 0.71) * 1.15;
    if (p.id === 'seika' && seikaLook(p.status) === 'rest' && !p.moving) {
      return bgRect.h * 0.34 * depth;
    }
    return bgRect.h * 0.40 * depth;
  }

  function rr(g2, x, y, w, h, r) {
    g2.beginPath();
    if (g2.roundRect) { g2.roundRect(x, y, w, h, r); g2.fill(); return; }
    g2.moveTo(x + r, y);
    g2.lineTo(x + w - r, y); g2.quadraticCurveTo(x + w, y, x + w, y + r);
    g2.lineTo(x + w, y + h - r); g2.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g2.lineTo(x + r, y + h); g2.quadraticCurveTo(x, y + h, x, y + h - r);
    g2.lineTo(x, y + r); g2.quadraticCurveTo(x, y, x + r, y);
    g2.fill();
  }

  function drawSpriteElastic(g2, img, dx, dy, dw, dh, t, seed, isSpa, isMoving) {
    if (!motionOn) {
      g2.drawImage(img, dx, dy, dw, dh);
      return;
    }
    var sw = img.naturalWidth, sh = img.naturalHeight;
    // 어깨(0~0.245)는 완전 고정, 가슴 라인만 타겟팅
    var y0 = isSpa ? 0.56 : 0.248;
    var y1 = isSpa ? 0.86 : 0.352;
    var freq = isMoving ? 5.6 : (isSpa ? 3.2 : 2.6);
    var amp = (isMoving ? 0.015 : (isSpa ? 0.018 : 0.010)) * dh;
    var phase = t * freq + seed;
    // 중력 방향으로 아래로 출렁이다가 탄력 있게 복원 (양수 = 아래쪽 처짐 강조)
    var wave = Math.sin(phase) * 0.7 + Math.sin(phase * 2.0 + 0.6) * 0.3;
    var shift = wave * amp;

    // 상단 고정 (머리/어깨 — 전혀 안 움직임)
    g2.drawImage(img, 0, 0, sw, sh * y0, dx, dy, dw, dh * y0 + 1.5);
    // 가슴 밴드 40단계 초정밀 스트립
    var steps = 40;
    for (var i = 0; i < steps; i++) {
      var u0 = i / steps, u1 = (i + 1) / steps;
      var sy0 = sh * (y0 + (y1 - y0) * u0);
      var sy1 = sh * (y0 + (y1 - y0) * u1);
      var env0 = Math.sin(Math.PI * u0);
      var env1 = Math.sin(Math.PI * u1);
      var dy0 = dy + dh * (y0 + (y1 - y0) * u0) + env0 * shift;
      var dy1 = dy + dh * (y0 + (y1 - y0) * u1) + env1 * shift;
      // 미세한 수평 탄력 팽창
      var wx = env0 * (wave * 0.008 * dw);
      g2.drawImage(img, 0, sy0, sw, Math.max(1, sy1 - sy0), dx - wx * 0.5, dy0, dw + wx, Math.max(1.5, dy1 - dy0 + 1.8));
    }
    // 하단 고정 (허리/치마/다리 — 소파나 바닥은 전혀 안 움직임)
    g2.drawImage(img, 0, sh * y1, sw, sh * (1 - y1), dx, dy + dh * y1 - 1.0, dw, dh * (1 - y1) + 1.0);
  }

  function drawAgent(g2, a, t) {
    var spa = spaPos(a);
    var pxPos = spa ? P(spa.x, spa.y) : P(a.x, a.y);
    var pt = pxPos;
    var ch = charHeightPx(a);
    var st = a.status || 'idle';
    var stc = (STATUS[st] || STATUS.idle).color;

    if (spa) {
      var spSet = SPRITES[a.id] || SPRITES.aika;
      if (spa.inWater === 'bed') {
        var imgBed = spSet.lie || spSet.rest;
        g2.save();
        g2.translate(pt.x, pt.y);
        g2.scale(-1, 1);
        if (imgBed.complete && imgBed.naturalWidth > 0) {
          var pwB = ch * (imgBed.naturalWidth / imgBed.naturalHeight);
          g2.shadowColor = 'rgba(0,0,0,0.45)';
          g2.shadowBlur = 10;
          g2.shadowOffsetY = 3;
          g2.drawImage(imgBed, -pwB * 0.5, -ch, pwB, ch);
        }
        g2.restore();
        return;
      }
      var imgSpa = spSet.hinoki;
      var bobSpa = Math.sin(t * 1.8 + a.seed) * ch * 0.016;
      g2.save();
      g2.translate(pt.x, pt.y + bobSpa);
      if (imgSpa.complete && imgSpa.naturalWidth > 0) {
        var pwS = ch * (imgSpa.naturalWidth / imgSpa.naturalHeight);
        drawSpriteElastic(g2, imgSpa, -pwS * 0.5, -ch, pwS, ch, t, a.seed, true, false);
        // 잔잔한 물결 링
        g2.save();
        g2.scale(1, 0.28);
        var r1 = pwS * (0.48 + Math.sin(t * 2.2) * 0.04);
        g2.strokeStyle = spa.inWater === 'pool' ? 'rgba(130,230,245,0.45)' : 'rgba(255,220,170,0.42)';
        g2.lineWidth = 1.6;
        g2.beginPath(); g2.arc(0, 0, r1, 0, TAU); g2.stroke();
        g2.strokeStyle = spa.inWater === 'pool' ? 'rgba(130,230,245,0.22)' : 'rgba(255,220,170,0.20)';
        g2.beginPath(); g2.arc(0, 0, r1 * 1.28, 0, TAU); g2.stroke();
        g2.restore();
      }
      g2.restore();
      return;
    }

    // 바닥 그림자
    var shW = ch * 0.22;
    var sh = g2.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, shW);
    sh.addColorStop(0, 'rgba(0,0,0,0.62)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g2.save();
    g2.translate(pt.x, pt.y);
    g2.scale(1, 0.32);
    g2.fillStyle = sh;
    g2.beginPath(); g2.arc(0, 0, shW, 0, TAU); g2.fill();
    g2.restore();

    // 발치 상태 링
    g2.save();
    g2.translate(pt.x, pt.y);
    g2.scale(1, 0.34);
    g2.strokeStyle = rgba(stc, 0.58);
    g2.lineWidth = 1.6;
    g2.beginPath(); g2.arc(0, 0, shW * 1.15, 0, TAU); g2.stroke();
    g2.restore();

    var bob = 0;
    if (a.moving) bob = Math.abs(Math.sin(a.phase * 9)) * ch * 0.025;
    else if (motionOn) bob = (Math.sin(t * 1.6 + a.seed) * 0.5 + 0.5) * ch * 0.008;

    if (SPRITES[a.id]) {
      var isWork = a.id === 'seika' ? (seikaLook(st) === 'work') : (st === 'working' || st === 'meeting');
      var set = SPRITES[a.id];
      var photo = a.moving ? set.walk : (isWork ? set.work : set.rest);
      g2.save();
      g2.translate(pt.x, pt.y - bob);
      if (a.face < 0) g2.scale(-1, 1);
      if (a.moving) g2.rotate(Math.sin(a.phase * 9) * 0.022);
      if (photo.complete && photo.naturalWidth > 0) {
        var pw = ch * (photo.naturalWidth / photo.naturalHeight);
        g2.shadowColor = 'rgba(0,0,0,0.6)';
        g2.shadowBlur = 14;
        g2.shadowOffsetY = 4;
        drawSpriteElastic(g2, photo, -pw * 0.5, -ch, pw, ch, t, a.seed, false, a.moving);
      }
      g2.restore();
      return;
    }

    // 나머지 4인(제리·클로이·페이카·레이카) 2D 캐릭터
    var look = LOOKS[a.id] || LOOKS.kyle;
    var s = ch / 1.68;
    var swing = a.moving ? Math.sin(a.phase * 9) : 0;

    g2.save();
    g2.translate(pt.x, pt.y - bob);
    g2.scale(s, s);
    if (a.face < 0) g2.scale(-1, 1);

    // 다리 & 신발
    g2.fillStyle = '#20242f';
    rr(g2, -0.11 + swing * 0.03, -0.44, 0.09, 0.42, 0.045);
    rr(g2, 0.02 - swing * 0.03, -0.44, 0.09, 0.42, 0.045);
    g2.fillStyle = '#14161c';
    rr(g2, -0.12 + swing * 0.03, -0.06, 0.11, 0.07, 0.03);
    rr(g2, 0.01 - swing * 0.03, -0.06, 0.11, 0.07, 0.03);

    // 하의
    g2.fillStyle = shade(look.suit, -0.55);
    rr(g2, -0.15, -0.60, 0.30, 0.22, 0.05);

    // 상의
    var gr2 = g2.createLinearGradient(-0.2, -1.05, 0.2, -0.6);
    gr2.addColorStop(0, shade(look.suit, 0.08));
    gr2.addColorStop(1, shade(look.suit, -0.28));
    g2.fillStyle = gr2;
    g2.beginPath();
    g2.moveTo(-0.20, -1.02);
    g2.quadraticCurveTo(0, -1.08, 0.20, -1.02);
    g2.lineTo(0.17, -0.62);
    g2.quadraticCurveTo(0, -0.58, -0.17, -0.62);
    g2.closePath(); g2.fill();

    // 셔츠 깃
    g2.fillStyle = '#f3ece0';
    g2.beginPath();
    g2.moveTo(-0.07, -1.05); g2.lineTo(0, -0.86); g2.lineTo(0.07, -1.05);
    g2.closePath(); g2.fill();

    // 팔
    g2.fillStyle = shade(look.suit, -0.1);
    rr(g2, -0.25, -0.98, 0.075, 0.34 + swing * 0.02, 0.035);
    rr(g2, 0.175, -0.98, 0.075, 0.34 - swing * 0.02, 0.035);

    // 머리 & 헤어
    var hx = 0, hy = -1.29, hr = 0.295;
    g2.fillStyle = shade(look.skin, -0.08);
    rr(g2, -0.045, -1.12, 0.09, 0.08, 0.02);
    g2.fillStyle = shade(look.hair, -0.12);
    g2.beginPath(); g2.ellipse(hx, hy - hr * 0.05, hr * 1.05, hr * 1.02, 0, 0, TAU); g2.fill();
    g2.fillStyle = look.skin;
    g2.beginPath(); g2.ellipse(hx, hy, hr, hr * 1.04, 0, 0, TAU); g2.fill();
    g2.fillStyle = look.hair;
    g2.beginPath();
    g2.ellipse(hx, hy - 0.035, hr * 1.02, hr * 0.99, 0, Math.PI * 1.02, Math.PI * 1.98);
    g2.lineTo(hx + hr * 1.0, hy + hr * 0.12);
    g2.quadraticCurveTo(hx + hr * 0.55, hy - hr * 0.18, hx + hr * 0.14, hy - hr * 0.02);
    g2.quadraticCurveTo(hx - hr * 0.35, hy - hr * 0.22, hx - hr * 1.0, hy + hr * 0.1);
    g2.closePath(); g2.fill();

    // 눈·입
    g2.fillStyle = '#241713';
    g2.beginPath(); g2.ellipse(hx - 0.092, hy + 0.075, 0.026, 0.033, 0, 0, TAU); g2.fill();
    g2.beginPath(); g2.ellipse(hx + 0.092, hy + 0.075, 0.026, 0.033, 0, 0, TAU); g2.fill();
    g2.strokeStyle = 'rgba(160,80,70,.65)'; g2.lineWidth = 0.012;
    g2.beginPath(); g2.arc(hx, hy + 0.155, 0.026, 0.35, Math.PI - 0.35); g2.stroke();

    g2.restore();
  }

  /* =========================================================
     오버레이 태그 · 말풍선 · 핀
     ========================================================= */
  var showBubbles = {};
  function buildTags() {
    if (!overlay) return;
    overlay.innerHTML = '';
    tags = {};
    Object.keys(people).forEach(function (id) {
      var p = people[id];
      var wrap = document.createElement('div');
      wrap.className = 'mwrap' + (p.hero ? ' is-hero' : '');

      var tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'mtag';
      if (SPRITES[p.id]) {
        tag.innerHTML =
          '<span class="mring"><img src="' + (p.avatar || '') + '" alt="" /><i class="ring"></i></span>' +
          '<span class="mcard">' +
          '  <span class="mtop"><b class="mname">' + p.name + '</b></span>' +
          '  <span class="mbot"><i class="mdot"></i><span class="mst">대기</span></span>' +
          '</span>';
      } else {
        tag.innerHTML = '<span class="mname">' + p.name + '</span><span class="mst">대기</span>';
      }
      tag.addEventListener('click', function (e) { e.stopPropagation(); if (opts.onSelect) opts.onSelect(id); });
      tag.addEventListener('mouseenter', function () { showBubbles[id] = true; updateTagContent(); });
      tag.addEventListener('mouseleave', function () { delete showBubbles[id]; updateTagContent(); });

      var bub = document.createElement('div');
      bub.className = 'mbub';
      wrap.appendChild(tag);
      wrap.appendChild(bub);
      overlay.appendChild(wrap);
      tags[id] = { wrap: wrap, tag: tag, bub: bub, w: 170 };
    });
  }

  function updateTagContent() {
    Object.keys(tags).forEach(function (id) {
      var p = people[id], o = tags[id];
      if (!p || !o) return;
      var st = p.status || 'idle';
      var stInfo = STATUS[st] || STATUS.idle;
      var stEl = o.tag.querySelector('.mst');
      if (stEl) {
        stEl.textContent = (id === 'seika') ? (seikaLook(st) === 'work' ? '작업 중' : '휴식') : stInfo.label;
        stEl.style.color = stInfo.color;
      }
      var dot = o.tag.querySelector('.mdot');
      if (dot) dot.style.background = stInfo.color;
      var ring = o.tag.querySelector('.ring');
      if (ring) ring.style.borderColor = stInfo.color;
      if (id === 'seika') {
        var avImg = o.tag.querySelector('.mring img');
        var wantAv = (seikaLook(p.status) === 'work' ? 'assets/avatars/seika-working.jpg' : 'assets/avatars/seika-resting.jpg') + '?v=36';
        if (avImg && avImg.getAttribute('src') !== wantAv) avImg.setAttribute('src', wantAv);
      } else if (SPRITES[id]) {
        var avImgA = o.tag.querySelector('.mring img');
        var isWorkA = (p.status === 'working' || p.status === 'meeting');
        var prefix = id === 'reika' ? 'leika' : id;
        var wantAvA = 'assets/avatars/' + prefix + (isWorkA ? '-working.jpg' : '-resting.jpg') + '?v=36';
        if (avImgA && avImgA.getAttribute('src') !== wantAvA) avImgA.setAttribute('src', wantAvA);
      }
      o.wrap.classList.toggle('is-offline', st === 'offline');
      var txt = p.bubble || '';
      if (o.bub.textContent !== txt) o.bub.textContent = txt;
      o.bub.classList.toggle('on', !!txt && !!showBubbles[id]);
    });
  }

  var lastLayout = 0;
  function layoutOverlay() {
    var now = performance.now();
    if (now - lastLayout < 33) return;
    lastLayout = now;
    var placed = [];
    var keys = Object.keys(tags);
    keys.sort(function (a, b) { return (people[b] ? people[b].y : 0) - (people[a] ? people[a].y : 0); });
    keys.forEach(function (id) {
      var p = people[id], o = tags[id];
      if (!p || !o) return;
      var spa = spaPos(p);
      var pt = spa ? P(spa.x, spa.y) : P(p.x, p.y);
      var ch = charHeightPx(p);
      var headY = pt.y - ch - 12;
      var sx = pt.x * cam.zoom + cam.panX;
      var sy = headY * cam.zoom + cam.panY;
      var tw = (p.hero || p.id === 'aika' || p.id === 'reika') ? 156 : 106;
      var th = (p.hero || p.id === 'aika' || p.id === 'reika') ? 46 : 28;
      for (var pass = 0; pass < 3; pass++) {
        for (var k = 0; k < placed.length; k++) {
          var r = placed[k];
          if (sx - tw * 0.5 < r.x + r.w && sx + tw * 0.5 > r.x && sy - th < r.y + r.h && sy > r.y) {
            sy = r.y - 6;
          }
        }
      }
      placed.push({ x: sx - tw * 0.5, y: sy - th, w: tw, h: th });
      o.wrap.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
      o.wrap.style.zIndex = (1000 + Math.round(p.y * 100)).toString();
      var bw = o.w || 170;
      o.bub.style.transform = 'translate(' + (-bw * 0.5).toFixed(1) + 'px, -78px)';
      o.bub.style.width = bw + 'px';
    });
  }

  function buildPins() {
    if (!pinsEl) return;
    pinsEl.innerHTML = '';
    Object.keys(ROOMS).forEach(function (id) {
      var r = ROOMS[id];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mpin';
      b.innerHTML = '<span>' + r.icon + '</span>' + r.label;
      b.addEventListener('click', function () { focusRoom(id); if (opts.onRoom) opts.onRoom(id); });
      pinsEl.appendChild(b);
      var pt = P(r.cx, r.cy);
      b.style.left = (pt.x * cam.zoom + cam.panX).toFixed(1) + 'px';
      b.style.top = ((pt.y + 18) * cam.zoom + cam.panY).toFixed(1) + 'px';
    });
  }

  function layoutPins() {
    if (!pinsEl) return;
    var btns = pinsEl.querySelectorAll('.mpin');
    var keys = Object.keys(ROOMS);
    for (var i = 0; i < btns.length && i < keys.length; i++) {
      var r = ROOMS[keys[i]];
      var pt = P(r.cx, r.cy);
      btns[i].style.left = (pt.x * cam.zoom + cam.panX).toFixed(1) + 'px';
      btns[i].style.top = ((pt.y + 18) * cam.zoom + cam.panY).toFixed(1) + 'px';
    }
  }

  /* =========================================================
     루프 · 입력
     ========================================================= */
  function stepAgents(dt, t) {
    Object.keys(people).forEach(function (id) {
      var p = people[id];
      if (spaPos(p)) { p.moving = false; return; }
      if (!motionOn) { p.moving = false; return; }
      if (p.moving) {
        var dx = p.tx - p.x, dy = p.ty - p.y;
        var dist = Math.hypot(dx, dy);
        if (dist < 0.003) {
          p.x = p.tx; p.y = p.ty; p.moving = false;
          p.nextWander = 6 + Math.random() * 10;
        } else {
          var spd = 0.032 * dt;
          var step = Math.min(dist, spd);
          p.x += (dx / dist) * step;
          p.y += (dy / dist) * step;
          p.face = dx >= 0 ? 1 : -1;
          p.phase += dt * 1.4;
        }
      } else {
        p.nextWander -= dt;
        if (p.nextWander <= 0) {
          var a = anchorFor(p.room || 'main', p.slot);
          p.tx = Math.max(0.14, Math.min(0.56, a[0] + (Math.random() - 0.5) * 0.03));
          p.ty = Math.max(0.72, Math.min(0.91, a[1] + (Math.random() - 0.5) * 0.018));
          p.moving = true;
        }
      }
    });
  }

  function loop(now) {
    if (!running) return;
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
    lastT = now;
    var t = now / 1000;

    if (camTween) {
      camTween.t += dt;
      var k = Math.min(1, camTween.t / camTween.dur);
      var e = 1 - Math.pow(1 - k, 3);
      cam.panX = camTween.sx + (camTween.tx - camTween.sx) * e;
      cam.panY = camTween.sy + (camTween.ty - camTween.sy) * e;
      cam.zoom = camTween.sz + (camTween.tz - camTween.sz) * e;
      clampCam();
      if (k >= 1) camTween = null;
    }

    stepAgents(dt, t);

    var dpr = Math.min(2, window.devicePixelRatio || 1);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#090605';
    g.fillRect(0, 0, lastW, lastH);

    g.save();
    g.translate(cam.panX, cam.panY);
    g.scale(cam.zoom, cam.zoom);

    if (bgImg.complete && bgImg.naturalWidth > 0) {
      g.drawImage(bgImg, bgRect.x, bgRect.y, bgRect.w, bgRect.h);
    }

    drawFireplaceFX(g, t);

    var list = Object.keys(people).map(function (id) { return people[id]; });
    list.sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i < list.length; i++) drawAgent(g, list[i], t);

    g.restore();
    layoutOverlay();
    layoutPins();
    raf = requestAnimationFrame(loop);
  }

  function bindEvents() {
    var dragging = false, sx = 0, sy = 0, px0 = 0, py0 = 0;
    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; sx = e.clientX; sy = e.clientY; px0 = cam.panX; py0 = cam.panY;
      camTween = null;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    });
    window.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      cam.panX = px0 + (e.clientX - sx);
      cam.panY = py0 + (e.clientY - sy);
      clampCam();
      layoutOverlay();
      layoutPins();
    });
    window.addEventListener('pointerup', function () { dragging = false; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = canvas.getBoundingClientRect();
      setZoom(cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    canvas.addEventListener('click', function (e) {
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 6) return;
      var r = canvas.getBoundingClientRect();
      var mx = (e.clientX - r.left - cam.panX) / cam.zoom;
      var my = (e.clientY - r.top - cam.panY) / cam.zoom;
      var list = Object.keys(people).map(function (id) { return people[id]; });
      for (var i = list.length - 1; i >= 0; i--) {
        var p = list[i];
        var pt = P(p.x, p.y);
        var ch = charHeightPx(p);
        if (Math.abs(mx - pt.x) < ch * 0.25 && my >= pt.y - ch && my <= pt.y + 10) {
          if (opts.onSelect) opts.onSelect(p.id);
          return;
        }
      }
    });
  }

  function resize() {
    if (!canvas || !canvas.parentElement) return;
    var r = canvas.parentElement.getBoundingClientRect();
    var w = Math.max(320, Math.round(r.width));
    var h = Math.max(240, Math.round(r.height));
    lastW = w; lastH = h;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    g = canvas.getContext('2d');
    computeBgRect();
    clampCam();
    buildPins();
    layoutOverlay();
  }

  var M = {
    init: function (o) {
      opts = o || {};
      canvas = o.canvas;
      overlay = o.overlay;
      pinsEl = o.pins;
      g = canvas.getContext('2d');
      people = {}; tags = {}; tagSig = '';
      lastW = 0; lastH = 0; camTween = null; motionOn = true;
      cam.zoom = 1; cam.panX = 0; cam.panY = 0;
      bindEvents();
      if (window.ResizeObserver) {
        ro = new ResizeObserver(function () { resize(); });
        ro.observe(canvas.parentElement);
      }
      bgImg.onload = function () { computeBgRect(); clampCam(); layoutOverlay(); layoutPins(); };
      resize();
      running = true;
      lastT = 0;
      raf = requestAnimationFrame(loop);
      return M;
    },
    setAgents: function (list) {
      var seen = {};
      list.forEach(function (a, i) {
        seen[a.id] = 1;
        var p = people[a.id];
        var isNew = !p;
        if (isNew) {
          p = people[a.id] = {
            id: a.id, slot: i, x: 0, y: 0, tx: 0, ty: 0, face: 1,
            phase: Math.random() * 3, seed: Math.random() * TAU,
            nextWander: 4 + Math.random() * 8, moving: false
          };
        }
        var prevSpa = isNew ? null : spaPos(p);
        var roomChanged = !isNew && (p.room !== (a.room || 'main'));
        p.name = a.name; p.role = a.role; p.hero = !!a.hero; p.avatar = a.avatar;
        p.status = a.status; p.task = a.task; p.updatedAt = a.updatedAt;
        p.bubble = a.task || '';
        p.room = a.room || 'main';
        var nowSpa = spaPos(p);
        if (isNew) placePerson(p, true);
        else if (roomChanged || (!!prevSpa !== !!nowSpa)) placePerson(p, false);
      });
      Object.keys(people).forEach(function (id) { if (!seen[id]) delete people[id]; });
      var sig = Object.keys(people).join(',');
      if (sig !== tagSig) { tagSig = sig; buildTags(); }
      updateTagContent();
      layoutOverlay();
    },
    setMotion: function (on) {
      motionOn = !!on;
      if (!motionOn) Object.keys(people).forEach(function (k) { people[k].moving = false; });
    },
    setSeikaMode: function (m) { seikaMode = m || 'auto'; updateTagContent(); },
    reset: function () { resetCam(true); },
    zoomBy: function (k) { setZoom(cam.zoom * k); },
    focusRoom: focusRoom,
    resize: resize,
    destroy: function () {
      running = false;
      cancelAnimationFrame(raf);
      if (ro) { ro.disconnect(); ro = null; }
      window.removeEventListener('resize', resize);
      if (overlay) overlay.innerHTML = '';
      if (pinsEl) pinsEl.innerHTML = '';
      people = {}; tags = {}; tagSig = '';
      lastW = 0; lastH = 0;
    }
  };

  window.PenthouseMap = M;
})();
