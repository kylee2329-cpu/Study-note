/* =========================================================
   map.js — 야경 펜트하우스 3D 아이소메트릭 오피스 맵
   - 손으로 그린 Canvas 2.5D 아이소메트릭 (의존성 없음)
   - 라운지(벽난로·촛불·코냑 가죽 소파) · 작업실 · 회의실
   - 6인 비서 이동·말풍선·이름표 · 카메라 팬/줌/리셋
   - 정적 레이어는 오프스크린 캐시, 불꽃·아바타만 매 프레임
   ========================================================= */
(function (global) {
  'use strict';

  var AX = Math.cos(Math.PI / 6), AY = 0.5;
  var TAU = Math.PI * 2;

  var W = 15.5, D = 12.0, WALL = 4.0;

  var ROOMS = {
    main: { label: '라운지', icon: '🔥', cx: 7.4, cy: 9.4, w: 14.4, h: 5.0 },
    work: { label: '작업실', icon: '🗂', cx: 2.9, cy: 2.9, w: 4.6, h: 4.6 },
    meet: { label: '회의실', icon: '📋', cx: 11.9, cy: 3.1, w: 6.4, h: 4.9 }
  };

  var ANCHORS = {
    work: [[3.95, 1.75], [4.55, 4.15], [1.75, 4.35], [4.7, 2.9]],
    meet: [[9.75, 3.05], [10.95, 1.55], [13.55, 4.55], [14.6, 2.7], [12.2, 1.4]],
    main: [[2.15, 9.55], [6.3, 9.7], [7.95, 8.45], [9.55, 9.15], [11.95, 8.95], [14.05, 10.25], [8.6, 10.95], [12.4, 7.05]]
  };
  var CORRIDOR_Y = 5.78;

  /* ---------------- 색 ---------------- */
  var C = {
    wallHi: '#2a1a13', wallLo: '#150d09', wall: '#201309',
    walnut: '#3a2418', walnutHi: '#4b2f1e', walnutLo: '#1b100a',
    brass: '#c9a263', brassHi: '#f3debb', brassLo: '#7d5c2b',
    marble: '#161110', marbleHi: '#2a211c',
    leather: '#7c3a20', leatherHi: '#a8603a', leatherLo: '#4a2010',
    burgundy: '#4b1220', burgundyHi: '#71202f',
    cream: '#e6d3b4', fire: '#ff8a3d'
  };

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function shade(hex, amt) {
    if (typeof hex !== 'string' || hex.charAt(0) !== '#') return hex;
    var c = hexToRgb(hex);
    var f = amt < 0 ? 0 : 255, p = Math.abs(amt);
    return 'rgb(' + Math.round(c[0] + (f - c[0]) * p) + ',' + Math.round(c[1] + (f - c[1]) * p) + ',' + Math.round(c[2] + (f - c[2]) * p) + ')';
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var STATUS = {
    working: { label: '작업 중', color: '#f0b877' },
    meeting: { label: '회의 중', color: '#9ec6ff' },
    idle: { label: '대기', color: '#b9a48c' },
    resting: { label: '휴식', color: '#d3a9d8' },
    offline: { label: '오프라인', color: '#6d6259' }
  };

  var LOOKS = {
    seika: { skin: '#f3d2b8', hair: '#241916', style: 'bob', suit: '#3f68c4', accent: '#f0e3cd' },
    kyle: { skin: '#f0cdb0', hair: '#241a16', style: 'short', suit: '#48576f', accent: '#e8dcc4' },
    cloie: { skin: '#f6d7bf', hair: '#5b3a26', style: 'long', suit: '#b5654f', accent: '#f4e4cf' },
    aika: { skin: '#f1cfb4', hair: '#3f2a1e', style: 'pony', suit: '#3d7a63', accent: '#efe2c9' },
    peika: { skin: '#f6d7bd', hair: '#4b3123', style: 'bun', suit: '#b1802f', accent: '#f2e6cf' },
    reika: { skin: '#f2d1b9', hair: '#3a2a2c', style: 'wave', suit: '#6b558f', accent: '#ece0d2' }
  };

  /* ---------------- 인스턴스 상태 ---------------- */
  var canvas, overlay, pinsEl, opts = {};
  var g, dpr = 1, cw = 0, ch = 0;
  var S = { s: 1, ox: 0, oy: 0 };
  var cam = { zoom: 1, panX: 0, panY: 0 };
  var camTween = null;
  var staticCv = null;
  var people = {};
  var flames = [];
  var embers = [];
  var fireGlow = { x: 0.72, y: 8.78, z: 0.95 };
  var motionOn = true;
  var seikaMode = 'auto';
  var raf = 0, lastT = 0, running = false;
  var interactT = 0;
  var hoverId = '';
  var tags = {};
  var tagSig = '';
  var bounds = {};
  var ro = null;
  var eventsBound = false;

  /* =========================================================
     좌표
     ========================================================= */
  function P(x, y, z) {
    return {
      x: S.ox + (x - y) * AX * S.s,
      y: S.oy + ((x + y) * AY - (z || 0)) * S.s
    };
  }
  function U(v) { return v * S.s; }

  function fitView() {
    var pts = [[0, 0, WALL], [W, 0, WALL], [0, 0, 0], [W, 0, 0], [0, D, 0], [W, D, 0], [0, D, -0.45], [W, D, -0.45]];
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    pts.forEach(function (p) {
      var qx = (p[0] - p[1]) * AX, qy = (p[0] + p[1]) * AY - p[2];
      if (qx < minX) minX = qx; if (qx > maxX) maxX = qx;
      if (qy < minY) minY = qy; if (qy > maxY) maxY = qy;
    });
    var padX = Math.max(14, cw * 0.025), padY = Math.max(10, ch * 0.025);
    var s = Math.min((cw - padX * 2) / (maxX - minX), (ch - padY * 2) / (maxY - minY));
    S.s = s;
    S.ox = (cw - (maxX - minX) * s) / 2 - minX * s;
    S.oy = (ch - (maxY - minY) * s) / 2 - minY * s;
  }

  /* =========================================================
     그리기 헬퍼
     ========================================================= */
  function poly(gg, pts, fill, stroke, lw) {
    gg.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i === 0) gg.moveTo(pts[i].x, pts[i].y);
      else gg.lineTo(pts[i].x, pts[i].y);
    }
    gg.closePath();
    if (fill) { gg.fillStyle = fill; gg.fill(); }
    if (stroke) { gg.strokeStyle = stroke; gg.lineWidth = lw || 1; gg.stroke(); }
  }
  function rect4(gg, a, b, c, d) {
    gg.moveTo(a.x, a.y); gg.lineTo(b.x, b.y); gg.lineTo(c.x, c.y); gg.lineTo(d.x, d.y); gg.closePath();
  }
  function line(gg, a, b, color, lw) {
    gg.beginPath(); gg.moveTo(a.x, a.y); gg.lineTo(b.x, b.y);
    gg.strokeStyle = color; gg.lineWidth = lw || 1; gg.stroke();
  }
  function vgrad(gg, y1, y2, stops) {
    var gr = gg.createLinearGradient(0, y1, 0, y2);
    stops.forEach(function (st) { gr.addColorStop(st[0], st[1]); });
    return gr;
  }
  // 바닥 그림자
  function shadow(gg, x, y, rx, ry, a) {
    var p = P(x, y, 0.012);
    gg.save();
    gg.translate(p.x, p.y);
    gg.scale(1, ry / rx);
    var gr = gg.createRadialGradient(0, 0, 0, 0, 0, rx * S.s);
    gr.addColorStop(0, 'rgba(0,0,0,' + a + ')');
    gr.addColorStop(0.6, 'rgba(0,0,0,' + (a * 0.55) + ')');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    gg.fillStyle = gr;
    gg.beginPath(); gg.arc(0, 0, rx * S.s, 0, TAU); gg.fill();
    gg.restore();
  }
  // 바닥에 비치는 빛
  function floorPool(gg, x, y, r, color, a) {
    var p = P(x, y, 0.02);
    gg.save();
    gg.translate(p.x, p.y);
    gg.scale(1, 0.46);
    var gr = gg.createRadialGradient(0, 0, 0, 0, 0, r * S.s);
    gr.addColorStop(0, rgba(color, a));
    gr.addColorStop(0.45, rgba(color, a * 0.45));
    gr.addColorStop(1, rgba(color, 0));
    gg.fillStyle = gr;
    gg.beginPath(); gg.arc(0, 0, r * S.s, 0, TAU); gg.fill();
    gg.restore();
  }
  function airGlow(gg, x, y, z, r, color, a) {
    var p = P(x, y, z);
    var gr = gg.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * S.s);
    gr.addColorStop(0, rgba(color, a));
    gr.addColorStop(0.4, rgba(color, a * 0.4));
    gr.addColorStop(1, rgba(color, 0));
    gg.fillStyle = gr;
    gg.beginPath(); gg.arc(p.x, p.y, r * S.s, 0, TAU); gg.fill();
  }

  // 박스: 보이는 세 면(+x면, +y면, 윗면)
  function box(gg, x0, x1, y0, y1, z0, z1, col, o) {
    o = o || {};
    var ctop = o.top || shade(col, 0.07);
    var cr = o.right || shade(col, -0.1);
    var cl = o.left || shade(col, -0.28);
    var a = P(x0, y0, z0), b = P(x1, y0, z0), c = P(x1, y1, z0), d = P(x0, y1, z0);
    var at = P(x0, y0, z1), bt = P(x1, y0, z1), ct = P(x1, y1, z1), dt = P(x0, y1, z1);
    poly(gg, [d, c, ct, dt], cl);
    poly(gg, [b, c, ct, bt], cr);
    poly(gg, [at, bt, ct, dt], ctop);
    if (o.edge) {
      poly(gg, [at, bt, ct, dt], null, o.edge, o.edgeW || 0.7);
    }
    return { at: at, bt: bt, ct: ct, dt: dt };
  }
  function cyl(gg, x, y, r, z0, z1, col) {
    var top = P(x, y, z1), bot = P(x, y, z0);
    var rx = r * S.s, ry = r * S.s * 0.5;
    var gr = gg.createLinearGradient(top.x - rx, 0, top.x + rx, 0);
    gr.addColorStop(0, shade(col, -0.3));
    gr.addColorStop(0.45, shade(col, 0.06));
    gr.addColorStop(1, shade(col, -0.22));
    gg.fillStyle = gr;
    gg.beginPath();
    gg.moveTo(top.x - rx, top.y);
    gg.lineTo(top.x - rx, bot.y);
    gg.ellipse(top.x, bot.y, rx, ry, 0, Math.PI, 0, true);
    gg.lineTo(top.x + rx, top.y);
    gg.ellipse(top.x, top.y, rx, ry, 0, 0, Math.PI, false);
    gg.fill();
    gg.fillStyle = shade(col, 0.14);
    gg.beginPath(); gg.ellipse(top.x, top.y, rx, ry, 0, 0, TAU); gg.fill();
  }

  /* =========================================================
     정적 레이어
     ========================================================= */
  function buildStatic() {
    var cv = document.createElement('canvas');
    cv.width = Math.max(2, Math.round(cw * dpr));
    cv.height = Math.max(2, Math.round(ch * dpr));
    var gg = cv.getContext('2d');
    gg.setTransform(dpr, 0, 0, dpr, 0, 0);

    flames = [];
    embers = [];

    drawSky(gg);
    drawFloor(gg);
    drawWalls(gg);
    drawWork(gg);
    drawMeet(gg);
    drawNook(gg);
    drawFireplace(gg);
    drawLounge(gg);
    drawLightWash(gg);
    drawVignette(gg);

    staticCv = cv;

    // 불씨 파티클
    for (var i = 0; i < 16; i++) {
      embers.push({ t: Math.random(), sp: 0.5 + Math.random() * 0.9, y: 8.1 + Math.random() * 1.5, dx: (Math.random() - 0.5) * 0.5 });
    }
  }

  /* ---------------- 밤하늘 · 스카이라인 ---------------- */
  function drawSky(gg) {
    var sky = vgrad(gg, 0, ch, [
      [0, '#06050b'], [0.34, '#0d0912'], [0.58, '#1b1120'], [0.74, '#331a22'], [1, '#120a0c']
    ]);
    gg.fillStyle = sky; gg.fillRect(0, 0, cw, ch);

    // 별
    var R = rng(77);
    gg.save();
    for (var i = 0; i < 120; i++) {
      var x = R() * cw, y = R() * ch * 0.55;
      var a = 0.06 + R() * 0.35;
      gg.fillStyle = 'rgba(255,240,220,' + a + ')';
      gg.fillRect(x, y, R() < 0.12 ? 2 : 1, R() < 0.12 ? 2 : 1);
    }
    gg.restore();

    var hy = P(0, 0, 1.25).y;

    // 달
    var mx = cw * 0.845, my = Math.max(28, hy - ch * 0.36);
    var mg = gg.createRadialGradient(mx, my, 0, mx, my, 120);
    mg.addColorStop(0, 'rgba(255,235,200,.22)');
    mg.addColorStop(0.35, 'rgba(255,205,150,.10)');
    mg.addColorStop(1, 'rgba(255,180,120,0)');
    gg.fillStyle = mg; gg.beginPath(); gg.arc(mx, my, 120, 0, TAU); gg.fill();
    var mg2 = gg.createRadialGradient(mx - 5, my - 5, 2, mx, my, 26);
    mg2.addColorStop(0, '#fff6e2'); mg2.addColorStop(0.7, '#f2d9a9'); mg2.addColorStop(1, '#d8b47a');
    gg.fillStyle = mg2; gg.beginPath(); gg.arc(mx, my, 22, 0, TAU); gg.fill();

    // 도시 헤이즈
    var hz = gg.createLinearGradient(0, hy - ch * 0.22, 0, hy + ch * 0.18);
    hz.addColorStop(0, 'rgba(255,140,90,0)');
    hz.addColorStop(0.55, 'rgba(255,132,86,.13)');
    hz.addColorStop(0.8, 'rgba(120,70,110,.10)');
    hz.addColorStop(1, 'rgba(20,12,20,0)');
    gg.fillStyle = hz; gg.fillRect(0, hy - ch * 0.22, cw, ch * 0.4);

    skyline(gg, 1201, hy + ch * 0.055, 0.25, 0.7, '#0b0810', 0.85, 96, 0.5);
    skyline(gg, 505, hy + ch * 0.10, 0.16, 0.5, '#100b14', 0.95, 62, 0.9);
    skyline(gg, 99, hy + ch * 0.15, 0.08, 0.3, '#0a070d', 0.9, 40, 1.25);

    // 더 아래, 어둠 속 도시
    var low = gg.createLinearGradient(0, hy + ch * 0.2, 0, ch);
    low.addColorStop(0, 'rgba(20,12,18,0)');
    low.addColorStop(0.4, 'rgba(12,8,12,.85)');
    low.addColorStop(1, 'rgba(6,5,8,.98)');
    gg.fillStyle = low; gg.fillRect(0, hy + ch * 0.18, cw, ch);
  }

  function skyline(gg, seed, baseY, hMin, hMax, color, alpha, maxW, density) {
    var R = rng(seed);
    var x = -70;
    gg.save();
    gg.globalAlpha = alpha;
    while (x < cw + 70) {
      var w = 34 + R() * maxW;
      var h = (hMin + R() * (hMax - hMin)) * ch;
      var y = baseY - h;
      var bg = gg.createLinearGradient(0, y, 0, baseY + 60);
      bg.addColorStop(0, color);
      bg.addColorStop(1, '#070509');
      gg.fillStyle = bg;
      gg.fillRect(x, y, w, h + ch);
      // 옥상 구조물
      if (R() < 0.4) {
        var tw = w * (0.12 + R() * 0.2);
        gg.fillRect(x + w * (0.15 + R() * 0.6), y - 10 - R() * 26, tw, 40);
        if (R() < 0.5) {
          gg.fillStyle = 'rgba(255,90,60,.75)';
          gg.fillRect(x + w * 0.5 - 1, y - 34 - R() * 16, 2.2, 2.2);
        }
      }
      // 켜진 창 (듬성듬성)
      var nwin = Math.floor(R() * 9 * density) + 2;
      for (var i = 0; i < nwin; i++) {
        var wx = x + 4 + R() * (w - 10);
        var wy = y + 5 + R() * (h - 10);
        var warm = R();
        gg.fillStyle = warm > 0.4 ? 'rgba(255,198,124,' + (0.3 + R() * 0.55) + ')' : 'rgba(168,205,255,' + (0.22 + R() * 0.4) + ')';
        var rh = R() < 0.5 ? 2.2 : 4.0;
        gg.fillRect(wx, wy, 2.6, rh);
      }
      // 층 띠
      if (R() < 0.4) {
        gg.fillStyle = 'rgba(255,190,130,.06)';
        gg.fillRect(x, y + h * 0.28, w, 1.6);
      }
      x += w + 8 + R() * 26;
    }
    gg.restore();
  }

  /* ---------------- 바닥 ---------------- */
  function drawFloor(gg) {
    var c0 = P(0, 0, 0), c1 = P(W, 0, 0), c2 = P(W, D, 0), c3 = P(0, D, 0);
    var thick = U(0.55);

    // 아래쪽(층 아래 도시)
    var below = gg.createLinearGradient(0, c2.y - 20, 0, ch);
    below.addColorStop(0, 'rgba(30,18,22,0)');
    below.addColorStop(0.35, 'rgba(14,9,12,.9)');
    below.addColorStop(1, 'rgba(5,4,7,1)');
    gg.fillStyle = below;
    gg.beginPath();
    gg.moveTo(c1.x, c1.y + thick); gg.lineTo(c2.x, c2.y + thick); gg.lineTo(c3.x, c3.y + thick);
    gg.lineTo(c3.x, ch); gg.lineTo(c2.x + 40, ch); gg.closePath();
    gg.fill();

    // 슬래브 측면
    var sideA = [P(W, 0, 0), P(W, D, 0), { x: P(W, D, 0).x, y: P(W, D, 0).y + thick }, { x: P(W, 0, 0).x, y: P(W, 0, 0).y + thick }];
    var sideB = [P(0, D, 0), P(W, D, 0), { x: P(W, D, 0).x, y: P(W, D, 0).y + thick }, { x: P(0, D, 0).x, y: P(0, D, 0).y + thick }];
    poly(gg, sideA, vgrad(gg, c1.y, c1.y + thick, [[0, '#221a16'], [0.25, '#171010'], [1, '#0a0708']]));
    poly(gg, sideB, vgrad(gg, c2.y, c2.y + thick, [[0, '#1a1310'], [0.3, '#120c0c'], [1, '#080606']]));
    // 층 아래 도시 불빛
    gg.save();
    var R2 = rng(90210);
    for (var i = 0; i < 90; i++) {
      var lx = R2() * cw, ly = c2.y + 30 + R2() * (ch - c2.y);
      var a2 = 0.05 + R2() * 0.3;
      gg.fillStyle = R2() > 0.45 ? 'rgba(255,190,120,' + a2 + ')' : 'rgba(160,200,255,' + (a2 * 0.7) + ')';
      gg.fillRect(lx, ly, 1.6, 1.6);
    }
    var hz2 = gg.createLinearGradient(0, c2.y, 0, ch);
    hz2.addColorStop(0, 'rgba(255,120,60,0)');
    hz2.addColorStop(0.35, 'rgba(140,60,50,.08)');
    hz2.addColorStop(1, 'rgba(0,0,0,0)');
    gg.fillStyle = hz2; gg.fillRect(0, c2.y, cw, ch - c2.y);
    gg.restore();

    // 황동 띠
    line(gg, { x: c1.x, y: c1.y + 1 }, { x: c2.x, y: c2.y + 1 }, 'rgba(201,162,99,.55)', 1.4);
    line(gg, { x: c3.x, y: c3.y + 1 }, { x: c2.x, y: c2.y + 1 }, 'rgba(201,162,99,.35)', 1.2);

    // 대리석 바닥
    var fg = gg.createLinearGradient(c0.x, c0.y, c2.x, c2.y);
    fg.addColorStop(0, '#33261d');
    fg.addColorStop(0.35, '#241a15');
    fg.addColorStop(0.75, '#171110');
    fg.addColorStop(1, '#0e0a09');
    poly(gg, [c0, c1, c2, c3], fg);

    // 대리석 결
    gg.save();
    gg.beginPath();
    gg.moveTo(c0.x, c0.y); gg.lineTo(c1.x, c1.y); gg.lineTo(c2.x, c2.y); gg.lineTo(c3.x, c3.y); gg.closePath();
    gg.clip();
    var R = rng(20261129);
    for (var v = 0; v < 30; v++) {
      var x = R() * W, y = R() * D;
      var a = R() * TAU;
      gg.beginPath();
      var p = P(x, y, 0.005);
      gg.moveTo(p.x, p.y);
      for (var k = 0; k < 9; k++) {
        a += (R() - 0.5) * 0.9;
        x += Math.cos(a) * (0.25 + R() * 0.5);
        y += Math.sin(a) * (0.25 + R() * 0.5);
        var q = P(x, y, 0.005);
        gg.lineTo(q.x, q.y);
      }
      gg.strokeStyle = 'rgba(214,196,168,' + (0.028 + R() * 0.05) + ')';
      gg.lineWidth = 0.6 + R() * 1.6;
      gg.stroke();
    }
    // 황동 인레이
    var inset = 0.42;
    var i0 = P(inset, inset, 0), i1 = P(W - inset, inset, 0), i2 = P(W - inset, D - inset, 0), i3 = P(inset, D - inset, 0);
    poly(gg, [i0, i1, i2, i3], null, 'rgba(201,162,99,.30)', 1.1);
    poly(gg, [i0, i1, i2, i3], null, 'rgba(255,226,178,.07)', 3);
    // 방 경계 인레이
    line(gg, P(0.12, 6.2, 0.004), P(W - 0.12, 6.2, 0.004), 'rgba(201,162,99,.24)', 1);
    line(gg, P(5.15, 0.3, 0.004), P(5.15, 6.1, 0.004), 'rgba(201,162,99,.16)', 1);
    line(gg, P(8.35, 0.3, 0.004), P(8.35, 6.1, 0.004), 'rgba(201,162,99,.16)', 1);

    // 창·불빛 반사 (세로 번짐)
    reflectStreak(gg, 2.4, 0.35, 2.4, 0.12, '#8fb6e8', 0.10);
    reflectStreak(gg, 6.9, 0.35, 2.2, 0.10, '#9dc0ea', 0.08);
    reflectStreak(gg, 11.4, 0.35, 2.4, 0.12, '#a8c8f0', 0.09);
    reflectStreak(gg, 0.35, 3.4, 2.0, 0.10, '#8fb6e8', 0.07);
    reflectStreak(gg, 0.7, 8.8, 3.6, 0.26, '#ff9b4f', 0.26);
    reflectStreak(gg, 7.4, 9.3, 2.8, 0.16, '#ffb066', 0.1);
    gg.restore();
  }

  function reflectStreak(gg, x, y, len, wid, color, a) {
    var p = P(x, y, 0.01);
    var gr = gg.createLinearGradient(p.x, p.y, p.x, p.y + len * S.s);
    gr.addColorStop(0, rgba(color, a));
    gr.addColorStop(1, rgba(color, 0));
    gg.fillStyle = gr;
    var w = wid * S.s;
    gg.beginPath();
    gg.moveTo(p.x - w * 0.5, p.y);
    gg.lineTo(p.x + w * 0.5, p.y);
    gg.lineTo(p.x + w * 1.5, p.y + len * S.s);
    gg.lineTo(p.x - w * 1.5, p.y + len * S.s);
    gg.closePath();
    gg.fill();
  }

  /* ---------------- 벽 ---------------- */
  function drawWalls(gg) {
    var yWin = [[0.55, 4.45], [5.35, 8.15], [9.25, 12.75]];
    var xWin = [[0.6, 4.35], [4.55, 6.85], [10.45, 11.45]];
    var z0 = 0.26, z1 = 3.24;

    // y=0 벽
    gg.beginPath();
    rect4(gg, P(0, 0, 0), P(W, 0, 0), P(W, 0, WALL), P(0, 0, WALL));
    yWin.forEach(function (w) { rect4(gg, P(w[0], 0, z0), P(w[1], 0, z0), P(w[1], 0, z1), P(w[0], 0, z1)); });
    gg.fillStyle = vgrad(gg, P(0, 0, WALL).y, P(0, 0, 0).y, [[0, '#120b08'], [0.45, '#1d120d'], [1, '#2a1a12']]);
    gg.fill('evenodd');

    // x=0 벽
    gg.beginPath();
    rect4(gg, P(0, 0, 0), P(0, D, 0), P(0, D, WALL), P(0, 0, WALL));
    xWin.forEach(function (w) { rect4(gg, P(0, w[0], z0), P(0, w[1], z0), P(0, w[1], z1), P(0, w[0], z1)); });
    gg.fillStyle = vgrad(gg, P(0, 0, WALL).y, P(0, D, 0).y, [[0, '#120b08'], [0.5, '#1c110c'], [1, '#251710']]);
    gg.fill('evenodd');

    // 월넛 슬랫
    gg.save();
    for (var x = 0.15; x < W; x += 0.26) {
      var a = P(x, 0, 0), b = P(x, 0, WALL);
      var skip = yWin.some(function (w) { return x > w[0] - 0.05 && x < w[1] + 0.05; });
      if (skip) {
        line(gg, P(x, 0, 0), P(x, 0, z0), 'rgba(0,0,0,.16)', 1);
      } else {
        line(gg, a, b, 'rgba(0,0,0,.20)', 1);
        line(gg, { x: a.x + 1.1, y: a.y }, { x: b.x + 1.1, y: b.y }, 'rgba(255,196,140,.035)', 1);
      }
    }
    for (var y = 0.15; y < D; y += 0.26) {
      var c = P(0, y, 0), d = P(0, y, WALL);
      var skip2 = xWin.some(function (w) { return y > w[0] - 0.05 && y < w[1] + 0.05; });
      if (skip2) {
        line(gg, P(0, y, 0), P(0, y, z0), 'rgba(0,0,0,.16)', 1);
      } else {
        line(gg, c, d, 'rgba(0,0,0,.20)', 1);
        line(gg, { x: c.x + 1.1, y: c.y }, { x: d.x + 1.1, y: d.y }, 'rgba(255,196,140,.03)', 1);
      }
    }
    gg.restore();

    // 걸레받이 · 코니스
    [['y', W], ['x', D]].forEach(function (pair) {
      var axis = pair[0], len = pair[1];
      function seg(a0, a1, zz0, zz1, col) {
        var p1 = axis === 'y' ? P(a0, 0, zz0) : P(0, a0, zz0);
        var p2 = axis === 'y' ? P(a1, 0, zz0) : P(0, a1, zz0);
        var p3 = axis === 'y' ? P(a1, 0, zz1) : P(0, a1, zz1);
        var p4 = axis === 'y' ? P(a0, 0, zz1) : P(0, a0, zz1);
        poly(gg, [p1, p2, p3, p4], col);
      }
      seg(0, len, 0, 0.13, 'rgba(201,162,99,.42)');
      seg(0, len, 3.86, 4.0, 'rgba(201,162,99,.30)');
      seg(0, len, 3.8, 3.86, 'rgba(255,230,190,.09)');
    });

    // 창틀 + 유리
    yWin.forEach(function (w) {
      glassY(gg, w[0], w[1], z0, z1, true);
    });
    xWin.forEach(function (w) {
      glassX(gg, w[0], w[1], z0, z1, true);
    });

    // 황동 벽 스콘
    sconce(gg, 'y', 4.95); sconce(gg, 'y', 12.95); sconce(gg, 'x', 5.95); sconce(gg, 'x', 11.0);
    // 창턱 촛불
    var sill = [[6.05, 0.05], [7.55, 0.05], [11.0, 0.05]];
    sill.forEach(function (s) { candle(gg, s[0], s[1] + 0.34, 0.3, 0.16, 0.05); });
    candle(gg, 10.9, 0.36, 0.26, 0.12, 0.05);
  }

  function sconce(gg, axis, pos) {
    var zc = 2.35;
    var p = axis === 'y' ? P(pos, 0.06, zc) : P(0.06, pos, zc);
    // 백플레이트
    var w = U(0.1), h = U(0.26);
    var grd = gg.createLinearGradient(p.x - w, 0, p.x + w, 0);
    grd.addColorStop(0, '#8a6a35'); grd.addColorStop(0.5, '#f0d8a6'); grd.addColorStop(1, '#8a6a35');
    gg.fillStyle = grd;
    gg.beginPath(); gg.ellipse(p.x, p.y, w, h * 0.5, 0, 0, TAU); gg.fill();
    // 갓
    poly(gg, [{ x: p.x - w * 1.1, y: p.y }, { x: p.x + w * 1.1, y: p.y },
      { x: p.x + w * 1.5, y: p.y - h * 0.7 }, { x: p.x - w * 1.5, y: p.y - h * 0.7 }], '#e6c78a');
    // 빛
    gg.save();
    gg.globalCompositeOperation = 'lighter';
    airGlow(gg, axis === 'y' ? pos : 0.06, axis === 'y' ? 0.06 : pos, zc + 0.3, 1.15, '#ffb266', 0.36);
    airGlow(gg, axis === 'y' ? pos : 0.06, axis === 'y' ? 0.06 : pos, zc + 0.9, 1.9, '#ff9a4a', 0.14);
    gg.restore();
  }

  function glassY(gg, x0, x1, z0, z1) {
    var a = P(x0, 0, z0), b = P(x1, 0, z0), c = P(x1, 0, z1), d = P(x0, 0, z1);
    var gr = gg.createLinearGradient(a.x, a.y, d.x, d.y);
    gr.addColorStop(0, 'rgba(120,160,215,.10)');
    gr.addColorStop(0.55, 'rgba(170,150,190,.05)');
    gr.addColorStop(1, 'rgba(255,150,90,.06)');
    poly(gg, [a, b, c, d], gr);
    // 반사
    gg.save();
    gg.beginPath(); gg.moveTo(a.x, a.y); gg.lineTo(b.x, b.y); gg.lineTo(c.x, c.y); gg.lineTo(d.x, d.y); gg.closePath(); gg.clip();
    gg.strokeStyle = 'rgba(220,235,255,.06)'; gg.lineWidth = 10;
    for (var i = -3; i < 9; i++) {
      gg.beginPath();
      gg.moveTo(a.x + i * 60, a.y + 60);
      gg.lineTo(a.x + i * 60 + 160, a.y - 120);
      gg.stroke();
    }
    gg.restore();
    // 황동 프레임
    poly(gg, [a, b, c, d], null, 'rgba(201,162,99,.62)', 1.4);
    // 멀리언
    var n = Math.max(1, Math.round((x1 - x0) / 1.9));
    for (var k = 1; k < n; k++) {
      var xx = x0 + (x1 - x0) * k / n;
      line(gg, P(xx, 0, z0), P(xx, 0, z1), 'rgba(201,162,99,.45)', 1.2);
    }
    line(gg, P(x0, 0, z0), P(x1, 0, z0), 'rgba(255,224,178,.28)', 1.6);
    line(gg, P(x0, 0, z1), P(x1, 0, z1), 'rgba(201,162,99,.4)', 1.2);
  }
  function glassX(gg, y0, y1, z0, z1) {
    var a = P(0, y0, z0), b = P(0, y1, z0), c = P(0, y1, z1), d = P(0, y0, z1);
    var gr = gg.createLinearGradient(a.x, a.y, d.x, d.y);
    gr.addColorStop(0, 'rgba(120,160,215,.10)');
    gr.addColorStop(0.55, 'rgba(170,150,190,.05)');
    gr.addColorStop(1, 'rgba(255,150,90,.06)');
    poly(gg, [a, b, c, d], gr);
    gg.save();
    gg.beginPath(); gg.moveTo(a.x, a.y); gg.lineTo(b.x, b.y); gg.lineTo(c.x, c.y); gg.lineTo(d.x, d.y); gg.closePath(); gg.clip();
    gg.strokeStyle = 'rgba(220,235,255,.055)'; gg.lineWidth = 9;
    for (var i = -3; i < 9; i++) {
      gg.beginPath();
      gg.moveTo(a.x - i * 55, a.y + 40);
      gg.lineTo(a.x - i * 55 + 140, a.y - 110);
      gg.stroke();
    }
    gg.restore();
    poly(gg, [a, b, c, d], null, 'rgba(201,162,99,.6)', 1.4);
    var n = Math.max(1, Math.round((y1 - y0) / 1.9));
    for (var k = 1; k < n; k++) {
      var yy = y0 + (y1 - y0) * k / n;
      line(gg, P(0, yy, z0), P(0, yy, z1), 'rgba(201,162,99,.42)', 1.2);
    }
    line(gg, P(0, y0, z0), P(0, y1, z0), 'rgba(255,224,178,.26)', 1.6);
  }

  /* ---------------- 벽난로 ---------------- */
  var FIRE = { x: 0.705, y0: 7.92, y1: 9.72, z0: 0.4, z1: 1.68 };
  function drawFireplace(gg) {
    var y0 = 7.3, y1 = 10.32;

    // 돌 벽면 (따뜻한 사암)
    box(gg, 0, 0.68, y0, y1, 0, 3.72, '#3a2a20', { top: '#4e392b', right: '#3f2e23', left: '#241811' });
    // 결
    gg.save();
    var p1 = P(0.68, y0, 0), p2 = P(0.68, y1, 0), p3 = P(0.68, y1, 3.72), p4 = P(0.68, y0, 3.72);
    gg.beginPath(); gg.moveTo(p1.x, p1.y); gg.lineTo(p2.x, p2.y); gg.lineTo(p3.x, p3.y); gg.lineTo(p4.x, p4.y); gg.closePath(); gg.clip();
    var R = rng(4411);
    for (var i = 0; i < 16; i++) {
      var yy = y0 + R() * (y1 - y0);
      gg.beginPath();
      var q1 = P(0.68, yy, 0), q2 = P(0.68, Math.min(y1, yy + 0.06 + R() * 0.24), 3.72);
      gg.moveTo(q1.x, q1.y); gg.lineTo(q2.x, q2.y);
      gg.strokeStyle = 'rgba(255,224,186,' + (0.025 + R() * 0.05) + ')';
      gg.lineWidth = 1 + R() * 2.4; gg.stroke();
    }
    // 벽면 상부 따뜻한 번짐
    var wg = gg.createLinearGradient(0, p3.y, 0, p1.y);
    wg.addColorStop(0, 'rgba(255,140,70,0)');
    wg.addColorStop(0.62, 'rgba(255,130,60,.10)');
    wg.addColorStop(1, 'rgba(255,150,80,.22)');
    gg.fillStyle = wg; gg.fillRect(Math.min(p1.x, p4.x) - 4, p3.y, 400, p1.y - p3.y);
    gg.restore();

    // 화구 (검은 사각 + 내부 벽)
    var a = P(FIRE.x, FIRE.y0, FIRE.z0), b = P(FIRE.x, FIRE.y1, FIRE.z0);
    var c = P(FIRE.x, FIRE.y1, FIRE.z1), d = P(FIRE.x, FIRE.y0, FIRE.z1);
    poly(gg, [a, b, c, d], '#080503');
    poly(gg, [P(FIRE.x - 0.5, FIRE.y0, FIRE.z0), P(FIRE.x - 0.5, FIRE.y1, FIRE.z0),
      P(FIRE.x - 0.5, FIRE.y1, FIRE.z1 - 0.25), P(FIRE.x - 0.5, FIRE.y0, FIRE.z1 - 0.25)], '#170b05');
    poly(gg, [a, b, P(FIRE.x - 0.5, FIRE.y1, FIRE.z0), P(FIRE.x - 0.5, FIRE.y0, FIRE.z0)], '#120801');
    // 화구 안쪽 바닥 · 그레이트
    poly(gg, [P(FIRE.x, FIRE.y0, FIRE.z0), P(FIRE.x, FIRE.y1, FIRE.z0), P(FIRE.x - 0.5, FIRE.y1, FIRE.z0), P(FIRE.x - 0.5, FIRE.y0, FIRE.z0)], '#1b0d04');
    for (var g2 = 0; g2 < 4; g2++) {
      var gy = FIRE.y0 + 0.25 + g2 * 0.4;
      line(gg, P(FIRE.x - 0.03, gy, FIRE.z0 + 0.03), P(FIRE.x - 0.03, gy + 0.5, FIRE.z0 + 0.03), 'rgba(80,54,32,.8)', 2);
    }
    // 장작
    for (var k = 0; k < 4; k++) {
      var yy2 = FIRE.y0 + 0.3 + k * 0.36;
      line(gg, P(FIRE.x - 0.06, yy2, FIRE.z0 + 0.1), P(FIRE.x - 0.06, yy2 + 0.46, FIRE.z0 + 0.14), '#4a2a18', 6);
      line(gg, P(FIRE.x - 0.07, yy2 + 0.05, FIRE.z0 + 0.13), P(FIRE.x - 0.07, yy2 + 0.44, FIRE.z0 + 0.17), 'rgba(255,150,70,.35)', 1.6);
    }
    // 황동 테두리
    poly(gg, [a, b, c, d], null, 'rgba(201,162,99,.75)', 2);
    poly(gg, [P(FIRE.x, FIRE.y0 - 0.06, FIRE.z0 - 0.06), P(FIRE.x, FIRE.y1 + 0.06, FIRE.z0 - 0.06),
      P(FIRE.x, FIRE.y1 + 0.06, FIRE.z0), P(FIRE.x, FIRE.y0 - 0.06, FIRE.z0)], 'rgba(240,206,150,.6)');

    // 선반
    box(gg, 0, 0.92, y0 - 0.12, y1 + 0.12, 1.78, 1.92, '#3d2a1e', { top: '#5a4130', right: '#44301f', left: '#2a1a11' });
    line(gg, P(0.92, y0 - 0.12, 1.92), P(0.92, y1 + 0.12, 1.92), 'rgba(240,206,150,.6)', 1.3);
    // 난로 앞 대리석
    box(gg, 0, 1.24, y0 - 0.2, y1 + 0.2, 0, 0.13, '#2a1d17', { top: '#463329' });
    line(gg, P(1.24, y0 - 0.2, 0.13), P(1.24, y1 + 0.2, 0.13), 'rgba(201,162,99,.55)', 1.4);
    // 황동 난간
    line(gg, P(1.14, y0 - 0.1, 0.18), P(1.14, y1 + 0.1, 0.18), 'rgba(240,206,150,.5)', 1.8);

    // 장작 더미 (난로 옆)
    for (var w = 0; w < 5; w++) {
      var wx = 0.95 + (w % 2) * 0.18, wy = y1 - 0.55 + Math.floor(w / 2) * 0.16;
      line(gg, P(wx, wy, 0.13), P(wx + 0.12, wy + 0.5, 0.13), '#3d2314', 7);
      line(gg, P(wx, wy, 0.16), P(wx + 0.12, wy + 0.48, 0.16), 'rgba(255,170,110,.25)', 1.2);
    }
    // 스톤 플레이트 위 촛불
    candle(gg, 0.62, y0 + 0.28, 0.14, 0.34, 0.055);
    candle(gg, 0.86, y0 + 0.22, 0.14, 0.22, 0.05);
    candle(gg, 0.74, y0 + 0.52, 0.14, 0.16, 0.045);

    // 선반 위 소품
    candle(gg, 0.55, y0 + 0.3, 1.92, 0.34, 0.055);
    candle(gg, 0.62, y0 + 0.62, 1.92, 0.22, 0.05);
    candle(gg, 0.55, y1 - 0.55, 1.92, 0.28, 0.05);
    // 코냑 디캔더 · 잔
    cyl(gg, 0.5, y1 - 0.95, 0.1, 1.92, 2.1, '#6a3a1c');
    cyl(gg, 0.5, y1 - 0.95, 0.035, 2.1, 2.22, '#8a5228');
    airGlow(gg, 0.5, y1 - 0.95, 2.0, 0.5, '#ffb066', 0.2);
    // 조각상
    box(gg, 0.42, 0.64, y0 + 1.05, y0 + 1.32, 1.92, 2.18, '#7a5a3a', { top: '#a37e52' });
    cyl(gg, 0.53, y0 + 1.18, 0.075, 2.18, 2.32, '#9a7548');

    // 불빛
    floorPool(gg, 1.15, 8.75, 3.6, '#ff8f45', 0.34);
    floorPool(gg, 0.9, 8.78, 1.7, '#ffc078', 0.3);
    gg.save();
    gg.globalCompositeOperation = 'lighter';
    airGlow(gg, 0.72, 8.8, 1.7, 2.4, '#ff9a4a', 0.20);
    airGlow(gg, 0.72, 8.8, 2.9, 3.2, '#ff7a30', 0.10);
    gg.restore();
  }

  /* ---------------- 라운지 ---------------- */
  function drawLounge(gg) {
    rug(gg, 2.0, 6.85, 7.35, 11.3, '#3d1119', '#571a26');

    // 소파 (카메라 쪽을 바라봄) · 커피 테이블 · 암체어
    sofa(gg, 2.65, 6.3, 6.95, 8.62);
    coffeeTable(gg, 3.35, 5.6, 8.98, 10.28);
    armchair(gg, 1.92, 3.08, 10.32, 11.32);
    armchair(gg, 5.62, 6.78, 10.32, 11.32);
    // 사이드 테이블 + 촛불
    sideTable(gg, 7.0, 8.95);
    // 플로어 램프
    floorLamp(gg, 7.45, 7.15);
    // 바 카트
    barCart(gg, 11.5, 13.15, 9.35, 10.55);
    // 셰이즈
    chaise(gg, 12.15, 14.5, 6.55, 8.05);
    // 화분
    plant(gg, 1.1, 10.95, 1.15);
    plant(gg, 14.6, 10.95, 0.9);
    // 오른쪽 라운지 군 (칵테일 테이블 + 스툴)
    rug(gg, 8.55, 7.55, 11.05, 9.55, '#2a0d14', '#42121d');
    cocktailTable(gg, 9.55, 8.35);
    stool(gg, 9.15, 9.25); stool(gg, 10.25, 8.95);
    // 카펫 위 촛불 랜턴
    lantern(gg, 8.85, 10.45, 0.4);
    lantern(gg, 8.25, 6.45, 0.32);
    // 마룻바닥 촛농
    candle(gg, 7.75, 10.95, 0.0, 0.24, 0.05);
    candle(gg, 7.9, 10.9, 0.0, 0.16, 0.045);
    candle(gg, 2.05, 9.6, 0.0, 0.2, 0.05);
  }

  function rug(gg, x0, y0, x1, y1) {
    var a = P(x0, y0, 0.012), b = P(x1, y0, 0.012), c = P(x1, y1, 0.012), d = P(x0, y1, 0.012);
    var gr = gg.createLinearGradient(a.x, a.y, c.x, c.y);
    gr.addColorStop(0, '#2c0b12'); gr.addColorStop(0.5, '#491321'); gr.addColorStop(1, '#2a0a12');
    poly(gg, [a, b, c, d], gr);
    // 테두리
    var m = 0.22;
    poly(gg, [P(x0 + m, y0 + m, 0.014), P(x1 - m, y0 + m, 0.014), P(x1 - m, y1 - m, 0.014), P(x0 + m, y1 - m, 0.014)], null, 'rgba(201,162,99,.45)', 1.2);
    poly(gg, [P(x0 + m + 0.1, y0 + m + 0.1, 0.014), P(x1 - m - 0.1, y0 + m + 0.1, 0.014), P(x1 - m - 0.1, y1 - m - 0.1, 0.014), P(x0 + m + 0.1, y1 - m - 0.1, 0.014)], null, 'rgba(201,162,99,.18)', 1);
    // 패턴
    gg.save();
    gg.beginPath(); gg.moveTo(a.x, a.y); gg.lineTo(b.x, b.y); gg.lineTo(c.x, c.y); gg.lineTo(d.x, d.y); gg.closePath(); gg.clip();
    gg.strokeStyle = 'rgba(255,214,160,.05)'; gg.lineWidth = 1;
    for (var i = 0.4; i < (x1 - x0); i += 0.55) {
      line(gg, P(x0 + i, y0, 0.013), P(x0 + i, y1, 0.013), 'rgba(255,214,160,.045)', 1);
    }
    for (var j = 0.4; j < (y1 - y0); j += 0.55) {
      line(gg, P(x0, y0 + j, 0.013), P(x1, y0 + j, 0.013), 'rgba(0,0,0,.10)', 1);
    }
    gg.restore();
  }

  function sofa(gg, x0, x1, y0, y1) {
    shadow(gg, (x0 + x1) / 2, y1 - 0.15, (x1 - x0) * 0.6, 0.52, 0.45);
    // 다리
    [[x0 + 0.1, y1 - 0.12], [x1 - 0.1, y1 - 0.12], [x0 + 0.1, y0 + 0.14], [x1 - 0.1, y0 + 0.14]].forEach(function (l) {
      box(gg, l[0] - 0.04, l[0] + 0.04, l[1] - 0.04, l[1] + 0.04, 0, 0.17, '#8a6a35', { top: '#e0c084' });
    });
    // 좌판
    box(gg, x0 + 0.1, x1 - 0.1, y0 + 0.3, y1 - 0.04, 0.16, 0.46, '#5e2a15', { top: '#7d3a1e', right: '#5a2814', left: '#3d180b' });
    // 등받이
    box(gg, x0 + 0.08, x1 - 0.08, y0, y0 + 0.3, 0.46, 1.0, '#6b2f18', { top: '#96502c', right: '#73351b', left: '#4a1d0d' });
    // 등받이 롤탑
    box(gg, x0 + 0.06, x1 - 0.06, y0 - 0.03, y0 + 0.33, 1.0, 1.1, '#7a3a1e', { top: '#a55f34', right: '#8a4526', left: '#5a2410' });
    // 팔걸이
    box(gg, x0, x0 + 0.19, y0 + 0.06, y1 - 0.02, 0.46, 0.8, '#6b2f18', { top: '#9b5530', right: '#7a3a1e', left: '#4d1e0d' });
    box(gg, x1 - 0.19, x1, y0 + 0.06, y1 - 0.02, 0.46, 0.8, '#6b2f18', { top: '#9b5530', right: '#7a3a1e', left: '#4d1e0d' });
    // 팔걸이 롤
    box(gg, x0 - 0.02, x0 + 0.21, y0 + 0.02, y1, 0.8, 0.88, '#83401f', { top: '#b06a3d' });
    box(gg, x1 - 0.21, x1 + 0.02, y0 + 0.02, y1, 0.8, 0.88, '#83401f', { top: '#b06a3d' });
    // 쿠션 3
    var n = 3, gap = 0.06;
    var w = (x1 - x0 - 0.42 - gap * (n - 1)) / n;
    for (var i = 0; i < n; i++) {
      var cx = x0 + 0.21 + i * (w + gap);
      box(gg, cx, cx + w, y0 + 0.34, y1 - 0.08, 0.46, 0.62, '#7d3a1e', { top: '#a8603a', right: '#6e3319', left: '#4c2110' });
      line(gg, P(cx + 0.03, y0 + 0.36, 0.625), P(cx + 0.03, y1 - 0.1, 0.625), 'rgba(255,214,170,.14)', 1.1);
    }
    // 캐피토네 버튼
    for (var bx = x0 + 0.36; bx < x1 - 0.26; bx += 0.3) {
      for (var bz = 0.62; bz < 0.96; bz += 0.17) {
        var bp = P(bx, y0 + 0.3, bz);
        gg.fillStyle = 'rgba(48,18,7,.6)';
        gg.beginPath(); gg.arc(bp.x, bp.y, 1.5, 0, TAU); gg.fill();
        gg.fillStyle = 'rgba(255,200,150,.3)';
        gg.beginPath(); gg.arc(bp.x + 0.7, bp.y - 0.6, 0.75, 0, TAU); gg.fill();
      }
    }
    // 황동 스터드
    for (var sx = x0 + 0.26; sx < x1 - 0.16; sx += 0.13) {
      var sp = P(sx, y0 + 0.015, 1.1);
      gg.fillStyle = 'rgba(246,214,158,.8)';
      gg.beginPath(); gg.arc(sp.x, sp.y, 0.9, 0, TAU); gg.fill();
    }
    // 접힌 담요 (왼팔)
    poly(gg, [P(x0 + 0.02, y0 + 0.28, 0.9), P(x0 + 0.02, y0 + 0.7, 0.9), P(x0 + 0.2, y0 + 0.72, 0.62), P(x0 + 0.2, y0 + 0.26, 0.62)],
      vgrad(gg, P(0, 0, 0.9).y, P(0, 0, 0.6).y, [[0, '#d8c3a0'], [1, '#9c8060']]));
    poly(gg, [P(x0 + 0.02, y0 + 0.3, 0.9), P(x0 + 0.02, y0 + 0.7, 0.9), P(x0 + 0.02, y0 + 0.7, 0.86), P(x0 + 0.02, y0 + 0.3, 0.86)], 'rgba(255,236,206,.22)');
    // 베개
    box(gg, x0 + 0.3, x0 + 0.66, y0 + 0.34, y0 + 0.72, 0.6, 0.86, '#d9c3a1', { top: '#f0e2c8', right: '#bda887' });
    box(gg, x1 - 0.68, x1 - 0.32, y0 + 0.34, y0 + 0.72, 0.6, 0.84, '#7d1d2b', { top: '#ad3245', right: '#651321' });
    // 시트 하이라이트
    line(gg, P(x0 + 0.22, y1 - 0.05, 0.47), P(x1 - 0.22, y1 - 0.05, 0.47), 'rgba(255,196,140,.18)', 1.4);
  }

  function coffeeTable(gg, x0, x1, y0, y1) {
    shadow(gg, (x0 + x1) / 2, (y0 + y1) / 2, 0.9, 0.5, 0.35);
    // 다리
    [[x0 + 0.06, y0 + 0.06], [x1 - 0.06, y0 + 0.06], [x0 + 0.06, y1 - 0.06], [x1 - 0.06, y1 - 0.06]].forEach(function (l) {
      box(gg, l[0] - 0.03, l[0] + 0.03, l[1] - 0.03, l[1] + 0.03, 0, 0.38, '#8a6a35', { top: '#d8b878' });
    });
    box(gg, x0 + 0.08, x1 - 0.08, y0 + 0.08, y1 - 0.08, 0.12, 0.16, '#3a2418', { top: '#4b2f1e' });
    // 대리석 상판
    box(gg, x0, x1, y0, y1, 0.38, 0.45, '#1e1815', { top: '#3a2f28', right: '#171210', left: '#0f0c0a' });
    line(gg, P(x0, y0, 0.452), P(x1, y0, 0.452), 'rgba(255,230,200,.18)', 1);
    // 소품: 촛불 3
    candle(gg, x0 + 0.35, y0 + 0.35, 0.45, 0.26, 0.05);
    candle(gg, x0 + 0.55, y0 + 0.55, 0.45, 0.18, 0.045);
    candle(gg, x0 + 0.3, y0 + 0.62, 0.45, 0.13, 0.04);
    // 책
    box(gg, x1 - 0.62, x1 - 0.24, y1 - 0.6, y1 - 0.24, 0.45, 0.5, '#5b1b25', { top: '#8a2c3b' });
    box(gg, x1 - 0.6, x1 - 0.27, y1 - 0.58, y1 - 0.26, 0.5, 0.545, '#2f3a48', { top: '#465266' });
    // 코냑 글라스
    cyl(gg, x1 - 0.45, y0 + 0.36, 0.05, 0.45, 0.52, '#7a4520');
    airGlow(gg, x1 - 0.45, y0 + 0.36, 0.55, 0.32, '#ffb066', 0.18);
    // 트레이
    poly(gg, [P(x0 + 0.2, y1 - 0.5, 0.455), P(x0 + 0.9, y1 - 0.5, 0.455), P(x0 + 0.9, y1 - 0.2, 0.455), P(x0 + 0.2, y1 - 0.2, 0.455)], null, 'rgba(201,162,99,.5)', 1);
  }

  function armchair(gg, x0, x1, y0, y1) {
    shadow(gg, (x0 + x1) / 2, y1 - 0.05, 0.5, 0.32, 0.42);
    // 다리
    [[x0 + 0.07, y1 - 0.07], [x1 - 0.07, y1 - 0.07], [x0 + 0.07, y0 + 0.07], [x1 - 0.07, y0 + 0.07]].forEach(function (l) {
      box(gg, l[0] - 0.025, l[0] + 0.025, l[1] - 0.025, l[1] + 0.025, 0, 0.2, '#87642f', { top: '#d8b878' });
    });
    // 좌판
    box(gg, x0 + 0.06, x1 - 0.06, y0 + 0.1, y1 - 0.16, 0.2, 0.44, '#3a0d18', { top: '#521524', right: '#2c0911' });
    // 등받이 (카메라 쪽)
    box(gg, x0 + 0.04, x1 - 0.04, y1 - 0.2, y1, 0.44, 0.94, '#46111f', { top: '#6b1e2f', right: '#340b14', left: '#280710' });
    box(gg, x0 + 0.02, x1 - 0.02, y1 - 0.2, y1 + 0.02, 0.94, 1.02, '#571727', { top: '#7d2537' });
    // 팔걸이
    box(gg, x0, x0 + 0.13, y0 + 0.06, y1 - 0.04, 0.44, 0.68, '#46111f', { top: '#6b1e2f', right: '#340b14' });
    box(gg, x1 - 0.13, x1, y0 + 0.06, y1 - 0.04, 0.44, 0.68, '#46111f', { top: '#6b1e2f', right: '#340b14' });
    // 쿠션
    box(gg, x0 + 0.15, x1 - 0.15, y0 + 0.14, y0 + 0.46, 0.44, 0.6, '#521524', { top: '#73202f', right: '#380c15' });
    line(gg, P(x0 + 0.17, y0 + 0.16, 0.605), P(x1 - 0.17, y0 + 0.16, 0.605), 'rgba(255,200,150,.2)', 1.1);
    // 등쿠션
    box(gg, x0 + 0.2, x1 - 0.2, y1 - 0.3, y1 - 0.2, 0.55, 0.86, '#6b1e2f', { top: '#8a2c3f' });
    // 황동 스터드
    for (var sx2 = x0 + 0.1; sx2 < x1 - 0.06; sx2 += 0.12) {
      var sp2 = P(sx2, y1 + 0.015, 1.02);
      gg.fillStyle = 'rgba(246,214,158,.75)';
      gg.beginPath(); gg.arc(sp2.x, sp2.y, 0.8, 0, TAU); gg.fill();
    }
  }

  function sideTable(gg, x, y) {
    box(gg, x - 0.26, x + 0.26, y - 0.26, y + 0.26, 0.5, 0.55, '#1e1815', { top: '#3a2f28' });
    cyl(gg, x, y, 0.05, 0, 0.5, '#87642f');
    candle(gg, x - 0.08, y + 0.02, 0.55, 0.22, 0.05);
    candle(gg, x + 0.09, y - 0.06, 0.55, 0.15, 0.045);
    airGlow(gg, x, y, 0.75, 0.55, '#ffb266', 0.12);
  }

  function floorLamp(gg, x, y) {
    var base = P(x, y, 0), top = P(x, y, 2.15);
    gg.strokeStyle = '#a98a52'; gg.lineWidth = 1.6;
    gg.beginPath();
    gg.moveTo(base.x, base.y);
    gg.bezierCurveTo(base.x - 6, base.y - U(1.1), top.x - U(0.42), top.y, top.x - U(0.12), top.y);
    gg.stroke();
    // 갓
    poly(gg, [P(x - 0.14, y, 2.0), P(x + 0.14, y, 2.0), P(x + 0.2, y, 2.3), P(x - 0.2, y, 2.3)], '#c9a263');
    airGlow(gg, x, y, 1.95, 1.25, '#ffbb70', 0.34);
    floorPool(gg, x, y, 1.5, '#ff9f52', 0.22);
    cyl(gg, x, y, 0.16, 0, 0.04, '#8a6a35');
  }

  function barCart(gg, x0, x1, y0, y1) {
    shadow(gg, (x0 + x1) / 2, (y0 + y1) / 2, 0.55, 0.35, 0.35);
    // 프레임
    [[x0 + 0.04, y0 + 0.04], [x1 - 0.04, y0 + 0.04], [x0 + 0.04, y1 - 0.04], [x1 - 0.04, y1 - 0.04]].forEach(function (l) {
      box(gg, l[0] - 0.025, l[0] + 0.025, l[1] - 0.025, l[1] + 0.025, 0, 0.95, '#a98646', { top: '#e2c184' });
    });
    box(gg, x0, x1, y0, y1, 0.42, 0.46, '#241a16', { top: '#3a2c24' });
    box(gg, x0, x1, y0, y1, 0.9, 0.94, '#241a16', { top: '#3a2c24' });
    // 병
    var bottles = [[x0 + 0.2, y0 + 0.18, '#2f5d3a', 0.34], [x0 + 0.4, y0 + 0.22, '#6a3a1c', 0.3], [x0 + 0.62, y0 + 0.2, '#8a5a20', 0.38], [x0 + 0.55, y0 + 0.5, '#3a2450', 0.26]];
    bottles.forEach(function (b) {
      cyl(gg, b[0], b[1], 0.055, 0.94, 0.94 + b[3], b[2]);
      cyl(gg, b[0], b[1], 0.022, 0.94 + b[3], 0.94 + b[3] + 0.1, '#c9a263');
    });
    // 잔
    [x0 + 0.25, x0 + 0.45, x0 + 0.65].forEach(function (cx) {
      cyl(gg, cx, y1 - 0.18, 0.035, 0.46, 0.62, 'rgba(220,235,240,.55)');
    });
    // 샴페인 버킷
    cyl(gg, x1 - 0.2, y0 + 0.22, 0.13, 0.94, 1.14, '#d8cfae');
    cyl(gg, x1 - 0.2, y0 + 0.22, 0.1, 1.14, 1.16, '#f4ecd2');
    cyl(gg, x1 - 0.2, y0 + 0.22, 0.04, 1.05, 1.42, '#2f4a2a');
    cyl(gg, x1 - 0.2, y0 + 0.22, 0.022, 1.42, 1.5, '#c9a263');
    airGlow(gg, x1 - 0.2, y0 + 0.22, 1.25, 0.55, '#fff0c8', 0.22);
    airGlow(gg, (x0 + x1) / 2, (y0 + y1) / 2, 1.1, 1.1, '#ffae66', 0.2);
    // 촛불
    candle(gg, x0 + 0.15, y1 - 0.45, 0.94, 0.24, 0.05);
  }

  function chaise(gg, x0, x1, y0, y1) {
    shadow(gg, (x0 + x1) / 2, (y0 + y1) / 2, 0.8, 0.5, 0.35);
    box(gg, x0, x1, y0, y1, 0.14, 0.4, '#2c0a11', { top: '#45121c', right: '#1c060b' });
    box(gg, x0 + 0.04, x1 - 0.04, y0 + 0.06, y1 - 0.1, 0.4, 0.52, '#3a0e18', { top: '#551a26', right: '#280710' });
    // 접힌 담요 (발치)
    poly(gg, [P(x1 - 0.62, y0 + 0.12, 0.545), P(x1 - 0.08, y0 + 0.12, 0.545), P(x1 - 0.08, y1 - 0.16, 0.545), P(x1 - 0.62, y1 - 0.16, 0.545)],
      vgrad(gg, P(0, 0, 0.545).y, P(0, 0, 0.5).y, [[0, '#d9c7a8'], [1, '#b39a78']]));
    line(gg, P(x1 - 0.62, y0 + 0.14, 0.55), P(x1 - 0.62, y1 - 0.18, 0.55), 'rgba(255,240,214,.25)', 1);
    // 등받이(머리 쪽)
    box(gg, x0, x0 + 0.3, y0, y1, 0.42, 0.92, '#380c16', { top: '#551523', right: '#24070e' });
    // 베개
    box(gg, x0 + 0.36, x0 + 0.72, y0 + 0.18, y0 + 0.6, 0.55, 0.74, '#c9b394', { top: '#e6d4b4' });
    box(gg, x0 + 0.4, x0 + 0.7, y0 + 0.7, y1 - 0.2, 0.55, 0.68, '#7d1d2b', { top: '#a83043' });
    // 담요
    poly(gg, [P(x0 + 0.9, y1 - 0.05, 0.56), P(x1 - 0.05, y1 - 0.05, 0.56), P(x1 - 0.05, y1 + 0.02, 0.3), P(x0 + 0.9, y1 + 0.02, 0.3)],
      vgrad(gg, P(0, y1, 0.56).y, P(0, y1, 0.3).y, [[0, '#d7c3a2'], [1, '#a48c6b']]));
    // 다리
    [[x0 + 0.1, y0 + 0.1], [x1 - 0.1, y0 + 0.1], [x0 + 0.1, y1 - 0.1], [x1 - 0.1, y1 - 0.1]].forEach(function (l) {
      box(gg, l[0] - 0.025, l[0] + 0.025, l[1] - 0.025, l[1] + 0.025, 0, 0.14, '#8a6a35');
    });
  }

  function cocktailTable(gg, x, y) {
    shadow(gg, x, y, 0.45, 0.3, 0.35);
    cyl(gg, x, y, 0.38, 0.62, 0.68, '#2a1a14');
    cyl(gg, x, y, 0.4, 0.68, 0.7, '#c9a263');
    cyl(gg, x, y, 0.05, 0, 0.62, '#a98646');
    cyl(gg, x, y, 0.22, 0, 0.03, '#8a6a35');
    // 칵테일 잔
    cyl(gg, x - 0.1, y + 0.05, 0.045, 0.7, 0.78, 'rgba(230,240,240,.55)');
    // 촛불
    candle(gg, x + 0.12, y - 0.05, 0.7, 0.18, 0.045);
    airGlow(gg, x, y, 0.95, 0.8, '#ffb266', 0.16);
  }
  function stool(gg, x, y) {
    shadow(gg, x, y, 0.24, 0.16, 0.3);
    cyl(gg, x, y, 0.17, 0.42, 0.5, '#5a2412');
    cyl(gg, x, y, 0.18, 0.5, 0.53, '#8a4526');
    cyl(gg, x, y, 0.035, 0, 0.42, '#a98646');
    cyl(gg, x, y, 0.12, 0, 0.025, '#8a6a35');
  }

  function lantern(gg, x, y, h) {
    // 유리 랜턴 + 촛불
    box(gg, x - 0.16, x + 0.16, y - 0.16, y + 0.16, 0.02, 0.05, '#a98646');
    box(gg, x - 0.14, x + 0.14, y - 0.14, y + 0.14, 0.05, h, 'rgba(255,230,200,.10)', { top: 'rgba(255,230,200,.16)', right: 'rgba(255,220,180,.08)' });
    candle(gg, x, y, 0.06, h * 0.45, 0.04);
    airGlow(gg, x, y, h, 0.8, '#ffb266', 0.2);
  }

  /* ---------------- 작업실 ---------------- */
  function drawWork(gg) {
    // 작업실 펜던트
    pendant(gg, 2.15, 2.85, 2.62);
    // 책상 (왼쪽 창가를 향해 길게)
    shadow(gg, 2.1, 2.9, 1.2, 1.0, 0.35);
    box(gg, 1.05, 2.85, 1.45, 4.45, 0.72, 0.79, '#241a14', { top: '#4a3426', right: '#2b1e15', left: '#1a110c' });
    line(gg, P(1.05, 1.45, 0.795), P(2.85, 1.45, 0.795), 'rgba(255,225,190,.16)', 1);
    // 다리
    [[1.15, 1.55], [2.75, 1.55], [1.15, 4.35], [2.75, 4.35]].forEach(function (l) {
      box(gg, l[0] - 0.035, l[0] + 0.035, l[1] - 0.035, l[1] + 0.035, 0, 0.72, '#8a6a35', { top: '#d8b878' });
    });
    // 책상 가죽 매트
    box(gg, 1.22, 2.72, 1.72, 4.15, 0.79, 0.796, '#1b1410', { top: '#2a1f18' });
    line(gg, P(1.22, 1.72, 0.797), P(2.72, 1.72, 0.797), 'rgba(201,162,99,.4)', 1);
    line(gg, P(2.72, 1.72, 0.797), P(2.72, 4.15, 0.797), 'rgba(201,162,99,.3)', 1);
    // 모니터 (카메라 쪽으로 빛)
    box(gg, 2.42, 2.66, 3.28, 3.92, 0.79, 0.83, '#26262c', { top: '#3c3c44' });
    box(gg, 2.5, 2.58, 3.5, 3.7, 0.83, 1.02, '#26262c');
    box(gg, 2.34, 2.42, 3.16, 4.04, 0.98, 1.42, '#14161c', { top: '#2c3038', right: '#0f1116' });
    poly(gg, [P(2.425, 3.2, 1.0), P(2.425, 4.0, 1.0), P(2.425, 4.0, 1.4), P(2.425, 3.2, 1.4)], 'rgba(90,150,215,.55)');
    line(gg, P(2.43, 3.3, 1.22), P(2.43, 3.9, 1.22), 'rgba(190,230,255,.65)', 1);
    airGlow(gg, 2.4, 3.6, 1.2, 1.1, '#7fbcff', 0.28);
    // 노트북
    box(gg, 1.5, 1.95, 2.2, 2.65, 0.796, 0.816, '#2a2a2e', { top: '#43434a' });
    poly(gg, [P(1.5, 2.2, 0.81), P(1.95, 2.2, 0.81), P(1.95, 2.26, 1.14), P(1.5, 2.26, 1.14)], '#1c2430');
    airGlow(gg, 1.72, 2.3, 1.0, 0.75, '#8fc6ff', 0.34);
    floorPool(gg, 1.7, 2.4, 1.5, '#7fb8f0', 0.1);
    line(gg, P(1.55, 2.24, 1.1), P(1.9, 2.24, 1.1), 'rgba(150,205,255,.5)', 1);
    // 데스크 램프
    cyl(gg, 2.55, 1.8, 0.09, 0.79, 0.83, '#8a6a35');
    line(gg, P(2.55, 1.8, 0.83), P(2.45, 1.85, 1.32), '#a98646', 2);
    poly(gg, [P(2.36, 1.8, 1.32), P(2.56, 1.8, 1.32), P(2.52, 1.8, 1.5), P(2.4, 1.8, 1.5)], '#c9a263');
    airGlow(gg, 2.45, 1.85, 1.3, 1.05, '#ffc684', 0.46);
    floorPool(gg, 2.3, 2.2, 2.1, '#ffa050', 0.24);
    // 서류 · 컵
    box(gg, 2.1, 2.5, 3.0, 3.3, 0.79, 0.805, '#d9cdb6', { top: '#efe6d2' });
    cyl(gg, 2.2, 3.85, 0.075, 0.796, 0.9, '#e8dcc6');
    airGlow(gg, 2.2, 3.85, 0.92, 0.3, '#ffd9a0', 0.12);
    // 펜 컵 · 소품
    cyl(gg, 1.35, 1.95, 0.06, 0.796, 0.9, '#3a2a1c');
    line(gg, P(1.35, 1.95, 0.9), P(1.4, 1.93, 1.05), '#e0c084', 1.2);
    line(gg, P(1.35, 1.97, 0.9), P(1.31, 1.99, 1.02), '#c46d7a', 1.2);
    // 서류 뭉치
    box(gg, 1.6, 2.15, 1.8, 2.05, 0.796, 0.83, '#d9cdb6', { top: '#efe6d2' });
    box(gg, 1.65, 2.1, 1.82, 2.02, 0.83, 0.85, '#e6dcc8', { top: '#f6efdd' });
    // 사무의자
    officeChair(gg, 3.3, 2.95);
    // 서가
    shelf(gg, 0.75, 3.6, 4.55, 5.0);
    // 러그
    rug(gg, 1.35, 1.4, 3.85, 3.95, '#2a1d1a', '#3b2a24');
    // 코너 플로어 램프
    floorLamp(gg, 4.35, 4.55);
    // 화분
    plant(gg, 4.75, 1.0, 0.9);
    // 촛불
    candle(gg, 1.25, 4.2, 0.0, 0.2, 0.05);
    airGlow(gg, 1.25, 4.2, 0.4, 0.6, '#ffb266', 0.1);
  }

  function officeChair(gg, x, y) {
    shadow(gg, x, y, 0.4, 0.28, 0.4);
    cyl(gg, x, y, 0.05, 0.1, 0.42, '#3a3a40');
    box(gg, x - 0.22, x + 0.22, y - 0.2, y + 0.2, 0.4, 0.48, '#2a2a30', { top: '#3e3e46' });
    box(gg, x - 0.2, x + 0.2, y + 0.16, y + 0.28, 0.48, 1.0, '#242429', { top: '#3a3a42', right: '#1c1c20' });
    // 바퀴
    [[-0.18, 0.18], [0.18, 0.18], [-0.18, -0.18], [0.18, -0.18]].forEach(function (o) {
      cyl(gg, x + o[0], y + o[1], 0.035, 0, 0.06, '#1a1a1e');
    });
  }

  function shelf(gg, x0, x1, y0, y1) {
    box(gg, x0, x1, y0, y1, 0, 1.95, '#3a2418', { top: '#4b2f1e', right: '#2a1a12', left: '#1b100a' });
    // 선반
    for (var z = 0.55; z < 1.9; z += 0.45) {
      box(gg, x0 + 0.05, x1 - 0.05, y0 + 0.02, y1 - 0.04, z, z + 0.03, '#5a3a26', { top: '#6d482f' });
      // 책
      var bx = x0 + 0.12;
      while (bx < x1 - 0.2) {
        var w = 0.05 + Math.random() * 0.06;
        var hh = 0.18 + Math.random() * 0.12;
        var cols = ['#5b1b25', '#2f3a48', '#4a3a22', '#3a4a3a', '#3a2a44'];
        box(gg, bx, bx + w, y0 + 0.05, y1 - 0.08, z + 0.03, z + 0.03 + hh, cols[Math.floor(Math.random() * cols.length)]);
        bx += w + 0.015;
      }
    }
    // LED 스트립
    line(gg, P(x0 + 0.05, y1 - 0.02, 1.95), P(x1 - 0.05, y1 - 0.02, 1.95), 'rgba(255,190,110,.75)', 1.4);
    airGlow(gg, (x0 + x1) / 2, y1, 1.9, 1.1, '#ffb266', 0.16);
  }

  /* ---------------- 회의실 ---------------- */
  function drawMeet(gg) {
    // 유리벽 안쪽 바닥 톤
    poly(gg, [P(8.55, 0.55, 0.008), P(W - 0.2, 0.55, 0.008), P(W - 0.2, 5.62, 0.008), P(8.55, 5.62, 0.008)], 'rgba(40,50,66,.10)');

    // 테이블
    shadow(gg, 12.1, 3.1, 1.7, 0.9, 0.4);
    box(gg, 10.35, 13.85, 2.2, 3.95, 0.74, 0.8, '#1a1614', { top: '#3a3029', right: '#14100e', left: '#0d0a09' });
    line(gg, P(10.35, 2.2, 0.805), P(13.85, 2.2, 0.805), 'rgba(255,235,205,.2)', 1);
    [[10.55, 2.45], [13.65, 2.45], [10.55, 3.7], [13.65, 3.7]].forEach(function (l) {
      box(gg, l[0] - 0.04, l[0] + 0.04, l[1] - 0.04, l[1] + 0.04, 0, 0.74, '#8a6a35');
    });
    // 의자 6
    meetingChair(gg, 11.0, 1.72, 1); meetingChair(gg, 12.1, 1.72, 1); meetingChair(gg, 13.2, 1.72, 1);
    meetingChair(gg, 11.0, 4.4, -1); meetingChair(gg, 12.1, 4.4, -1); meetingChair(gg, 13.2, 4.4, -1);
    meetingChair(gg, 14.45, 3.05, 2);
    // 펜던트
    pendant(gg, 11.2, 3.05, 2.55);
    pendant(gg, 12.95, 3.05, 2.55);
    // 테이블 소품
    box(gg, 11.6, 12.0, 2.75, 3.1, 0.8, 0.815, '#e3d8c4', { top: '#f2ead9' });
    cyl(gg, 12.7, 3.0, 0.07, 0.8, 0.92, 'rgba(210,230,235,.6)');
    candle(gg, 12.35, 2.55, 0.8, 0.2, 0.045);
    candle(gg, 12.5, 2.5, 0.8, 0.13, 0.04);
    // 사이드보드
    box(gg, 9.0, 10.1, 4.9, 5.35, 0, 0.85, '#33251c', { top: '#4a372a', right: '#2a1e16' });
    cyl(gg, 9.25, 5.1, 0.06, 0.85, 1.15, '#2f5d3a');
    cyl(gg, 9.45, 5.12, 0.05, 0.85, 1.05, '#6a3a1c');
    [9.7, 9.9].forEach(function (cx) { cyl(gg, cx, 5.1, 0.03, 0.85, 0.95, 'rgba(220,235,240,.5)'); });
    // 미디어 월
    box(gg, 12.95, 15.3, 0.35, 0.5, 0, 2.9, '#2a1c14', { top: '#3a281c', right: '#20140e' });
    box(gg, 13.35, 14.95, 0.42, 0.46, 1.0, 1.85, '#0c1420', { top: '#0c1420', right: '#0c1420' });
    airGlow(gg, 14.15, 0.5, 1.45, 1.3, '#6aa8e8', 0.16);
    line(gg, P(13.4, 0.44, 1.3), P(14.9, 0.44, 1.3), 'rgba(140,200,255,.45)', 1);
    // 유리 파티션
    glassWall(gg, 8.6, 0.55, 5.62, 2.95, 'x');
    glassWall(gg, 5.62, 8.6, 9.28, 2.95, 'y');
    glassWall(gg, 5.62, 10.42, W - 0.2, 2.95, 'y');
    // 열린 유리 도어 프레임
    box(gg, 9.24, 9.34, 5.58, 5.66, 0, 2.95, 'rgba(201,162,99,.55)', { top: '#e8cd97', right: '#a98646' });
    box(gg, 10.36, 10.46, 5.58, 5.66, 0, 2.95, 'rgba(201,162,99,.55)', { top: '#e8cd97', right: '#a98646' });
    line(gg, P(9.28, 5.62, 2.95), P(10.42, 5.62, 2.95), 'rgba(255,220,170,.35)', 2);
  }

  function meetingChair(gg, x, y, dir) {
    var back = 0.22;
    var y0 = dir > 0 ? y - 0.2 : y - 0.24;
    box(gg, x - 0.22, x + 0.22, y0, y0 + 0.44, 0.42, 0.5, '#2b2b30', { top: '#3e3e46' });
    if (dir === 1) box(gg, x - 0.22, x + 0.22, y0 - 0.06, y0 + 0.02, 0.5, 0.95, '#232327', { top: '#38383e' });
    else if (dir === -1) box(gg, x - 0.22, x + 0.22, y0 + 0.42, y0 + 0.5, 0.5, 0.95, '#232327', { top: '#38383e' });
    else box(gg, x + 0.2, x + 0.28, y0, y0 + 0.44, 0.5, 0.95, '#232327', { top: '#38383e' });
    [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]].forEach(function (o) {
      box(gg, x + o[0] - 0.02, x + o[0] + 0.02, y + o[1] - 0.02, y + o[1] + 0.02, 0, 0.42, '#8a6a35');
    });
  }

  function pendant(gg, x, y, z) {
    line(gg, P(x, y, 4.0), P(x, y, z + 0.34), 'rgba(201,162,99,.55)', 1);
    cyl(gg, x, y, 0.11, z + 0.02, z + 0.06, '#a98646');
    poly(gg, [P(x - 0.12, y, z + 0.02), P(x + 0.12, y, z + 0.02), P(x + 0.26, y, z + 0.3), P(x - 0.26, y, z + 0.3)], '#b08a48');
    poly(gg, [P(x - 0.26, y, z + 0.3), P(x + 0.26, y, z + 0.3), P(x + 0.2, y, z + 0.36), P(x - 0.2, y, z + 0.36)], '#e6c78a');
    airGlow(gg, x, y, z, 1.15, '#ffc080', 0.34);
    floorPool(gg, x, y, 1.35, '#ffab5c', 0.2);
  }

  function glassWall(gg, a0, a1, b1, h, axis) {
    var y0, y1, x0, x1;
    if (axis === 'x') { x0 = a0; x1 = a0; y0 = a1; y1 = b1; }
    else { y0 = a0; y1 = a0; x0 = a1; x1 = b1; }
    var p1 = P(x0, y0, 0), p2 = P(x1, y1, 0), p3 = P(x1, y1, h), p4 = P(x0, y0, h);
    var gr = gg.createLinearGradient(p4.x, p4.y, p1.x, p1.y);
    gr.addColorStop(0, 'rgba(150,190,230,.06)');
    gr.addColorStop(0.6, 'rgba(190,210,235,.035)');
    gr.addColorStop(1, 'rgba(255,190,140,.05)');
    poly(gg, [p1, p2, p3, p4], gr);
    poly(gg, [p1, p2, p3, p4], null, 'rgba(201,162,99,.55)', 1.3);
    // 상단 황동 레일
    poly(gg, [p4, P(x1, y1, h), P(x1, y1, h + 0.06), P(x0, y0, h + 0.06)], 'rgba(201,162,99,.55)');
    // 기둥
    var len = axis === 'x' ? (b1 - a1) : (x1 - x0);
    var n = Math.max(1, Math.round(len / 1.6));
    for (var i = 1; i < n; i++) {
      var t = i / n;
      var xx = lerp(x0, x1, t), yy = lerp(y0, y1, t);
      line(gg, P(xx, yy, 0), P(xx, yy, h), 'rgba(201,162,99,.4)', 1.1);
    }
  }

  /* ---------------- 가운데 창가 노크 ---------------- */
  function drawNook(gg) {
    // 콘솔
    box(gg, 5.5, 7.7, 0.75, 1.15, 0.78, 0.86, '#1e1815', { top: '#3a2f28', right: '#171210' });
    [[5.6, 0.85], [7.6, 0.85]].forEach(function (l) {
      box(gg, l[0] - 0.04, l[0] + 0.04, l[1] - 0.04, l[1] + 0.04, 0, 0.78, '#8a6a35');
    });
    // 조각 + 촛대
    candle(gg, 5.75, 0.95, 0.86, 0.3, 0.05);
    candle(gg, 5.95, 0.95, 0.86, 0.2, 0.045);
    box(gg, 7.2, 7.45, 0.85, 1.1, 0.86, 1.16, '#6b5136', { top: '#93724a' });
    cyl(gg, 7.32, 0.97, 0.07, 1.16, 1.3, '#a8865a');
    // 리딩 체어
    shadow(gg, 6.6, 4.2, 0.55, 0.4, 0.35);
    box(gg, 6.2, 7.0, 3.6, 4.4, 0.18, 0.44, '#1e3a30', { top: '#31584a', right: '#162a23' });
    box(gg, 6.2, 7.0, 4.2, 4.44, 0.44, 0.95, '#24463a', { top: '#3b6b58', right: '#18332a' });
    box(gg, 6.2, 6.34, 3.6, 4.4, 0.44, 0.66, '#24463a', { top: '#3b6b58', right: '#18332a' });
    box(gg, 6.3, 6.9, 3.7, 4.1, 0.44, 0.58, '#2c5546', { top: '#3f735f' });
    // 골드 다리
    [[6.26, 3.66], [6.94, 3.66], [6.26, 4.34], [6.94, 4.34]].forEach(function (l) {
      box(gg, l[0] - 0.025, l[0] + 0.025, l[1] - 0.025, l[1] + 0.025, 0, 0.18, '#a98646');
    });
    // 망원경
    telescope(gg, 7.6, 2.4);
    // 화분
    plant(gg, 5.35, 4.75, 1.0);
  }

  function telescope(gg, x, y) {
    var base = P(x, y, 0);
    var top = P(x, y, 1.15);
    gg.strokeStyle = '#a98646'; gg.lineWidth = 1.4;
    [[-0.28, 0.16], [0.3, 0.18], [0, -0.3]].forEach(function (o) {
      var q = P(x + o[0], y + o[1], 0);
      line(gg, top, q, 'rgba(201,162,99,.6)', 1.3);
    });
    var a = P(x, y, 1.15), b = P(x - 0.72, y + 0.66, 1.72);
    line(gg, a, b, '#8a6a35', 10);
    line(gg, a, b, '#b08a48', 7);
    line(gg, a, b, 'rgba(255,225,180,.4)', 2);
    var c = P(x - 0.8, y + 0.73, 1.78);
    gg.fillStyle = '#c9a263'; gg.beginPath(); gg.arc(c.x, c.y, 4.2, 0, TAU); gg.fill();
    gg.fillStyle = 'rgba(20,14,10,.9)'; gg.beginPath(); gg.arc(c.x, c.y, 2.6, 0, TAU); gg.fill();
  }

  function plant(gg, x, y, k) {
    shadow(gg, x, y, 0.34 * k, 0.22 * k, 0.4);
    cyl(gg, x, y, 0.22 * k, 0, 0.34 * k, '#7a5a3a');
    var R = rng(Math.round(x * 100 + y * 7));
    for (var i = 0; i < 9; i++) {
      var ang = -Math.PI / 2 + (R() - 0.5) * 2.2;
      var len = (0.55 + R() * 0.55) * k;
      var p0 = P(x, y, 0.32 * k);
      var p1 = P(x + Math.cos(ang) * 0.1, y + Math.sin(ang) * 0.1, 0.32 * k + len);
      var p2 = P(x + Math.cos(ang) * 0.34, y + Math.sin(ang) * 0.34, 0.32 * k + len * 0.8);
      gg.beginPath();
      gg.moveTo(p0.x, p0.y);
      gg.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
      gg.strokeStyle = i % 2 ? '#2f4a34' : '#3d5c40';
      gg.lineWidth = (3 + R() * 4) * k;
      gg.lineCap = 'round';
      gg.stroke();
    }
    gg.lineCap = 'butt';
  }

  /* ---------------- 촛불 ---------------- */
  function candle(gg, x, y, z, h, r) {
    var wax = '#e8dcc0';
    cyl(gg, x, y, r, z, z + h, wax);
    // 심지
    var tip = P(x, y, z + h + 0.02);
    gg.strokeStyle = '#241a12'; gg.lineWidth = 1;
    gg.beginPath(); gg.moveTo(tip.x, tip.y); gg.lineTo(tip.x, tip.y - 1.6); gg.stroke();
    flames.push({ x: x, y: y, z: z + h + 0.03, s: 0.5 + h * 0.9, seed: Math.random() * TAU });
    airGlow(gg, x, y, z + h + 0.12, 0.42, '#ffb266', 0.16);
  }

  /* ---------------- 빛 번짐 ---------------- */
  function drawLightWash(gg) {
    gg.save();
    gg.globalCompositeOperation = 'lighter';
    airGlow(gg, 0.9, 8.7, 1.1, 4.4, '#ff7a2e', 0.16);
    airGlow(gg, 4.5, 8.6, 1.2, 3.4, '#ff9a4a', 0.07);
    airGlow(gg, 11.2, 3.0, 2.2, 3.0, '#ffbe7a', 0.08);
    airGlow(gg, 2.4, 2.5, 1.0, 2.6, '#ffb266', 0.06);
    airGlow(gg, 7.0, 0.8, 1.6, 3.4, '#6f9fd8', 0.06);
    airGlow(gg, 0.6, 8.7, 0.6, 7.5, '#ff8a3d', 0.09);
    airGlow(gg, 1.9, 8.6, 1.5, 4.0, '#ff9a50', 0.06);
    airGlow(gg, 4.6, 9.4, 0.5, 5.4, '#ff8f45', 0.07);
    airGlow(gg, 7.0, 9.5, 0.6, 3.2, '#ffb066', 0.05);
    gg.restore();
  }

  function drawVignette(gg) {
    var gr = gg.createRadialGradient(cw * 0.5, ch * 0.46, Math.min(cw, ch) * 0.26, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.75);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.65, 'rgba(18,7,4,.30)');
    gr.addColorStop(1, 'rgba(12,4,3,.76)');
    gg.fillStyle = gr; gg.fillRect(0, 0, cw, ch);
    // 아래쪽 어둠
    var b = gg.createLinearGradient(0, ch * 0.7, 0, ch);
    b.addColorStop(0, 'rgba(0,0,0,0)');
    b.addColorStop(1, 'rgba(0,0,0,.55)');
    gg.fillStyle = b; gg.fillRect(0, ch * 0.7, cw, ch * 0.3);
  }

  /* =========================================================
     동적: 불꽃
     ========================================================= */
  function drawFire(g2, t) {
    var midY = (FIRE.y0 + FIRE.y1) / 2;
    var flick = 0.86 + 0.14 * Math.sin(t * 6.7) + 0.06 * Math.sin(t * 11.3 + 1.7);

    g2.save();
    g2.globalCompositeOperation = 'lighter';

    // 화구 전체를 채우는 열기
    var cx = P(FIRE.x - 0.03, midY, 0.72);
    var rr = U(0.95);
    var gr = g2.createRadialGradient(cx.x, cx.y, 0, cx.x, cx.y, rr);
    gr.addColorStop(0, 'rgba(255,206,140,' + (0.42 * flick) + ')');
    gr.addColorStop(0.4, 'rgba(255,120,45,' + (0.26 * flick) + ')');
    gr.addColorStop(1, 'rgba(255,60,10,0)');
    g2.fillStyle = gr;
    g2.beginPath(); g2.arc(cx.x, cx.y, rr, 0, TAU); g2.fill();

    // 큰 불빛 (방 전체)
    var oc = P(0.7, midY, 1.0);
    var orad = U(3.9);
    var og = g2.createRadialGradient(oc.x, oc.y, 0, oc.x, oc.y, orad);
    og.addColorStop(0, 'rgba(255,158,80,' + (0.2 * flick) + ')');
    og.addColorStop(0.32, 'rgba(255,110,40,' + (0.12 * flick) + ')');
    og.addColorStop(1, 'rgba(255,70,10,0)');
    g2.fillStyle = og;
    g2.beginPath(); g2.arc(oc.x, oc.y, orad, 0, TAU); g2.fill();

    // 장작 위 잉걸불
    var bed = P(FIRE.x - 0.04, midY, 0.47);
    var bg = g2.createRadialGradient(bed.x, bed.y, 0, bed.x, bed.y, U(1.0));
    bg.addColorStop(0, 'rgba(255,170,90,' + (0.42 * flick) + ')');
    bg.addColorStop(1, 'rgba(255,90,20,0)');
    g2.fillStyle = bg;
    g2.beginPath(); g2.arc(bed.x, bed.y, U(1.0), 0, TAU); g2.fill();

    // 불꽃 혀 — 두 겹
    var n = 9, span = FIRE.y1 - FIRE.y0 - 0.3;
    for (var layer = 0; layer < 2; layer++) {
      for (var i = 0; i < n; i++) {
        var yy = FIRE.y0 + 0.15 + span * (i + 0.5) / n + Math.sin(t * 1.4 + i) * 0.03;
        var ph = t * 4.1 + i * 1.37 + layer;
        var h = 0.42 + 0.26 * Math.sin(ph) + 0.14 * Math.sin(ph * 2.3 + 1) + layer * 0.12;
        var w = (0.062 + 0.018 * Math.sin(ph * 1.7)) * (layer ? 0.62 : 1);
        var bx = FIRE.x - 0.05 + layer * 0.012;
        var b = P(bx, yy, FIRE.z0 + 0.1);
        var tip = P(bx, yy + Math.sin(t * 1.9 + i * 1.1) * 0.06, FIRE.z0 + 0.1 + Math.max(0.22, h));
        var l = P(bx, yy - w, FIRE.z0 + 0.12), r = P(bx, yy + w, FIRE.z0 + 0.12);
        var lg = g2.createLinearGradient(b.x, b.y, tip.x, tip.y);
        if (layer === 0) {
          lg.addColorStop(0, 'rgba(255,150,60,.55)');
          lg.addColorStop(0.5, 'rgba(255,110,35,.34)');
          lg.addColorStop(1, 'rgba(255,70,10,0)');
        } else {
          lg.addColorStop(0, 'rgba(255,248,214,.95)');
          lg.addColorStop(0.42, 'rgba(255,206,120,.85)');
          lg.addColorStop(1, 'rgba(255,140,40,0)');
        }
        g2.fillStyle = lg;
        g2.beginPath();
        g2.moveTo(l.x, l.y);
        g2.quadraticCurveTo((l.x + tip.x) / 2 - U(0.03), (l.y + tip.y) / 2, tip.x, tip.y);
        g2.quadraticCurveTo((r.x + tip.x) / 2 + U(0.03), (r.y + tip.y) / 2, r.x, r.y);
        g2.closePath();
        g2.fill();
      }
    }

    // 불씨
    embers.forEach(function (e) {
      var life = (t * 0.32 * e.sp + e.t) % 1;
      var px = P(0.68, e.y + e.dx * life, 0.55 + life * 2.0);
      var a = (1 - life) * 0.85;
      g2.fillStyle = 'rgba(255,' + Math.round(150 + 80 * (1 - life)) + ',90,' + a + ')';
      g2.beginPath(); g2.arc(px.x, px.y, 1.1 + (1 - life) * 1.5, 0, TAU); g2.fill();
    });

    g2.restore();
  }

  function drawCandles(g2, t) {
    g2.save();
    g2.globalCompositeOperation = 'lighter';
    for (var i = 0; i < flames.length; i++) {
      var f = flames[i];
      var p = P(f.x, f.y, f.z);
      var fl = 0.7 + 0.3 * Math.sin(t * 9 + f.seed) * Math.sin(t * 3.7 + f.seed * 2);
      var h = U(0.085 * f.s) * (0.8 + fl * 0.5);
      var w = U(0.026 * f.s);
      var gr = g2.createRadialGradient(p.x, p.y, 0, p.x, p.y, w * 6);
      gr.addColorStop(0, 'rgba(255,230,170,' + (0.5 * fl + 0.2) + ')');
      gr.addColorStop(0.4, 'rgba(255,170,80,' + (0.22 * fl) + ')');
      gr.addColorStop(1, 'rgba(255,140,60,0)');
      g2.fillStyle = gr;
      g2.beginPath(); g2.arc(p.x, p.y, w * 6, 0, TAU); g2.fill();
      // 불꽃
      var lg = g2.createLinearGradient(p.x, p.y, p.x, p.y - h);
      lg.addColorStop(0, 'rgba(255,240,200,.95)');
      lg.addColorStop(0.5, 'rgba(255,180,90,.85)');
      lg.addColorStop(1, 'rgba(255,120,40,0)');
      g2.fillStyle = lg;
      g2.beginPath();
      g2.moveTo(p.x - w, p.y);
      g2.quadraticCurveTo(p.x - w * 0.6, p.y - h * 0.6, p.x + Math.sin(t * 6 + f.seed) * w * 0.4, p.y - h);
      g2.quadraticCurveTo(p.x + w * 0.7, p.y - h * 0.55, p.x + w, p.y);
      g2.closePath();
      g2.fill();
    }
    g2.restore();
  }

  /* =========================================================
     캐릭터
     ========================================================= */
  var seikaImgWork = new Image(); seikaImgWork.src = 'assets/avatars/seika-sprite-working.png?v=17';
  var seikaImgRest = new Image(); seikaImgRest.src = 'assets/avatars/seika-sprite-resting.png?v=17';
  var aikaImgWork = new Image(); aikaImgWork.src = 'assets/avatars/aika-sprite-working.png?v=17';
  var aikaImgRest = new Image(); aikaImgRest.src = 'assets/avatars/aika-sprite-resting.png?v=17';
  function seikaLook(st) {
    var mode = seikaMode;
    if (mode === 'auto') mode = (st === 'working' || st === 'meeting') ? 'working' : 'resting';
    return mode === 'working' ? 'work' : 'rest';
  }

  function drawAgent(g2, a, t) {
    var pt = P(a.x, a.y, 0);
    var s = S.s;
    var st = a.status;
    var look = LOOKS[a.id] || LOOKS.kyle;
    var outfit = a.id === 'seika' ? seikaLook(st) : 'work';
    var bodyCol = a.id === 'seika' ? (outfit === 'work' ? '#4368c9' : '#d6b78e') : look.suit;

    // 바닥 그림자
    var sh = g2.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, U(0.34));
    sh.addColorStop(0, 'rgba(0,0,0,.5)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    g2.save();
    g2.translate(pt.x, pt.y);
    g2.scale(1, 0.42);
    g2.fillStyle = sh;
    g2.beginPath(); g2.arc(0, 0, U(0.34), 0, TAU); g2.fill();
    g2.restore();

    // 뒤 광휘
    g2.save();
    g2.globalCompositeOperation = 'lighter';
    var halo = g2.createRadialGradient(pt.x, pt.y - U(0.9), 0, pt.x, pt.y - U(0.9), U(1.15));
    halo.addColorStop(0, 'rgba(255,170,100,.14)');
    halo.addColorStop(1, 'rgba(255,140,70,0)');
    g2.fillStyle = halo;
    g2.beginPath(); g2.arc(pt.x, pt.y - U(0.9), U(1.15), 0, TAU); g2.fill();
    g2.restore();

    var bob = 0;
    if (a.moving) bob = Math.abs(Math.sin(a.phase * 9)) * U(0.035);
    else if (motionOn && !a.seated) bob = (Math.sin(t * 1.5 + a.seed) * 0.5 + 0.5) * U(0.014);

    g2.save();
    g2.translate(pt.x, pt.y - bob);
    g2.scale(s, s);

    if (a.id === 'seika' || a.id === 'aika') {
      var isWork = a.id === 'seika' ? (outfit === 'work') : (st === 'working' || st === 'meeting');
      var photo = a.id === 'seika' ? (isWork ? seikaImgWork : seikaImgRest) : (isWork ? aikaImgWork : aikaImgRest);
      if (a.face < 0) g2.scale(-1, 1);
      if (a.moving) g2.rotate(Math.sin(a.phase * 9) * 0.024);
      if (photo.complete && photo.naturalWidth > 0) {
        var ph = 2.45;
        var pw = ph * (photo.naturalWidth / photo.naturalHeight);
        g2.save();
        g2.shadowColor = 'rgba(0,0,0,0.58)';
        g2.shadowBlur = 12;
        g2.shadowOffsetY = 3;
        g2.drawImage(photo, -pw / 2, -ph, pw, ph);
        g2.restore();
      }
      g2.restore();
      var stc = (STATUS[st] || STATUS.idle).color;
      g2.save();
      g2.translate(pt.x, pt.y);
      g2.scale(1, 0.42);
      g2.strokeStyle = rgba(stc, 0.55);
      g2.lineWidth = 1.4;
      g2.beginPath(); g2.arc(0, 0, U(0.38), 0, TAU); g2.stroke();
      g2.restore();
      return;
    }
    if (a.face < 0) g2.scale(-1, 1);

    var swing = a.moving ? Math.sin(a.phase * 9) : 0;

    // 다리
    g2.fillStyle = outfit === 'rest' ? '#c9b18c' : '#20242f';
    rr(g2, -0.11 + swing * 0.03, -0.44, 0.09, 0.42, 0.045);
    rr(g2, 0.02 - swing * 0.03, -0.44, 0.09, 0.42, 0.045);
    // 신발
    g2.fillStyle = outfit === 'rest' ? '#c9b696' : '#14161c';
    rr(g2, -0.12 + swing * 0.03, -0.06, 0.11, 0.07, 0.03);
    rr(g2, 0.01 - swing * 0.03, -0.06, 0.11, 0.07, 0.03);

    // 하의
    if (outfit === 'rest') {
      g2.fillStyle = '#e3d3b8';
      rr(g2, -0.16, -0.62, 0.32, 0.2, 0.06);
    } else {
      g2.fillStyle = a.id === 'seika' ? '#232a44' : shade(bodyCol, -0.55);
      rr(g2, -0.15, -0.6, 0.3, 0.22, 0.05);
    }

    // 상의
    var top = outfit === 'rest' ? '#ddc29b' : bodyCol;
    var topDark = shade(top, -0.28);
    var gr2 = g2.createLinearGradient(-0.2, -1.05, 0.2, -0.6);
    gr2.addColorStop(0, shade(top, 0.08));
    gr2.addColorStop(0.55, top);
    gr2.addColorStop(1, topDark);
    g2.fillStyle = gr2;
    g2.beginPath();
    g2.moveTo(-0.2, -1.02);
    g2.quadraticCurveTo(0, -1.08, 0.2, -1.02);
    g2.lineTo(0.17, -0.62);
    g2.quadraticCurveTo(0, -0.58, -0.17, -0.62);
    g2.closePath();
    g2.fill();

    // 셔츠 깃
    if (outfit !== 'rest') {
      g2.fillStyle = '#f3ece0';
      g2.beginPath();
      g2.moveTo(-0.07, -1.05); g2.lineTo(0, -0.86); g2.lineTo(0.07, -1.05);
      g2.closePath(); g2.fill();
      g2.fillStyle = 'rgba(20,20,28,.5)';
      g2.fillRect(-0.005, -0.95, 0.012, 0.3);
    } else {
      // 니트 목
      g2.strokeStyle = 'rgba(180,158,124,.8)'; g2.lineWidth = 0.02;
      g2.beginPath(); g2.arc(0, -1.0, 0.075, 0.15, Math.PI - 0.15); g2.stroke();
    }

    // 팔
    g2.fillStyle = shade(top, -0.1);
    if (outfit === 'rest') {
      // 머그를 든 두 팔
      rr(g2, -0.245, -0.96, 0.075, 0.28, 0.035);
      rr(g2, 0.17, -0.96, 0.075, 0.28, 0.035);
      // 머그
      g2.fillStyle = '#efe6d6';
      rr(g2, -0.045, -0.76, 0.12, 0.11, 0.025);
      g2.fillStyle = '#8a5a30';
      rr(g2, -0.035, -0.75, 0.1, 0.02, 0.01);
      g2.strokeStyle = 'rgba(255,240,220,.5)'; g2.lineWidth = 0.012;
      g2.beginPath(); g2.moveTo(-0.02, -0.8); g2.quadraticCurveTo(-0.06, -0.92, 0.0, -1.0); g2.stroke();
    } else {
      rr(g2, -0.25, -0.98, 0.075, 0.34 + swing * 0.02, 0.035);
      rr(g2, 0.175, -0.98, 0.075, 0.34 - swing * 0.02, 0.035);
    }

    // 헤어 스타일
    var hx = 0, hy = -1.29, hr = 0.295;
    var style = look.style;
    if (outfit === 'rest' && a.id === 'seika') style = 'long';

    // 목
    g2.fillStyle = shade(look.skin, -0.08);
    rr(g2, -0.045, -1.12, 0.09, 0.08, 0.02);

    // 뒤머리 (얼굴 뒤)
    g2.fillStyle = shade(look.hair, -0.12);
    if (style === 'long' || style === 'wave') {
      g2.beginPath();
      g2.ellipse(hx, hy + 0.08, hr * 1.14, hr * 1.16, 0, 0, TAU);
      g2.rect(hx - hr * 1.05, hy + 0.1, hr * 2.1, hr * 1.25);
      g2.fill();
    } else if (style === 'pony' || style === 'high') {
      g2.beginPath(); g2.ellipse(hx + hr * 0.92, hy + hr * 0.22, hr * 0.32, hr * 0.66, -0.35, 0, TAU); g2.fill();
    } else if (style === 'bun') {
      g2.beginPath(); g2.arc(hx, hy - hr * 1.0, hr * 0.42, 0, TAU); g2.fill();
    } else {
      g2.beginPath(); g2.ellipse(hx, hy - hr * 0.05, hr * 1.05, hr * 1.02, 0, 0, TAU); g2.fill();
    }

    // 머리 (얼굴)
    var skinG = g2.createRadialGradient(hx - hr * 0.3, hy - hr * 0.35, hr * 0.1, hx, hy, hr * 1.15);
    skinG.addColorStop(0, '#fff3e2');
    skinG.addColorStop(0.55, look.skin);
    skinG.addColorStop(1, shade(look.skin, -0.2));
    g2.fillStyle = skinG;
    g2.beginPath(); g2.ellipse(hx, hy, hr, hr * 1.04, 0, 0, TAU); g2.fill();

    // 헤어 캡
    g2.fillStyle = look.hair;
    // 앞머리 캡 (얼굴은 아래 60%가 보이게)
    g2.beginPath();
    g2.ellipse(hx, hy - 0.035, hr * 1.02, hr * 0.99, 0, Math.PI * 1.02, Math.PI * 1.98);
    g2.lineTo(hx + hr * 1.0, hy + hr * 0.12);
    g2.quadraticCurveTo(hx + hr * 0.55, hy - hr * 0.18, hx + hr * 0.14, hy - hr * 0.02);
    g2.quadraticCurveTo(hx - hr * 0.35, hy - hr * 0.22, hx - hr * 1.0, hy + hr * 0.1);
    g2.closePath(); g2.fill();
    // 옆머리
    g2.beginPath(); g2.ellipse(hx - hr * 0.95, hy + hr * 0.18, hr * 0.17, hr * 0.58, 0.06, 0, TAU); g2.fill();
    g2.beginPath(); g2.ellipse(hx + hr * 0.95, hy + hr * 0.18, hr * 0.17, hr * 0.58, -0.06, 0, TAU); g2.fill();
    // 머리카락 하이라이트
    g2.strokeStyle = 'rgba(255,205,160,.22)'; g2.lineWidth = 0.012;
    g2.beginPath(); g2.arc(hx - hr * 0.15, hy - hr * 0.18, hr * 0.72, Math.PI * 1.12, Math.PI * 1.62); g2.stroke();

    // 얼굴
    g2.fillStyle = '#241713';
    g2.beginPath(); g2.ellipse(hx - 0.092, hy + 0.075, 0.026, 0.033, 0, 0, TAU); g2.fill();
    g2.beginPath(); g2.ellipse(hx + 0.092, hy + 0.075, 0.026, 0.033, 0, 0, TAU); g2.fill();
    g2.fillStyle = 'rgba(255,255,255,.85)';
    g2.beginPath(); g2.arc(hx - 0.085, hy + 0.063, 0.009, 0, TAU); g2.fill();
    g2.beginPath(); g2.arc(hx + 0.099, hy + 0.063, 0.009, 0, TAU); g2.fill();
    // 볼터치
    g2.fillStyle = 'rgba(232,130,110,.26)';
    g2.beginPath(); g2.arc(hx - 0.135, hy + 0.135, 0.032, 0, TAU); g2.fill();
    g2.beginPath(); g2.arc(hx + 0.135, hy + 0.135, 0.032, 0, TAU); g2.fill();
    // 입
    g2.strokeStyle = 'rgba(160,80,70,.65)'; g2.lineWidth = 0.012;
    g2.beginPath(); g2.arc(hx, hy + 0.155, 0.026, 0.35, Math.PI - 0.35); g2.stroke();

    // 소품
    if (outfit !== 'rest') {
      if (a.id === 'seika' || a.id === 'cloie') {
        // 태블릿
        g2.fillStyle = '#20262e';
        rr(g2, -0.13, -0.86, 0.2, 0.26, 0.02);
        g2.fillStyle = 'rgba(140,205,255,.85)';
        rr(g2, -0.115, -0.845, 0.17, 0.23, 0.012);
        g2.save();
        g2.globalCompositeOperation = 'lighter';
        airGlowLocal(g2, 0.0, -0.75, 0.32, '#7fc4ff', 0.28);
        g2.restore();
      } else if (a.id === 'kyle') {
        g2.fillStyle = '#c9a263';
        rr(g2, 0.12, -0.78, 0.16, 0.2, 0.012);
        g2.fillStyle = '#f0e6d2';
        rr(g2, 0.13, -0.77, 0.14, 0.18, 0.008);
      } else if (a.id === 'aika') {
        g2.strokeStyle = '#e8c98a'; g2.lineWidth = 0.018;
        g2.beginPath(); g2.moveTo(0.16, -0.74); g2.lineTo(0.22, -0.9); g2.stroke();
      } else if (a.id === 'peika' || a.id === 'reika') {
        g2.fillStyle = '#efe6d6';
        rr(g2, 0.1, -0.8, 0.1, 0.1, 0.02);
      }
    }

    // 림 라이트
    g2.save();
    g2.globalCompositeOperation = 'lighter';
    g2.strokeStyle = 'rgba(255,170,110,.5)';
    g2.lineWidth = 0.018;
    g2.beginPath(); g2.arc(hx, hy, hr * 0.99, Math.PI * 0.62, Math.PI * 1.42); g2.stroke();
    g2.beginPath(); g2.moveTo(-0.19, -0.98); g2.lineTo(-0.17, -0.64); g2.stroke();
    g2.restore();

    g2.restore();

    // 상태 표시(발치 링)
    if (a.id === 'seika') {
      var stc = (STATUS[st] || STATUS.idle).color;
      g2.save();
      g2.translate(pt.x, pt.y);
      g2.scale(1, 0.42);
      g2.strokeStyle = rgba(stc, 0.55);
      g2.lineWidth = 1.2;
      g2.beginPath(); g2.arc(0, 0, U(0.34), 0, TAU); g2.stroke();
      g2.restore();
    }
  }

  function airGlowLocal(g2, x, y, r, color, a) {
    var gr = g2.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgba(color, a));
    gr.addColorStop(1, rgba(color, 0));
    g2.fillStyle = gr;
    g2.beginPath(); g2.arc(x, y, r, 0, TAU); g2.fill();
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

  /* =========================================================
     인물 상태 · 이동
     ========================================================= */
  function anchorFor(room, idx) {
    var list = ANCHORS[room] || ANCHORS.main;
    return list[idx % list.length];
  }
  function roomOf(p) {
    if (p.y < 5.9) return p.x < 5.3 ? 'work' : (p.x > 8.4 ? 'meet' : 'work');
    return 'main';
  }
  function pathTo(fromRoom, room, target) {
    var pts = [];
    if (fromRoom === room) { pts.push(target); return pts; }
    var ex = { work: [4.75, 5.35], meet: [9.65, 5.4], main: [7.2, 6.1] };
    var a = ex[fromRoom] || ex.main;
    var b = ex[room] || ex.main;
    pts.push([a[0], a[1]]);
    if (fromRoom !== 'main') pts.push([a[0], CORRIDOR_Y]);
    else pts.push([a[0], CORRIDOR_Y]);
    if (room !== 'main') {
      pts.push([b[0], CORRIDOR_Y]);
      pts.push([b[0], b[1]]);
    } else {
      pts.push([b[0], CORRIDOR_Y + 0.35]);
    }
    pts.push(target);
    return pts;
  }

  function placePerson(p, immediate) {
    var room = p.room || 'main';
    var target = anchorFor(room, p.slot);
    if (immediate) {
      p.x = target[0]; p.y = target[1];
      p.path = [];
      p.tx = p.x; p.ty = p.y;
      p.atRoom = room;
      return;
    }
    var from = p.atRoom || roomOf(p);
    var path = pathTo(from, room, target);
    p.path = path;
    p.roomTarget = room;
    var nxt = path[0];
    p.tx = nxt[0]; p.ty = nxt[1];
    p.moving = true;
  }

  function updatePeople(dt, t) {
    Object.keys(people).forEach(function (id) {
      var p = people[id];
      // 이동
      if (p.path.length) {
        var dx = p.tx - p.x, dy = p.ty - p.y;
        var dist = Math.hypot(dx, dy);
        if (dist < 0.06) {
          p.path.shift();
          if (p.path.length) {
            p.tx = p.path[0][0]; p.ty = p.path[0][1];
          } else {
            p.moving = false;
            p.phase = 0;
            p.face = p.face || 1;
            if (p.wanderPath) { p.speed = 1.0; p.wanderPath = false; }
            p.atRoom = p.room;
          }
        } else {
          var sp = p.speed * (p.path.length > 1 ? 1 : 0.9);
          p.x += (dx / dist) * Math.min(dist, sp * dt);
          p.y += (dy / dist) * Math.min(dist, sp * dt);
          p.phase += dt;
          p.moving = true;
          if (Math.abs(dx) > 0.002) p.face = dx > 0 ? 1 : -1;
        }
      } else if (motionOn && !p.seated) {
        p.idle = (p.idle || 0) + dt;
        if (p.idle > p.nextWander) {
          p.idle = 0;
          p.nextWander = 5 + Math.random() * 7;
          var home = anchorFor(p.room || 'main', p.slot);
          var ang = Math.random() * TAU, rad = 0.35 + Math.random() * 0.5;
          p.path = [[clamp(home[0] + Math.cos(ang) * rad, home[0] - 0.7, home[0] + 0.7), clamp(home[1] + Math.sin(ang) * rad, home[1] - 0.7, home[1] + 0.7)]];
          p.tx = p.path[0][0]; p.ty = p.path[0][1];
          p.moving = true;
          p.speed = 0.42;
          p.wanderPath = true;
        }
      }

    });
  }

  /* =========================================================
     렌더 루프
     ========================================================= */
  function drawFrame(t) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    g.save();
    g.translate(cam.panX, cam.panY);
    g.scale(cam.zoom, cam.zoom);
    if (staticCv) g.drawImage(staticCv, 0, 0, cw, ch);

    drawFire(g, t);
    drawCandles(g, t);

    // 인물 (앞쪽부터)
    var list = Object.keys(people).map(function (k) { return people[k]; })
      .sort(function (a, b) { return (a.x + a.y) - (b.x + b.y); });
    for (var i = 0; i < list.length; i++) drawAgent(g, list[i], t);

    g.restore();
  }

  function loop(now) {
    if (!running) return;
    var t = now / 1000;
    var dt = Math.min(0.06, lastT ? t - lastT : 0.016);
    lastT = t;
    updatePeople(dt, t);
    drawFrame(t);
    layoutOverlay();
    raf = requestAnimationFrame(loop);
  }

  /* =========================================================
     HTML 오버레이
     ========================================================= */
  function buildTags() {
    if (!overlay) return;
    overlay.innerHTML = '';
    tags = {};
    Object.keys(people).forEach(function (id) {
      var p = people[id];
      var wrap = document.createElement('div');
      wrap.className = 'mnode' + (p.hero ? ' hero' : '');
      wrap.dataset.id = id;
      var tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'mtag';
      tag.setAttribute('aria-label', p.name + ' 상세 보기');
      if (p.hero) {
        tag.innerHTML =
          '<span class="mring"><img src="' + (p.avatar || '') + '" alt="" />' +
          '<i class="ring"></i></span>' +
          '<span class="mcard"><b>' + p.name + '</b><em>' + (p.role || '') + '</em>' +
          '<span class="mst"><i></i>' + ((STATUS[p.status] || STATUS.idle).label) + '</span></span>';
      } else {
        tag.innerHTML = '<i class="mdot"></i><b>' + p.name + '</b><span class="mst">' + ((STATUS[p.status] || STATUS.idle).label) + '</span>';
      }
      tag.addEventListener('click', function (e) {
        e.stopPropagation();
        if (opts.onSelect) opts.onSelect(id);
      });
      var bub = document.createElement('div');
      bub.className = 'mbub';
      bub.dataset.id = id;
      wrap.appendChild(tag);
      overlay.appendChild(wrap);
      overlay.appendChild(bub);
      tags[id] = { wrap: wrap, tag: tag, bub: bub, w: p.hero ? 178 : 122, h: p.hero ? 60 : 26 };
    });
  }

  function updateTagContent() {
    var now = Date.now();
    var ids = Object.keys(people);
    var ranked = ids.slice().sort(function (a, b) { return (people[b].updatedAt || 0) - (people[a].updatedAt || 0); });
    var showBubbles = {};
    ids.forEach(function (id) { if (people[id].hero) showBubbles[id] = 1; });
    ranked.forEach(function (id) {
      if (!(people[id].updatedAt && now - people[id].updatedAt < 20 * 60000)) return;
      showBubbles[id] = 1;
    });
    var cnt = Object.keys(showBubbles).length;
    ranked.forEach(function (id) { if (cnt < 4 && !showBubbles[id]) { showBubbles[id] = 1; cnt++; } });
    if (hoverId && people[hoverId]) showBubbles[hoverId] = 1;
    ids.forEach(function (id) {
      if (people[id].hero && hoverId !== id) showBubbles[id] = 0;
    });
    Object.keys(tags).forEach(function (id) {
      var p = people[id], o = tags[id];
      if (!p || !o) return;
      var st = STATUS[p.status] || STATUS.idle;
      var stEl = o.tag.querySelector('.mst');
      if (stEl) {
        stEl.innerHTML = (p.hero ? '<i></i>' : '') + st.label;
        stEl.style.color = st.color;
      }
      var dot = o.tag.querySelector('.mdot');
      if (dot) dot.style.background = st.color;
      var ring = o.tag.querySelector('.ring');
      if (ring) {
        ring.style.borderColor = st.color;
        ring.style.boxShadow = '0 0 0 2px ' + rgba(st.color, 0.22) + ', 0 0 18px ' + rgba(st.color, 0.5);
      }
      var card = o.tag.querySelector('.mcard');
      if (card) {
        card.classList.toggle('resting', p.id === 'seika' && seikaLook(p.status) === 'rest');
        card.classList.toggle('working', p.id === 'seika' && seikaLook(p.status) === 'work');
      }
      if (p.id === 'seika') {
        var avImg = o.tag.querySelector('.mring img');
        var wantAv = seikaLook(p.status) === 'work' ? 'assets/avatars/seika-working.jpg' : 'assets/avatars/seika-resting.jpg';
        if (avImg && avImg.getAttribute('src') !== wantAv) avImg.setAttribute('src', wantAv);
      } else if (p.id === 'aika') {
        var avImgA = o.tag.querySelector('.mring img');
        var isWorkA = (p.status === 'working' || p.status === 'meeting');
        var wantAvA = isWorkA ? 'assets/avatars/aika-working.jpg' : 'assets/avatars/aika-resting.jpg';
        if (avImgA && avImgA.getAttribute('src') !== wantAvA) avImgA.setAttribute('src', wantAvA);
      }
      o.wrap.classList.toggle('is-offline', p.status === 'offline');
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
    var nodes = [];
    var placed = [];
    Object.keys(tags).forEach(function (id) {
      var p = people[id], o = tags[id];
      if (!p || !o) return;
      var head = P(p.x, p.y, (p.id === 'seika' || p.id === 'aika') ? 2.68 : 1.72);
      var sx = head.x * cam.zoom + cam.panX;
      var sy = head.y * cam.zoom + cam.panY;
      o.wrap.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
      o.wrap.style.zIndex = (1000 + Math.round((p.x + p.y) * 10)).toString();
      nodes.push({ id: id, o: o, sx: sx, sy: sy });
      // 이름표 영역은 말풍선이 피하도록
      placed.push({
        x: sx - (p.hero ? 88 : 50),
        y: sy - (p.hero ? 62 : 30),
        w: p.hero ? 176 : 100,
        h: p.hero ? 62 : 30,
        tag: true
      });
    });
    nodes.forEach(function (n) {
      var p = people[n.id], o = n.o;
      var bw = o.w, bh = o.hero ? 30 : 26;
      var bx = n.sx - bw / 2, by = n.sy - (o.hero ? 86 : 40) - bh;
      if (by < 6) by = n.sy + 8;
      var vis = o.bub.classList.contains('on');
      if (vis) {
        for (var pass = 0; pass < 2; pass++) {
          for (var k = 0; k < placed.length; k++) {
            var r = placed[k];
            if (bx < r.x + r.w && bx + bw > r.x && by < r.y + r.h && by + bh > r.y) {
              if (r.tag) {
                if (n.sx > r.x + r.w * 0.5) bx = r.x + r.w + 6;
                else bx = r.x - bw - 6;
                by = Math.max(4, n.sy - (o.hero ? 60 : 34) - bh);
              } else {
                by = r.y - bh - 6;
                if (by < 4) by = r.y + r.h + 6;
              }
            }
          }
        }
      }
      o.bub.style.transform = 'translate(' + bx.toFixed(1) + 'px,' + by.toFixed(1) + 'px)';
      o.bub.style.width = bw + 'px';
      if (vis) placed.push({ x: bx, y: by, w: bw, h: bh });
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
      var p = P(r.cx, r.cy, 0.1);
      b.style.transform = 'translate(' + p.x + 'px,' + (p.y - 8) + 'px)';
    });
    updatePins();
  }
  function updatePins() {
    if (!pinsEl) return;
    Array.prototype.forEach.call(pinsEl.children, function (b, i) {
      var id = Object.keys(ROOMS)[i];
      var r = ROOMS[id];
      var p = P(r.cx, r.cy, 0.1);
      var x = p.x * cam.zoom + cam.panX;
      var y = p.y * cam.zoom + cam.panY;
      // 바닥 중앙에서 아래쪽으로 살짝
      b.style.transform = 'translate(' + x.toFixed(1) + 'px,' + (y + 46 * cam.zoom).toFixed(1) + 'px) translate(-50%,-50%)';
    });
  }

  /* =========================================================
     카메라
     ========================================================= */
  function applyCam() {
    if (camTween) return;
    updatePins();
  }
  function setZoom(z, cx, cy) {
    z = clamp(z, 0.65, 3.4);
    cx = cx == null ? cw / 2 : cx; cy = cy == null ? ch / 2 : cy;
    var k = z / cam.zoom;
    cam.panX = cx - (cx - cam.panX) * k;
    cam.panY = cy - (cy - cam.panY) * k;
    cam.zoom = z;
    updatePins();
  }
  function resetCam(animate) {
    if (!animate) { cam.zoom = 1; cam.panX = 0; cam.panY = 0; updatePins(); return; }
    tweenCam(1, 0, 0, 420);
  }
  function tweenCam(z, px, py, dur) {
    camTween = { t0: performance.now(), dur: dur || 420, z0: cam.zoom, x0: cam.panX, y0: cam.panY, z1: z, x1: px, y1: py };
    var step = function () {
      if (!camTween) return;
      var k = clamp((performance.now() - camTween.t0) / camTween.dur, 0, 1);
      var e = 1 - Math.pow(1 - k, 3);
      cam.zoom = lerp(camTween.z0, camTween.z1, e);
      cam.panX = lerp(camTween.x0, camTween.x1, e);
      cam.panY = lerp(camTween.y0, camTween.y1, e);
      updatePins();
      if (k < 1) requestAnimationFrame(step); else camTween = null;
    };
    requestAnimationFrame(step);
  }
  function roomBox(id) {
    var r = ROOMS[id];
    var x0 = r.cx - r.w / 2, x1 = r.cx + r.w / 2;
    var y0 = r.cy - r.h / 2, y1 = r.cy + r.h / 2;
    var pts = [P(x0, y0, 0), P(x1, y0, 0), P(x1, y1, 0), P(x0, y1, 0), P(x0, y0, 2.6), P(x1, y0, 2.6)];
    var mnx =  1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
    pts.forEach(function (q) {
      mnx = Math.min(mnx, q.x); mxx = Math.max(mxx, q.x);
      mny = Math.min(mny, q.y); mxy = Math.max(mxy, q.y);
    });
    return { mnx: mnx, mxx: mxx, mny: mny, mxy: mxy };
  }
  function focusRoom(id) {
    var b = roomBox(id);
    var z = clamp(Math.min(cw / (b.mxx - b.mnx + 150), ch / (b.mxy - b.mny + 150)), 1.05, 2.9);
    var cx = (b.mnx + b.mxx) / 2, cy = (b.mny + b.mxy) / 2;
    tweenCam(z, cw / 2 - cx * z, ch / 2 - cy * z, 520);
  }

  /* =========================================================
     이벤트
     ========================================================= */
  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;
    var drag = null;
    canvas.addEventListener('pointerdown', function (e) {
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, px: cam.panX, py: cam.panY, moved: false };
      canvas.classList.add('grabbing');
    });
    canvas.addEventListener('pointermove', function (e) {
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        cam.panX = drag.px + dx;
        cam.panY = drag.py + dy;
        updatePins();
      } else {
        var id = hitTest(e.clientX, e.clientY);
        if (id !== hoverId) {
          hoverId = id;
          canvas.style.cursor = id ? 'pointer' : 'grab';
          updateTagContent();
        }
      }
    });
    function endDrag(e) {
      canvas.classList.remove('grabbing');
      if (drag && !drag.moved) {
        var id = hitTest(e.clientX, e.clientY);
        if (id && opts.onSelect) opts.onSelect(id);
      }
      drag = null;
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', function () { drag = null; canvas.classList.remove('grabbing'); });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = canvas.getBoundingClientRect();
      var k = Math.exp(-e.deltaY * 0.0014);
      setZoom(cam.zoom * k, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    canvas.addEventListener('dblclick', function () { resetCam(true); });

    // 핀치
    var pinch = null;
    canvas.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        pinch = { d: dist2(e.touches), z: cam.zoom };
      }
    }, { passive: true });
    canvas.addEventListener('touchmove', function (e) {
      if (pinch && e.touches.length === 2) {
        var d = dist2(e.touches);
        setZoom(pinch.z * (d / pinch.d), cw / 2, ch / 2);
      }
    }, { passive: true });
    canvas.addEventListener('touchend', function (e) { if (pinch && e.touches.length < 2) pinch = null; });

    window.addEventListener('resize', resize);
  }
  function dist2(ts) {
    var dx = ts[0].clientX - ts[1].clientX, dy = ts[0].clientY - ts[1].clientY;
    return Math.hypot(dx, dy) || 1;
  }
  function hitTest(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    var x = clientX - r.left, y = clientY - r.top;
    var best = '', bd = 46;
    Object.keys(people).forEach(function (id) {
      var p = people[id];
      var pt = P(p.x, p.y, 0.9);
      var sx = pt.x * cam.zoom + cam.panX;
      var sy = pt.y * cam.zoom + cam.panY;
      var d = Math.hypot(sx - x, sy - y);
      if (d < bd) { bd = d; best = id; }
    });
    return best;
  }

  /* =========================================================
     리사이즈 · API
     ========================================================= */
  var lastW = 0, lastH = 0;
  function resize(force) {
    if (!canvas) return;
    var r = canvas.parentElement.getBoundingClientRect();
    var w = Math.max(320, Math.round(r.width));
    var h = Math.max(300, Math.round(r.height));
    if (!force && Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 2) return;
    lastW = w; lastH = h;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = w; ch = h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    g = canvas.getContext('2d');
    var first = !staticCv;
    fitView();
    buildStatic();
    if (first) { cam.zoom = 1; cam.panX = 0; cam.panY = 0; }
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
      // 재초기화(잠금 → 해제) 대비 상태 리셋
      staticCv = null; people = {}; tags = {}; tagSig = '';
      lastW = 0; lastH = 0; camTween = null; motionOn = true;
      cam.zoom = 1; cam.panX = 0; cam.panY = 0;
      bindEvents();
      if (window.ResizeObserver) {
        ro = new ResizeObserver(function () { resize(); });
        ro.observe(canvas.parentElement);
      }
      resize();
      running = true;
      lastT = 0;
      raf = requestAnimationFrame(loop);
      return M;
    },
    setAgents: function (list, seikaState) {
      var seen = {};
      list.forEach(function (a, i) {
        seen[a.id] = 1;
        var p = people[a.id];
        if (!p) {
          p = people[a.id] = {
            id: a.id, slot: i, x: 0, y: 0, tx: 0, ty: 0, path: [], face: 1,
            phase: Math.random() * 3, seed: Math.random() * TAU, idle: 0,
            nextWander: 4 + Math.random() * 8, speed: 1.0, moving: false
          };
          p.x = anchorFor(a.room || 'main', i)[0];
          p.y = anchorFor(a.room || 'main', i)[1];
          p.atRoom = a.room || 'main';
        }
        var roomChanged = p.room !== a.room;
        p.name = a.name; p.role = a.role; p.hero = !!a.hero; p.avatar = a.avatar;
        p.status = a.status; p.task = a.task; p.updatedAt = a.updatedAt;
        p.bubble = a.hero ? (a.task || '') : (a.task || '');
        p.room = a.room || 'main';
        if (roomChanged) placePerson(p, false);
      });
      Object.keys(people).forEach(function (id) { if (!seen[id]) delete people[id]; });
      var sig = Object.keys(people).join(',');
      if (sig !== tagSig) { tagSig = sig; buildTags(); }
      updateTagContent();
      layoutOverlay();
    },
    setMotion: function (on) {
      motionOn = !!on;
      if (!motionOn) Object.keys(people).forEach(function (k) { people[k].path = []; people[k].moving = false; });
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
      people = {}; tags = {}; staticCv = null; tagSig = '';
      lastW = 0; lastH = 0;
    }
  };

  global.PenthouseMap = M;
})(window);
