/* =========================================================
   Study Notes — 앱 로직
   - 잠금 해제 후 화면을 JS로 생성 (잠금 상태에서는 아무것도 렌더되지 않음)
   - 합동 비서실(pickle-office) Realtime Database: /agents.json, /messages.json
   - 전용 칸: localStorage 전용 (공용 DB 쓰기 없음)
   ========================================================= */
'use strict';
(function () {
  /* ---------------- 설정 ---------------- */
  var FB = 'https://pickle-office-c7e87-default-rtdb.firebaseio.com';
  var PIN = '0722';
  var LS = { prefs: 'study.prefs.v1', notes: 'study.notes.v1' };
  var MSG_URL = FB + '/messages.json?orderBy=%22%24key%22&limitToLast=150';
  var POLL_MSG = 5000;
  var POLL_AGENT = 10000;

  var ROOMS = { main: '메인 라운지', meet: '회의실', work: '작업실' };
  var ROOM_SHORT = { main: '라운지', meet: '회의', work: '작업' };
  var STATUS = {
    working: { label: '작업 중' },
    meeting: { label: '회의 중' },
    idle: { label: '대기' },
    resting: { label: '휴식' },
    offline: { label: '오프라인' }
  };

  // 6인 — 세이카가 첫 자리(히어로). gif를 넣은 비서는 배경 모션도 함께 바뀝니다.
  var AGENTS = [
    { id: 'seika', name: '세이카', role: '비서실 프로토타입', hero: true,
      motion: { working: 'assets/seika-working.gif', resting: 'assets/seika-resting.gif' } },
    { id: 'kyle', name: '제리', role: '총괄 PM' },
    { id: 'cloie', name: '클로이', role: '리서치·CS' },
    { id: 'aika', name: '아이카', role: '콘텐츠·광고' },
    { id: 'peika', name: '페이카', role: '정산·세무' },
    { id: 'reika', name: '레이카', role: '비서실' }
  ];

  var TRACKS = ['assets/audio/01-airport-lounge.mp3', 'assets/audio/05-cool-vibes.mp3'];

  /* ---------------- 상태 ---------------- */
  var S = {
    agents: {}, msgs: [], pending: [], seenIds: {},
    mode: 'auto', hud: true, tab: 'office', who: 'owner', focus: 'seika',
    conn: 'idle', bg: '', built: false, unlocked: false,
    music: false, musicIdx: 0, timerMsg: null, timerAgent: null, lastKey: ''
  };

  /* ---------------- 유틸 ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  // 말풍선 안의 **강조**만 굵게 (나머지는 그대로 텍스트)
  function rich(t) {
    return esc(t).replace(/\*\*([^*\n]{1,120})\*\*/g, '<b>$1</b>');
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function hhmm(ts) { var d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayLabel(ts) {
    var d = new Date(ts), n = new Date();
    var s = function (x) { return x.getFullYear() + '-' + x.getMonth() + '-' + x.getDate(); };
    if (s(d) === s(n)) return '오늘';
    var y = new Date(n.getTime() - 86400000);
    if (s(d) === s(y)) return '어제';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function ago(ts) {
    if (!ts) return '';
    var m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    var h = Math.floor(m / 60);
    if (h < 24) return h + '시간 전';
    return Math.floor(h / 24) + '일 전';
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }
  function store(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { toast('이 브라우저에는 저장할 수 없어요'); return false; }
  }
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }

  /* =========================================================
     잠금 화면
     ========================================================= */
  var pin = '';
  var lockEl = $('#lock');
  var dotsEl = $('#pinDots');
  var hintEl = $('#pinHint');

  function renderDots() {
    $$('i', dotsEl).forEach(function (d, i) { d.classList.toggle('fill', i < pin.length); });
  }
  function pinError() {
    dotsEl.classList.add('shake', 'bad');
    hintEl.textContent = 'PIN이 맞지 않습니다';
    hintEl.classList.add('bad');
    setTimeout(function () {
      pin = ''; renderDots();
      dotsEl.classList.remove('shake', 'bad');
      hintEl.textContent = 'PIN 4자리를 입력하세요';
      hintEl.classList.remove('bad');
    }, 620);
  }
  function pushDigit(d) {
    if (pin.length >= 4) return;
    pin += d; renderDots();
    if (pin.length === 4) {
      if (pin === PIN) { unlock(); }
      else { setTimeout(pinError, 90); }
    }
  }
  function keyPress(k) {
    if (k === 'del') { pin = pin.slice(0, -1); renderDots(); return; }
    if (k === 'clear') { pin = ''; renderDots(); return; }
    pushDigit(k);
  }
  $('#keypad').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-k]');
    if (b) keyPress(b.dataset.k);
  });
  document.addEventListener('keydown', function (e) {
    if (S.unlocked) return;
    if (/^[0-9]$/.test(e.key)) pushDigit(e.key);
    else if (e.key === 'Backspace') keyPress('del');
    else if (e.key === 'Escape') { pin = ''; renderDots(); }
  });

  function unlock() {
    S.unlocked = true;
    pin = ''; renderDots();
    hintEl.textContent = 'PIN 4자리를 입력하세요'; hintEl.classList.remove('bad');
    lockEl.classList.add('out');
    if (!S.built) buildApp();
    else { setTab(S.tab); renderAgents(); }
    $('#app').hidden = false;
    setTimeout(function () { lockEl.hidden = true; }, 520);
    startPolling();
    applyPrefsToUI();
  }

  function lockNow() {
    S.unlocked = false;
    stopPolling();
    stopMusic();
    hideMentions();
    $('#app').hidden = true;
    if ($('#modal')) $('#modal').remove();
    lockEl.hidden = false;
    lockEl.classList.remove('out');
    pin = ''; renderDots();
    // 잠금 상태에서는 내용을 화면에서 지웁니다
    var chat = $('#chat'); if (chat) chat.innerHTML = '';
    var list = $('#noteList'); if (list) list.innerHTML = '';
  }

  /* =========================================================
     앱 셸 생성
     ========================================================= */
  var ICON_LOCK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="4.5" y="10.5" width="15" height="9.5" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';
  var ICON_SH = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="4.5" y="10.5" width="15" height="9.5" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';

  function buildApp() {
    S.built = true;
    var prefs = load(LS.prefs, {});
    S.mode = prefs.mode === 'working' || prefs.mode === 'resting' ? prefs.mode : 'auto';
    S.who = prefs.who === 'seika' ? 'seika' : 'owner';

    var app = $('#app');
    app.innerHTML = [
      '<div class="stage" id="stage">',
      '  <div class="bg-fill" id="bgFill"></div>',
      '  <img class="bg-layer" id="bgA" alt="" />',
      '  <img class="bg-layer" id="bgB" alt="" />',
      '  <div class="bg-veil"></div>',
      '</div>',

      '<header class="topbar">',
      '  <div class="brand"><span class="conn-dot" id="connDot"></span><span class="brand-name">비밀 비서실</span></div>',
      '  <nav class="tabs">',
      '    <button class="tab on" data-tab="office" type="button">비서실</button>',
      '    <button class="tab" data-tab="notes" type="button">전용 칸</button>',
      '  </nav>',
      '  <div class="top-actions">',
      '    <button class="icon" id="btnInfo" type="button" aria-label="안내">ⓘ</button>',
      '    <button class="icon lockbtn" id="btnLock" type="button" aria-label="즉시 잠금" title="즉시 잠금">' + ICON_LOCK + '</button>',
      '  </div>',
      '</header>',

      '<div class="controls" id="controls">',
      '  <div class="seg" id="modeSeg">',
      '    <button type="button" data-mode="auto">자동(실시간)</button>',
      '    <button type="button" data-mode="working">일할 때</button>',
      '    <button type="button" data-mode="resting">쉴 때</button>',
      '  </div>',
      '  <button class="chipbtn" id="btnHideHud" type="button">HUD 숨김</button>',
      '  <button class="chipbtn" id="btnMusic" type="button">음악 켜기</button>',
      '</div>',

      '<aside class="rail" id="rail" aria-label="비서 상태"></aside>',

      '<section class="dock" id="dock">',
      '  <div class="dock-top">',
      '    <span class="live"><i></i>합동 비서실</span>',
      '    <select class="roomsel" id="roomSel" aria-label="보낼 방">',
      '      <option value="main">메인 라운지</option>',
      '      <option value="meet">회의실</option>',
      '      <option value="work">작업실</option>',
      '    </select>',
      '    <span class="dock-sub" id="dockSub">연결 중…</span>',
      '  </div>',
      '  <div class="chat" id="chat"><div class="empty">합동 비서실을 불러오는 중…</div></div>',
      '  <div class="mentions" id="mentions" hidden></div>',
      '  <form class="composer" id="composer" autocomplete="off">',
      '    <button type="button" class="round" id="btnMention" aria-label="호출 대상 넣기">@</button>',
      '    <textarea id="msgInput" rows="1" placeholder="대표님 지시를 입력하세요" enterkeyhint="send"></textarea>',
      '    <button type="submit" class="send" id="btnSend" aria-label="보내기">↑</button>',
      '  </form>',
      '</section>',

      '<section class="notes" id="notes" hidden>',
      '  <div class="notes-inner">',
      '    <div class="notes-head">',
      '      <h2 class="notes-title">전용 칸<small>대표님 · 세이카 — 이 기기에만</small></h2>',
      '      <div class="who-seg" id="whoSeg">',
      '        <button type="button" data-who="owner">대표님 메모</button>',
      '        <button type="button" data-who="seika">세이카에게</button>',
      '      </div>',
      '    </div>',
      '    <form class="note-form" id="noteForm">',
      '      <textarea id="noteInput" placeholder="여기에만 남길 기록을 적어 두세요"></textarea>',
      '      <div class="bar">',
      '        <span class="private-tag">' + ICON_SH + ' 공용 DB에 올라가지 않습니다</span>',
      '        <button class="btn-gold" type="submit">저장</button>',
      '      </div>',
      '    </form>',
      '    <div class="note-list" id="noteList"></div>',
      '    <div class="notes-foot">',
      '      <button class="mini" id="btnBackup" type="button">백업 내려받기</button>',
      '      <button class="mini" id="btnRestore" type="button">백업 불러오기</button>',
      '      <input type="file" id="fileRestore" accept="application/json,.json" hidden />',
      '      <span class="warnline">기기를 바꾸면 사라집니다</span>',
      '    </div>',
      '  </div>',
      '</section>',

      '<button class="hud-return" id="hudReturn" type="button" hidden>화면 복귀</button>'
    ].join('\n');

    bindApp();
    syncMusicBtn();
    renderAgents();
    renderNotes();
    setMode(S.mode, true);
  }

  function bindApp() {
    $('#btnLock').addEventListener('click', lockNow);
    window.addEventListener('resize', featherBg);
    window.addEventListener('orientationchange', function () { setTimeout(featherBg, 250); });
    $('#btnInfo').addEventListener('click', openInfo);

    $$('.tab').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); });
    });

    $$('#modeSeg button').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.dataset.mode); });
    });

    $('#btnHideHud').addEventListener('click', function () { setHud(false); });
    $('#hudReturn').addEventListener('click', function (e) { e.stopPropagation(); setHud(true); });
    $('#stage').addEventListener('click', function () { if (!S.hud) setHud(true); });

    $('#btnMusic').addEventListener('click', toggleMusic);

    $('#roomSel').addEventListener('change', function () { S.room = this.value; });

    var form = $('#composer');
    var input = $('#msgInput');
    form.addEventListener('submit', function (e) { e.preventDefault(); send(); });
    input.addEventListener('input', function () {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 110) + 'px';
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.innerWidth >= 760) {
        e.preventDefault(); send();
      }
    });
    $('#btnMention').addEventListener('click', toggleMentions);

    $('#whoSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-who]'); if (!b) return;
      S.who = b.dataset.who; renderNotes(); savePrefs();
    });
    $('#noteForm').addEventListener('submit', function (e) { e.preventDefault(); addNote(); });
    $('#btnBackup').addEventListener('click', backupNotes);
    $('#btnRestore').addEventListener('click', function () { $('#fileRestore').click(); });
    $('#fileRestore').addEventListener('change', restoreNotes);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && S.unlocked && S.tab === 'notes') setTab('office');
    });
  }

  function savePrefs() {
    store(LS.prefs, { mode: S.mode, who: S.who });
  }
  function applyPrefsToUI() {
    $('#roomSel').value = S.room || 'main';
  }

  /* ---------------- 탭 / 감상 모드 ---------------- */
  function setTab(tab) {
    S.tab = tab;
    $$('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    var office = tab === 'office';
    $('#dock').hidden = !office;
    $('#rail').hidden = !office;
    $('#controls').hidden = !office;
    $('#notes').hidden = office;
    if (office) renderChat();
    else renderNotes();
  }
  function setHud(on) {
    S.hud = on;
    $('#app').classList.toggle('hud-off', !on);
    $('#hudReturn').hidden = on;
  }

  /* ---------------- 상태 모드 ---------------- */
  function setMode(mode, silent) {
    S.mode = mode;
    $$('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === mode); });
    if (!silent) savePrefs();
    updateBg();
  }

  /* =========================================================
     배경 모션 (세이카 상태 연동)
     ========================================================= */
  var layerA = null, layerB = null, curLayer = 'a';

  function heroMotion() {
    var m = agentMeta(S.focus);
    return (m && m.motion) || {};
  }
  function resolvedBg() {
    var m = heroMotion();
    var st = (S.agents[S.focus] && S.agents[S.focus].status) || 'offline';
    if (S.mode === 'working') return m.working || m.resting;
    if (S.mode === 'resting') return m.resting || m.working;
    return (st === 'working' || st === 'meeting') ? m.working : m.resting;
  }
  function updateBg() {
    var src = resolvedBg();
    if (!src || src === S.bg) return;
    var fill = $('#bgFill');
    var incoming = (curLayer === 'a') ? $('#bgB') : $('#bgA');
    var outgoing = (curLayer === 'a') ? $('#bgA') : $('#bgB');
    var done = false;
    function swap() {
      if (done) return; done = true;
      incoming.classList.add('on');
      outgoing.classList.remove('on');
      curLayer = (curLayer === 'a') ? 'b' : 'a';
      S.bg = src;
      if (fill) fill.style.backgroundImage = 'url("' + src + '")';
    }
    incoming.onload = swap;
    incoming.onerror = swap;
    incoming.src = src;
    if (incoming.complete && incoming.naturalWidth) swap();
    else setTimeout(swap, 1200); // GIF 로딩이 늦어도 화면이 비지 않게
    if (fill && !fill.style.backgroundImage) fill.style.backgroundImage = 'url("' + src + '")';
    featherBg();
  }

  // 넓은 화면에서 인물 좌우 가장자리를 부드럽게 풀어 배경과 이어지게
  function featherBg() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var iw = vh * (2 / 3);            // 두 GIF 모두 2:3
    if (iw > vw) iw = vw;
    var side = (vw - iw) / 2;
    var f = Math.min(210, side * 0.5);
    var mask = side < 24 ? '' : ('linear-gradient(90deg, transparent 0px, #000 ' + (side + f) + 'px, #000 ' + (vw - side - f) + 'px, transparent ' + vw + 'px)');
    ['bgA', 'bgB'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      el.style.webkitMaskImage = mask;
      el.style.maskImage = mask;
    });
  }

  /* =========================================================
     비서 상태
     ========================================================= */
  function agentMeta(id) {
    for (var i = 0; i < AGENTS.length; i++) if (AGENTS[i].id === id) return AGENTS[i];
    return { id: id, name: id };
  }
  function agentName(id, live) {
    var meta = agentMeta(id);
    if (live && live.name) return String(live.name);
    return meta.name || id;
  }
  function agentStatus(id) {
    var a = S.agents[id];
    if (!a || !a.status) return 'offline';
    return STATUS[a.status] ? a.status : 'offline';
  }

  var railSig = '';
  function renderAgents() {
    var rail = $('#rail'); if (!rail) return;
    var sig = JSON.stringify(AGENTS.map(function (m) {
      var a = S.agents[m.id] || {};
      return [m.id, a.name || '', a.status || '', a.task || '', a.updatedAt || 0, S.focus];
    }));
    if (sig === railSig && rail.childElementCount) { updateDockSub(); return; }
    railSig = sig;
    var html = [];
    AGENTS.forEach(function (meta) {
      var live = S.agents[meta.id] || {};
      var st = agentStatus(meta.id);
      var label = STATUS[st].label;
      var task = live.task || (meta.hero ? '지금은 조용히 쉬고 있어요' : '상태를 기다리는 중');
      var fresh = live.updatedAt && (Date.now() - live.updatedAt < 30 * 60000);
      html.push(
        '<article class="agent' + (meta.hero ? ' hero' : '') + '" data-live="' + (S.agents[meta.id] ? '1' : '0') + '"' +
        ' data-status="' + st + '" data-motion="' + (meta.motion ? '1' : '0') + '"' +
        (S.focus === meta.id ? ' data-focus="1"' : '') + '>' +
        '<div class="row"><span class="nm">' + esc(agentName(meta.id, live)) + '</span>' +
        '<span class="st"><i></i>' + label + '</span></div>' +
        '<div class="task">' + esc(task) + '</div>' +
        '</article>'
      );
    });
    rail.innerHTML = html.join('');
    $$('.agent', rail).forEach(function (el, i) {
      el.addEventListener('click', function () {
        var meta = AGENTS[i];
        if (!meta.motion) { toast(agentName(meta.id, S.agents[meta.id]) + ' 모션은 아직 없어요'); return; }
        if (S.focus === meta.id) return;
        S.focus = meta.id;
        S.bg = '';
        updateBg();
        toast(agentName(meta.id, S.agents[meta.id]) + ' 배경으로 전환');
      });
    });
    updateDockSub();
  }

  function updateDockSub() {
    var sub = $('#dockSub'); if (!sub) return;
    var a = S.agents[S.focus];
    if (a && a.updatedAt) sub.textContent = agentName(S.focus, a) + ' ' + ago(a.updatedAt);
    else sub.textContent = S.conn === 'live' ? '연결됨' : (S.conn === 'error' ? '연결 실패' : '연결 중…');
  }

  /* =========================================================
     Firebase 읽기
     ========================================================= */
  function setConn(state) {
    S.conn = state;
    var d = $('#connDot'); if (!d) return;
    d.classList.toggle('live', state === 'live');
    d.classList.toggle('err', state === 'error');
    var sub = $('#dockSub');
    if (sub && state === 'error') sub.textContent = '연결 실패';
  }

  function loadAgents() {
    fetch(FB + '/agents.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      var next = {};
      Object.keys(data || {}).forEach(function (k) {
        var v = data[k]; if (!v || typeof v !== 'object') return;
        next[k] = {
          name: v.name ? String(v.name) : '',
          role: v.role ? String(v.role) : '',
          room: v.room ? String(v.room) : '',
          status: v.status ? String(v.status) : '',
          task: v.task ? String(v.task).slice(0, 160) : '',
          updatedAt: Number(v.updatedAt) || 0
        };
      });
      S.agents = next;
      if (S.conn !== 'live') setConn('live');
      renderAgents();
      updateBg();
    }).catch(function () { setConn('error'); });
  }

  function loadMessages() {
    fetch(MSG_URL, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      var list = [];
      Object.keys(data || {}).forEach(function (k) {
        var v = data[k]; if (!v || typeof v !== 'object') return;
        list.push({
          key: k,
          id: v.id ? String(v.id) : '',
          author: v.author ? String(v.author) : '',
          name: v.name ? String(v.name) : '',
          room: v.room ? String(v.room) : 'main',
          text: v.text ? String(v.text) : '',
          ts: Number(v.ts) || 0
        });
      });
      list.sort(function (a, b) { return a.ts - b.ts; });
      S.msgs = list;
      // 서버에 도착한 내 글은 대기 목록에서 제거
      if (S.pending.length) {
        var ids = {};
        list.forEach(function (m) { if (m.id) ids[m.id] = 1; });
        S.pending = S.pending.filter(function (p) { return !ids[p.id]; });
      }
      if (S.conn !== 'live') setConn('live');
      var last = list.length ? list[list.length - 1].key : '';
      if (last !== S.lastKey) { S.lastKey = last; renderChat(); }
      else if (S.pending.length) renderChat();
      renderAgents();
    }).catch(function () { setConn('error'); });
  }

  function startPolling() {
    stopPolling();
    loadAgents(); loadMessages();
    S.timerAgent = setInterval(function () { if (!document.hidden && S.unlocked) loadAgents(); }, POLL_AGENT);
    S.timerMsg = setInterval(function () { if (!document.hidden && S.unlocked) loadMessages(); }, POLL_MSG);
  }
  function stopPolling() {
    if (S.timerMsg) clearInterval(S.timerMsg);
    if (S.timerAgent) clearInterval(S.timerAgent);
    S.timerMsg = S.timerAgent = null;
  }
  document.addEventListener('visibilitychange', function () {
    if (!S.unlocked) return;
    if (document.hidden) return;
    loadAgents(); loadMessages();
  });

  /* =========================================================
     채팅 렌더
     ========================================================= */
  function allMessages() {
    var seen = {};
    S.pending.forEach(function (p) { seen[p.id] = 1; });
    var list = S.msgs.filter(function (m) { return !(m.id && seen[m.id]); });
    return list.concat(S.pending).sort(function (a, b) { return a.ts - b.ts; });
  }

  function renderChat() {
    var box = $('#chat'); if (!box) return;
    var list = allMessages();
    if (!list.length) {
      box.innerHTML = '<div class="empty">아직 대화가 없어요.<br />아래에 지시를 남기면 여섯 비서가 함께 봅니다.</div>';
      return;
    }
    var html = [], lastDay = '';
    var pendingIds = {};
    S.pending.forEach(function (p) { pendingIds[p.id] = 1; });
    list.forEach(function (m) {
      var day = dayLabel(m.ts);
      if (day !== lastDay) { html.push('<div class="daysep">' + day + '</div>'); lastDay = day; }
      var mine = m.author === 'owner';
      var cls = 'msg ' + (mine ? 'me' : 'in') + (m.author === 'seika' ? ' seika' : '');
      var who = mine ? '' :
        '<div class="who"><b>' + esc(m.name || agentName(m.author)) + '</b>' +
        (m.room && m.room !== 'main' ? '<span class="rm">' + esc(ROOM_SHORT[m.room] || m.room) + '</span>' : '') +
        '</div>';
      html.push(
        '<div class="' + cls + '">' + who +
        '<div class="bub">' + rich(m.text) + '</div>' +
        '<div class="tm">' + hhmm(m.ts) + (pendingIds[m.id] ? ' · 전송 중' : '') + '</div>' +
        '</div>'
      );
    });
    var nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    box.innerHTML = html.join('');
    if (nearBottom) box.scrollTop = box.scrollHeight;
  }

  /* ---------------- 전송 ---------------- */
  function send() {
    var input = $('#msgInput');
    var text = (input.value || '').replace(/\s+$/, '');
    if (!text.trim()) return;
    var room = $('#roomSel').value || 'main';
    var msg = {
      id: 'owner-' + Date.now(),
      author: 'owner',
      name: '대표님',
      room: room,
      text: text,
      ts: Date.now()
    };
    input.value = '';
    input.style.height = 'auto';
    hideMentions();
    S.pending.push(msg);
    renderChat();
    var box = $('#chat'); if (box) box.scrollTop = box.scrollHeight;

    fetch(FB + '/messages.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg)
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      setConn('live');
      setTimeout(loadMessages, 600);
    }).catch(function () {
      S.pending = S.pending.filter(function (p) { return p.id !== msg.id; });
      renderChat();
      setConn('error');
      toast('전송하지 못했어요 · 연결을 확인해 주세요');
    });
  }

  /* ---------------- 멘션 ---------------- */
  function toggleMentions() {
    var box = $('#mentions');
    if (!box.hidden) { hideMentions(); return; }
    var html = ['<button type="button" data-m="@전체 ">@전체</button>'];
    AGENTS.forEach(function (meta) {
      if (meta.id === 'seika') return;
      var nm = agentName(meta.id, S.agents[meta.id]);
      html.push('<button type="button" data-m="@' + esc(nm) + ' ">@' + esc(nm) + '</button>');
    });
    box.innerHTML = html.join('');
    box.hidden = false;
  }
  function hideMentions() { var b = $('#mentions'); if (b) b.hidden = true; }
  document.addEventListener('click', function (e) {
    var box = $('#mentions');
    if (!box || box.hidden) return;
    if (e.target.closest('#mentions')) {
      var b = e.target.closest('button[data-m]');
      if (b) {
        var input = $('#msgInput');
        input.value = (input.value ? input.value.replace(/\s*$/, ' ') : '') + b.dataset.m;
        hideMentions(); input.focus();
      }
      return;
    }
    if (!e.target.closest('#btnMention')) hideMentions();
  });

  /* =========================================================
     전용 칸 (localStorage)
     ========================================================= */
  function getNotes() {
    var v = load(LS.notes, []);
    return Array.isArray(v) ? v : [];
  }
  function setNotes(arr) { return store(LS.notes, arr); }

  function renderNotes() {
    var listEl = $('#noteList'); if (!listEl) return;
    $$('#whoSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.who === S.who); });
    var items = getNotes().filter(function (n) { return (n.who || 'owner') === S.who; })
      .sort(function (a, b) { return b.ts - a.ts; });
    if (!items.length) {
      listEl.innerHTML = '<div class="note-empty">' + (S.who === 'owner'
        ? '아직 남긴 메모가 없어요.<br />이 화면의 기록은 이 브라우저에만 저장됩니다.'
        : '세이카에게 남길 말을 적어 두세요.<br />공용 비서실에는 올라가지 않습니다.') + '</div>';
      return;
    }
    listEl.innerHTML = items.map(function (n) {
      return '<article class="note" data-id="' + esc(n.id) + '">' +
        '<button class="del" type="button" data-del="' + esc(n.id) + '" aria-label="삭제">✕</button>' +
        '<div class="txt">' + esc(n.text) + '</div>' +
        '<div class="met"><b>' + (n.who === 'seika' ? '세이카에게' : '대표님 메모') + '</b>' +
        '<span>' + dayLabel(n.ts) + ' ' + hhmm(n.ts) + '</span></div>' +
        '</article>';
    }).join('');
  }

  function addNote() {
    var ta = $('#noteInput');
    var text = (ta.value || '').replace(/\s+$/, '');
    if (!text.trim()) { ta.focus(); return; }
    var arr = getNotes();
    arr.push({ id: uid(), who: S.who, text: text, ts: Date.now() });
    if (!setNotes(arr)) return;
    ta.value = '';
    renderNotes();
    toast(S.who === 'seika' ? '세이카에게 남겼어요 (이 기기에만)' : '메모를 저장했어요 (이 기기에만)');
  }

  document.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (!del) return;
    var id = del.dataset.del;
    if (!window.confirm('이 기록을 지울까요? 되돌릴 수 없습니다.')) return;
    var arr = getNotes().filter(function (n) { return n.id !== id; });
    if (setNotes(arr)) renderNotes();
  });

  function backupNotes() {
    var data = { app: 'Study Notes', kind: 'private-notes', exportedAt: new Date().toISOString(), notes: getNotes() };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    var d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = 'study-notes-backup-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('백업 파일을 만들었어요');
  }
  function restoreNotes(e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var data = JSON.parse(fr.result);
        var incoming = Array.isArray(data) ? data : (data.notes || []);
        if (!Array.isArray(incoming)) throw new Error('bad');
        var cur = getNotes(), ids = {};
        cur.forEach(function (n) { ids[n.id] = 1; });
        var added = 0;
        incoming.forEach(function (n) {
          if (!n || !n.text || !n.ts) return;
          var id = n.id || uid();
          if (ids[id]) return;
          cur.push({ id: id, who: n.who === 'seika' ? 'seika' : 'owner', text: String(n.text), ts: Number(n.ts) });
          ids[id] = 1; added++;
        });
        if (setNotes(cur)) { renderNotes(); toast(added + '개 기록을 불러왔어요'); }
      } catch (err) { toast('백업 파일을 읽지 못했어요'); }
      e.target.value = '';
    };
    fr.readAsText(f);
  }

  /* =========================================================
     음악 (Kevin MacLeod · CC BY 4.0)
     ========================================================= */
  var audio = null;
  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = 'none';
    audio.volume = 0.32;
    audio.addEventListener('ended', function () {
      S.musicIdx = (S.musicIdx + 1) % TRACKS.length;
      if (S.music) { audio.src = TRACKS[S.musicIdx]; audio.play().catch(function () {}); }
    });
    return audio;
  }
  function toggleMusic() {
    if (S.music) stopMusic();
    else startMusic();
  }
  function startMusic() {
    var a = ensureAudio();
    S.music = true;
    if (!a.src) { a.src = TRACKS[S.musicIdx]; }
    a.play().then(function () {}).catch(function () {
      toast('음악을 재생할 수 없어요');
      S.music = false; syncMusicBtn();
    });
    syncMusicBtn();
  }
  function stopMusic() {
    S.music = false;
    if (audio) audio.pause();
    syncMusicBtn();
  }
  function syncMusicBtn() {
    var b = $('#btnMusic'); if (!b) return;
    b.classList.toggle('on', S.music);
    b.textContent = S.music ? '음악 끄기 ♫' : '음악 켜기 ♫';
  }

  /* =========================================================
     안내 모달
     ========================================================= */
  function openInfo() {
    if ($('#modal')) return;
    var m = document.createElement('div');
    m.className = 'modal'; m.id = 'modal';
    m.innerHTML = [
      '<div class="sheet" role="dialog" aria-modal="true" aria-label="안내">',
      '<h2>비밀 비서실</h2>',
      '<p class="sub">STUDY NOTES · PRIVATE</p>',

      '<h3>잠금</h3>',
      '<p>첫 화면은 PIN 4자리로 잠겨 있습니다. 오른쪽 위 자물쇠를 누르면 언제든 바로 잠깁니다. ' +
      '잠긴 동안에는 배경·비서 상태·채팅·전용 칸이 화면에서 모두 사라집니다.</p>',

      '<h3>합동 비서실 연동</h3>',
      '<ul>',
      '<li>6인 비서 상태(/agents)와 채팅(/messages)을 5초 간격으로 읽어 옵니다.</li>',
      '<li>여기서 보낸 지시는 기존 합동 비서실과 같은 형식으로 공용 DB에 올라가, 다른 비서들이 평범한 대표님 지시로 받습니다.</li>',
      '<li>세이카 상태가 <b>작업·회의</b>면 일하는 모션, <b>휴식·대기</b>면 쉬는 모션으로 배경이 바뀝니다.</li>',
      '</ul>',

      '<h3>전용 칸</h3>',
      '<p>대표님 메모와 세이카에게 남기는 기록은 <b>이 브라우저의 localStorage에만</b> 저장됩니다. ' +
      '공용 DB에는 어떤 내용도 쓰지 않습니다. 기기를 바꾸거나 브라우저 기록을 지우면 함께 사라지니, ' +
      '중요한 기록은 <b>백업 내려받기</b>로 파일을 남겨 두세요.</p>',

      '<h3>음악</h3>',
      '<p>Airport Lounge, Cool Vibes — Kevin MacLeod (incompetech.com), ' +
      'Licensed under Creative Commons: By Attribution 4.0 License. ' +
      '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · ' +
      '<a href="https://incompetech.com/music/royalty-free/" target="_blank" rel="noopener">incompetech.com</a></p>',

      '<h3>알아두실 점</h3>',
      '<p>이 페이지는 링크를 아는 사람이면 열 수 있는 공개 주소입니다. PIN은 화면 잠금이지 암호화가 아니므로, ' +
      '링크는 가까운 사람에게만 공유해 주세요.</p>',

      '<button class="close" type="button">닫기</button>',
      '</div>'
    ].join('\n');
    document.body.appendChild(m);
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.classList.contains('close')) m.remove();
    });
    document.addEventListener('keydown', function esc2(e) {
      if (e.key === 'Escape' && document.getElementById('modal')) {
        m.remove(); document.removeEventListener('keydown', esc2);
      }
    });
    $('#roomSel') && ($('#roomSel').value = S.room || 'main');
  }

  /* ---------------- 시작 ---------------- */
  // 잠금 화면에는 아무 데이터도 그리지 않습니다.
  renderDots();
})();
