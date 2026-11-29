/* =========================================================
   Study Notes — 잠금 해제 후 화면
   - 합동 비서실 실시간 상태/채팅 (읽기 + 대표님 글쓰기)
   - 야경 펜트하우스 3D 오피스 맵 (map.js)
   - 비밀메모는 이 브라우저에만 (localStorage)
   ========================================================= */
'use strict';
(function () {
  var FB = 'https://pickle-office-c7e87-default-rtdb.firebaseio.com';
  var PIN = '0722';
  var LS = { prefs: 'study.prefs.v2', notes: 'study.notes.v2' };
  var POLL_AGENT = 8000, POLL_MSG = 5000;

  var ROOMS = { main: '라운지', meet: '회의실', work: '작업실' };
  var STATUS = {
    working: { label: '작업 중', color: '#f0b877' },
    meeting: { label: '회의 중', color: '#9ec6ff' },
    idle: { label: '대기', color: '#b9a48c' },
    resting: { label: '휴식', color: '#d3a9d8' },
    offline: { label: '오프라인', color: '#6d6259' }
  };

  var AGENTS = [
    { id: 'seika', name: '세이카', role: '비서실 프로토타입', hero: true },
    { id: 'kyle', name: '제리', role: '총괄 PM' },
    { id: 'cloie', name: '클로이', role: '리서치 · CS' },
    { id: 'aika', name: '아이카', role: '콘텐츠 · 광고' },
    { id: 'peika', name: '페이카', role: '정산 · 세무' },
    { id: 'reika', name: '레이카', role: '비서실' }
  ];
  AGENTS.forEach(function (a) { a.avatar = 'assets/avatars/' + a.id + '.jpg'; });

  var TRACKS = ['assets/audio/01-airport-lounge.mp3', 'assets/audio/05-cool-vibes.mp3'];
  var IDLE_LINES = {
    main: ['코냑 한 잔 곁에 두고 대기 중', '벽난로 앞에서 잠깐 숨 고르는 중', '소파에 기대어 다음 지시를 기다리는 중'],
    work: ['모니터 불빛 아래 집중 중', '자료 정리하다 고개 돌리는 중', '책상 위 촛불 곁에서 작업 중'],
    meet: ['회의실 유리벽 너머를 보는 중', '테이블에 앉아 메모 중', '펜던트 불빛 아래 대기 중']
  };

  var S = {
    agents: {}, msgs: [], pending: [], conn: 'idle',
    tab: 'office', built: false, unlocked: false,
    music: false, idx: 0, timerA: null, timerM: null, lastKey: '',
    motion: true, seikaMode: 'auto', who: 'owner', chatScope: { meet: 'room', work: 'room' },
    focusId: 'seika', map: null, seenKey: ''
  };

  /* ---------------- 유틸 ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function hhmm(ts) { var d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function ago(ts) {
    if (!ts) return '';
    var m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    var h = Math.floor(m / 60);
    if (h < 24) return h + '시간 전';
    return Math.floor(h / 24) + '일 전';
  }
  function dayLabel(ts) {
    var d = new Date(ts), n = new Date();
    var s = function (x) { return x.getFullYear() + '-' + x.getMonth() + '-' + x.getDate(); };
    if (s(d) === s(n)) return '오늘';
    if (s(d) === s(new Date(n.getTime() - 86400000))) return '어제';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  var toastT = null;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function meta(id) {
    for (var i = 0; i < AGENTS.length; i++) if (AGENTS[i].id === id) return AGENTS[i];
    return { id: id, name: id, role: '', avatar: 'assets/avatars/' + id + '.jpg' };
  }
  function live(id) { return S.agents[id] || {}; }
  function statusOf(id) {
    var a = S.agents[id];
    if (!a || !a.status) return 'offline';
    return STATUS[a.status] ? a.status : 'working';
  }
  function nameOf(id) {
    var a = S.agents[id];
    return (a && a.name) ? a.name : meta(id).name;
  }
  function taskOf(id) {
    var a = S.agents[id];
    if (a && a.task) return a.task;
    var st = statusOf(id), room = (a && a.room) || 'main';
    if (st === 'offline') return '아직 연결되지 않았어요';
    var lines = IDLE_LINES[room] || IDLE_LINES.main;
    return lines[id.length % lines.length];
  }

  /* =========================================================
     잠금 화면
     ========================================================= */
  var pin = '';
  var lockEl = $('#lock'), dotsEl = $('#pinDots'), hintEl = $('#pinHint');

  function renderDots() { $$('i', dotsEl).forEach(function (d, i) { d.classList.toggle('fill', i < pin.length); }); }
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
      if (pin === PIN) unlock();
      else setTimeout(pinError, 90);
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
    $('#app').hidden = false;
    setTimeout(function () { if (S.unlocked) lockEl.hidden = true; }, 520);
    startPolling();
    setTab(S.tab);
  }

  function lockNow() {
    S.unlocked = false;
    stopPolling();
    stopMusic();
    if (S.map) { S.map.destroy(); S.map = null; }
    var app = $('#app');
    app.innerHTML = '';
    app.hidden = true;
    $$('.modal').forEach(function (m) { m.remove(); });
    lockEl.hidden = false;
    lockEl.classList.remove('out');
    pin = ''; renderDots();
    S.built = false;
    document.title = 'Study Notes';
  }

  /* =========================================================
     앱 셸
     ========================================================= */
  function buildApp() {
    S.built = true;
    var prefs = load(LS.prefs, {});
    S.motion = prefs.motion !== false;
    S.seikaMode = prefs.seikaMode || 'auto';
    S.who = prefs.who === 'seika' ? 'seika' : 'owner';
    S.tab = prefs.tab || 'office';

    var app = $('#app');
    app.innerHTML = [
      '<header class="topbar">',
      '  <div class="brand">',
      '    <span class="bmark">🕯</span>',
      '    <span class="btext"><b>비밀 라운지</b><small>STUDY NOTES · PRIVATE</small></span>',
      '  </div>',
      '  <nav class="tabs" id="tabs">',
      '    <button type="button" class="tab on" data-tab="office">🗺️ 오피스 맵</button>',
      '    <button type="button" class="tab" data-tab="meet">💬 회의실</button>',
      '    <button type="button" class="tab" data-tab="work">📋 작업실</button>',
      '    <button type="button" class="tab" data-tab="status">📊 비서현황</button>',
      '    <button type="button" class="tab" data-tab="notes">🔒 비밀메모</button>',
      '  </nav>',
      '  <div class="chips">',
      '    <span class="chip live" id="chipActive"><i></i><b>가동 중</b><em>0</em></span>',
      '    <span class="chip conn" id="chipConn"><i></i><b>연결 중</b></span>',
      '    <button type="button" class="chip btn" id="chipBgm"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg><b>BGM</b></button>',
      '    <button type="button" class="chip btn lock" id="chipLock" title="즉시 잠금">',
      '      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="4.5" y="10.5" width="15" height="9.5" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
      '      <b>즉시 잠금</b></button>',
      '  </div>',
      '</header>',

      '<main class="views" id="views">',
      '  <section class="view office" id="view-office">',
      '    <div class="mapwrap" id="mapWrap">',
      '      <canvas id="mapCanvas"></canvas>',
      '      <div class="map-overlay" id="mapOverlay"></div>',
      '      <div class="map-pins" id="mapPins"></div>',
      '      <div class="map-tools">',
      '        <button type="button" class="mtool on" id="btnMotion"><span class="mdotbtn"></span>움직임 ON</button>',
      '        <button type="button" class="mtool" id="btnReset">시점 리셋</button>',
      '        <div class="mzoom"><button type="button" id="btnZin" aria-label="확대">+</button><button type="button" id="btnZout" aria-label="축소">−</button></div>',
      '      </div>',
      '      <div class="map-hint">드래그 이동 · 휠 확대 · 비서를 눌러 상세</div>',
      '      <div class="map-seika" id="mapSeika"></div>',
      '    </div>',
      '    <aside class="rail" id="rail"></aside>',
      '  </section>',

      '  <section class="view chatview" id="view-meet" hidden>',
      '    <div class="chat-head"><div><h2>💬 회의실</h2><p>유리 파티션 너머, 회의실에서 오가는 이야기</p></div>',
      '      <div class="scope" data-room="meet"><button type="button" data-scope="room" class="on">회의실</button><button type="button" data-scope="all">전체</button></div></div>',
      '    <div class="feed" id="feed-meet"></div>',
      '    <form class="composer" data-room="meet"><textarea rows="1" placeholder="회의실에 지시를 남기세요"></textarea><button type="submit" aria-label="보내기">↑</button></form>',
      '  </section>',

      '  <section class="view chatview" id="view-work" hidden>',
      '    <div class="chat-head"><div><h2>📋 작업실</h2><p>책상 불빛 아래, 작업실에서 오가는 이야기</p></div>',
      '      <div class="scope" data-room="work"><button type="button" data-scope="room" class="on">작업실</button><button type="button" data-scope="all">전체</button></div></div>',
      '    <div class="feed" id="feed-work"></div>',
      '    <form class="composer" data-room="work"><textarea rows="1" placeholder="작업실에 지시를 남기세요"></textarea><button type="submit" aria-label="보내기">↑</button></form>',
      '  </section>',

      '  <section class="view statusview" id="view-status" hidden>',
      '    <div class="view-head"><h2>📊 비서현황</h2><p>합동 비서실 6인의 실시간 상태 · 8초마다 갱신</p><button type="button" class="ghost" id="btnRefresh">새로고침</button></div>',
      '    <div class="statusgrid" id="statusGrid"></div>',
      '  </section>',

      '  <section class="view notesview" id="view-notes" hidden>',
      '    <div class="notes-inner">',
      '      <div class="view-head"><h2>🔒 비밀메모</h2><p>대표님과 세이카만 — 이 기기에만 저장됩니다</p></div>',
      '      <div class="who-seg" id="whoSeg"><button type="button" data-who="owner" class="on">대표님 메모</button><button type="button" data-who="seika">세이카에게</button></div>',
      '      <form class="note-form" id="noteForm"><textarea id="noteInput" placeholder="여기에만 남길 기록을 적어 두세요"></textarea>',
      '        <div class="bar"><span class="private-tag">공용 DB에 올라가지 않습니다</span><button class="gold" type="submit">저장</button></div></form>',
      '      <div class="note-list" id="noteList"></div>',
      '      <div class="notes-foot"><button type="button" class="ghost" id="btnBackup">백업 내려받기</button><button type="button" class="ghost" id="btnRestore">백업 불러오기</button><input type="file" id="fileRestore" accept="application/json,.json" hidden /><button type="button" class="ghost" id="btnInfo">안내</button></div>',
      '    </div>',
      '  </section>',
      '</main>'
    ].join('\n');

    bindApp();
    renderRail();
    renderStatus();
    renderNotes();
    syncChips();
    syncMotionBtn();
    // 지도는 화면에 붙은 뒤 크기를 재야 함
    requestAnimationFrame(initMap);
    loadAgents(); loadMessages();
  }

  function initMap() {
    if (S.map || !S.unlocked) return;
    var cv = $('#mapCanvas');
    if (!cv || !window.PenthouseMap) return;
    S.map = window.PenthouseMap.init({
      canvas: cv,
      overlay: $('#mapOverlay'),
      pins: $('#mapPins'),
      onSelect: openAgent,
      onRoom: function () {}
    });
    S.map.setMotion(S.motion);
    S.map.setSeikaMode(S.seikaMode);
    pushAgents();
  }

  function pushAgents() {
    if (!S.map) return;
    var list = AGENTS.map(function (m, i) {
      var a = live(m.id);
      return {
        id: m.id, name: nameOf(m.id), role: m.role, hero: !!m.hero, avatar: m.avatar,
        room: normRoom(a.room), status: statusOf(m.id),
        task: a.task || '', updatedAt: Number(a.updatedAt) || 0, slot: i
      };
    });
    S.map.setAgents(list);
  }

  function normRoom(r) {
    if (r === 'meet' || r === 'work') return r;
    if (r === 'lounge' || r === 'main' || !r) return 'main';
    return 'main';
  }

  function bindApp() {
    $('#chipLock').addEventListener('click', lockNow);
    $('#chipBgm').addEventListener('click', toggleMusic);
    $$('.tab').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); });
    });

    $('#btnMotion').addEventListener('click', function () {
      S.motion = !S.motion;
      syncMotionBtn();
      savePrefs();
      if (S.map) S.map.setMotion(S.motion);
      toast(S.motion ? '아바타 움직임을 켰어요' : '아바타 움직임을 껐어요');
    });
    $('#btnReset').addEventListener('click', function () { if (S.map) S.map.reset(); });
    $('#btnZin').addEventListener('click', function () { if (S.map) S.map.zoomBy(1.25); });
    $('#btnZout').addEventListener('click', function () { if (S.map) S.map.zoomBy(0.8); });

    $$('.scope').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-scope]'); if (!b) return;
        var room = seg.dataset.room;
        S.chatScope[room] = b.dataset.scope;
        $$('button', seg).forEach(function (x) { x.classList.toggle('on', x === b); });
        renderFeed(room);
      });
    });
    $$('.composer').forEach(function (f) {
      var ta = $('textarea', f);
      f.addEventListener('submit', function (e) { e.preventDefault(); send(f.dataset.room, ta); });
      ta.addEventListener('input', function () {
        ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
      });
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.innerWidth >= 760) {
          e.preventDefault(); send(f.dataset.room, ta);
        }
      });
    });

    $('#btnRefresh').addEventListener('click', function () { loadAgents(); loadMessages(); toast('새로고침했어요'); });

    $('#whoSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-who]'); if (!b) return;
      S.who = b.dataset.who; renderNotes(); savePrefs();
    });
    $('#noteForm').addEventListener('submit', function (e) { e.preventDefault(); addNote(); });
    $('#btnBackup').addEventListener('click', backupNotes);
    $('#btnRestore').addEventListener('click', function () { $('#fileRestore').click(); });
    $('#fileRestore').addEventListener('change', restoreNotes);
    $('#btnInfo').addEventListener('click', openInfo);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && S.unlocked) {
        var m = $('.modal'); if (m) { m.remove(); return; }
      }
    });
    window.addEventListener('resize', function () { if (S.map && S.tab === 'office') S.map.resize(); });
  }

  function savePrefs() {
    store(LS.prefs, { motion: S.motion, seikaMode: S.seikaMode, who: S.who, tab: S.tab });
  }

  function syncMotionBtn() {
    var b = $('#btnMotion'); if (!b) return;
    b.classList.toggle('on', S.motion);
    b.innerHTML = '<span class="mdotbtn"></span>' + (S.motion ? '움직임 ON' : '움직임 OFF');
  }

  function syncChips() {
    var active = AGENTS.filter(function (m) {
      var st = statusOf(m.id); return st === 'working' || st === 'meeting';
    }).length;
    var ca = $('#chipActive');
    if (ca) { $('em', ca).textContent = active; }
    var cc = $('#chipConn');
    if (cc) {
      cc.classList.toggle('ok', S.conn === 'live');
      cc.classList.toggle('err', S.conn === 'error');
      $('b', cc).textContent = S.conn === 'live' ? '실시간 연결' : (S.conn === 'error' ? '연결 실패' : '연결 중');
    }
    var cb = $('#chipBgm');
    if (cb) cb.classList.toggle('on', S.music);
  }

  /* ---------------- 탭 ---------------- */
  function setTab(tab) {
    S.tab = tab;
    $$('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    ['office', 'meet', 'work', 'status', 'notes'].forEach(function (id) {
      var v = $('#view-' + id);
      if (v) v.hidden = id !== tab;
    });
    if (tab === 'office' && S.map) setTimeout(function () { S.map.resize(); }, 30);
    if (tab === 'meet' || tab === 'work') renderFeed(tab);
    if (tab === 'status') renderStatus();
    if (tab === 'notes') renderNotes();
    savePrefs();
  }

  /* =========================================================
     Firebase
     ========================================================= */
  function setConn(state) {
    if (S.conn === state) return;
    S.conn = state;
    syncChips();
  }

  function loadAgents() {
    if (!S.unlocked) return;
    fetch(FB + '/agents.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      var next = {};
      Object.keys(data || {}).forEach(function (k) {
        var v = data[k]; if (!v || typeof v !== 'object') return;
        next[k] = {
          name: v.name ? String(v.name) : '',
          room: v.room ? String(v.room) : '',
          status: v.status ? String(v.status) : '',
          task: v.task ? String(v.task).slice(0, 150) : '',
          updatedAt: Number(v.updatedAt) || 0
        };
      });
      S.agents = next;
      setConn('live');
      pushAgents();
      renderRail();
      renderStatus();
      renderSeikaCard();
      updateModalLive();
    }).catch(function () { setConn('error'); });
  }

  function loadMessages() {
    if (!S.unlocked) return;
    var url = FB + '/messages.json?orderBy=%22%24key%22&limitToLast=200';
    fetch(url, { cache: 'no-store' }).then(function (r) {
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
          room: normRoom(v.room),
          text: v.text ? String(v.text) : '',
          ts: Number(v.ts) || 0
        });
      });
      list.sort(function (a, b) { return a.ts - b.ts; });
      S.msgs = list;
      if (S.pending.length) {
        var ids = {};
        list.forEach(function (m) { if (m.id) ids[m.id] = 1; });
        S.pending = S.pending.filter(function (p) { return !ids[p.id]; });
      }
      setConn('live');
      var last = list.length ? list[list.length - 1].key : '';
      if (S.tab === 'meet' || S.tab === 'work') {
        if (last !== S.lastKey) renderFeed(S.tab);
      }
      S.lastKey = last;
    }).catch(function () { setConn('error'); });
  }

  function startPolling() {
    stopPolling();
    loadAgents(); loadMessages();
    S.timerA = setInterval(function () { if (!document.hidden && S.unlocked) loadAgents(); }, POLL_AGENT);
    S.timerM = setInterval(function () { if (!document.hidden && S.unlocked) loadMessages(); }, POLL_MSG);
  }
  function stopPolling() {
    if (S.timerA) clearInterval(S.timerA);
    if (S.timerM) clearInterval(S.timerM);
    S.timerA = S.timerM = null;
  }
  document.addEventListener('visibilitychange', function () {
    if (S.unlocked && !document.hidden) { loadAgents(); loadMessages(); }
  });

  /* =========================================================
     레일 · 현황
     ========================================================= */
  function renderRail() {
    var rail = $('#rail'); if (!rail) return;
    var html = ['<div class="rail-head"><span>실시간 상태</span><em>' + (S.conn === 'live' ? 'LIVE' : '…') + '</em></div>'];
    AGENTS.forEach(function (m) {
      var st = statusOf(m.id);
      var s = STATUS[st];
      html.push(
        '<button type="button" class="railcard' + (m.hero ? ' hero' : '') + '" data-id="' + m.id + '">' +
        '<img class="rava" src="' + (m.id === 'seika' ? seikaAva() : ((m.id === 'aika' || m.id === 'reika') ? spriteAva(m.id) : m.avatar)) + '" alt="" />' +
        '<span class="rmeta"><b>' + esc(nameOf(m.id)) + '</b>' +
        '<em class="rst" style="color:' + s.color + '"><i style="background:' + s.color + '"></i>' + s.label + ' · ' + esc(ROOMS[normRoom(live(m.id).room)] || '라운지') + '</em>' +
        '<span class="rtask">' + esc(taskOf(m.id)) + '</span></span>' +
        '<span class="rtime">' + ago(live(m.id).updatedAt) + '</span>' +
        '</button>'
      );
    });
    rail.innerHTML = html.join('');
    $$('.railcard', rail).forEach(function (b) {
      b.addEventListener('click', function () { openAgent(b.dataset.id); });
    });
    renderSeikaCard();
  }

  function renderSeikaCard() {
    var host = $('#mapWrap .map-seika');
    if (!host) return;
    var st = statusOf('seika');
    var s = STATUS[st];
    var working = seikaLook() === 'working';
    var line = taskOf('seika');
    host.innerHTML =
      '<div class="sc-top"><span class="sc-ring"><img src="' + seikaAva() + '" alt="" /></span>' +
      '<div><b>세이카</b><em>프로토타입</em></div></div>' +
      '<div class="sc-st" style="color:' + s.color + '"><i style="background:' + s.color + '"></i>' + s.label +
      (S.seikaMode === 'auto' ? '' : ' · 미리보기') + '</div>' +
      '<p>' + esc(line) + '</p>' +
      '<div class="sc-badge">' + (S.seikaMode === 'auto' ? '실시간 자동 전환' : '미리보기 고정') + ' · ' + (working ? '일하는 모습' : '쉬는 모습') + '</div>';
  }

  function renderStatus() {
    var grid = $('#statusGrid'); if (!grid) return;
    grid.innerHTML = AGENTS.map(function (m) {
      var st = statusOf(m.id), s = STATUS[st];
      var a = live(m.id);
      return '<article class="scard' + (m.hero ? ' hero' : '') + '" data-id="' + m.id + '">' +
        '<div class="sc-head"><img src="' + (m.id === 'seika' ? seikaAva() : ((m.id === 'aika' || m.id === 'reika') ? spriteAva(m.id) : m.avatar)) + '" alt="" />' +
        '<div><b>' + esc(nameOf(m.id)) + '</b><em>' + esc(m.role) + '</em></div>' +
        '<span class="pill" style="color:' + s.color + ';border-color:' + s.color + '55"><i style="background:' + s.color + '"></i>' + s.label + '</span></div>' +
        '<p class="sc-task">' + esc(taskOf(m.id)) + '</p>' +
        '<div class="sc-foot"><span>' + (ROOMS[normRoom(a.room)] || '라운지') + '</span><span>' + (a.updatedAt ? ago(a.updatedAt) : '기록 없음') + '</span></div>' +
        '</article>';
    }).join('');
    $$('.scard', grid).forEach(function (c) {
      c.addEventListener('click', function () { openAgent(c.dataset.id); });
    });
  }

  /* =========================================================
     채팅
     ========================================================= */
  function allMessages() {
    var seen = {};
    S.pending.forEach(function (p) { seen[p.id] = 1; });
    var list = S.msgs.filter(function (m) { return !(m.id && seen[m.id]); });
    return list.concat(S.pending).sort(function (a, b) { return a.ts - b.ts; });
  }

  function renderFeed(room) {
    var box = $('#feed-' + room); if (!box) return;
    var scope = S.chatScope[room] || 'room';
    var list = allMessages().filter(function (m) { return scope === 'all' ? true : m.room === room; });
    if (!list.length) {
      box.innerHTML = '<div class="feed-empty"><b>' + ROOMS[room] + '에는 아직 대화가 없어요.</b><span>아래에 지시를 남기면 여섯 비서가 함께 봅니다.</span></div>';
      return;
    }
    var html = [], lastDay = '';
    var pend = {};
    S.pending.forEach(function (p) { pend[p.id] = 1; });
    list.slice(-120).forEach(function (m) {
      var day = dayLabel(m.ts);
      if (day !== lastDay) { html.push('<div class="daysep">' + day + '</div>'); lastDay = day; }
      var mine = m.author === 'owner';
      html.push(
        '<div class="msg ' + (mine ? 'me' : 'in') + (m.author === 'seika' ? ' seika' : '') + '">' +
        (mine ? '' : '<div class="who"><img src="' + meta(m.author).avatar + '" alt="" /><b>' + esc(m.name || nameOf(m.author)) + '</b>' +
          '<span>' + (ROOMS[m.room] || '라운지') + '</span></div>') +
        '<div class="bub">' + esc(m.text) + '</div>' +
        '<div class="tm">' + hhmm(m.ts) + (pend[m.id] ? ' · 전송 중' : '') + '</div>' +
        '</div>'
      );
    });
    var near = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
    box.innerHTML = html.join('');
    if (near) box.scrollTop = box.scrollHeight;
  }

  function send(room, ta) {
    var text = (ta.value || '').replace(/\s+$/, '');
    if (!text.trim()) return;
    var msg = {
      id: 'owner-' + Date.now(),
      author: 'owner',
      name: '대표님',
      room: room,
      text: text,
      ts: Date.now()
    };
    ta.value = ''; ta.style.height = 'auto';
    S.pending.push(msg);
    renderFeed(room);
    var box = $('#feed-' + room); if (box) box.scrollTop = box.scrollHeight;
    fetch(FB + '/messages.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg)
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      setConn('live');
      setTimeout(loadMessages, 700);
    }).catch(function () {
      S.pending = S.pending.filter(function (p) { return p.id !== msg.id; });
      renderFeed(room);
      setConn('error');
      toast('전송하지 못했어요 · 연결을 확인해 주세요');
    });
  }

  /* =========================================================
     비밀메모 (localStorage)
     ========================================================= */
  function getNotes() { var v = load(LS.notes, []); return Array.isArray(v) ? v : []; }
  function setNotes(a) { return store(LS.notes, a); }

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
      return '<article class="note"><button type="button" class="del" data-del="' + esc(n.id) + '" aria-label="삭제">✕</button>' +
        '<div class="txt">' + esc(n.text) + '</div>' +
        '<div class="met"><b>' + (n.who === 'seika' ? '세이카에게' : '대표님 메모') + '</b><span>' + dayLabel(n.ts) + ' ' + hhmm(n.ts) + '</span></div></article>';
    }).join('');
  }

  function addNote() {
    var ta = $('#noteInput');
    var text = (ta.value || '').replace(/\s+$/, '');
    if (!text.trim()) { ta.focus(); return; }
    var arr = getNotes();
    arr.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), who: S.who, text: text, ts: Date.now() });
    if (!setNotes(arr)) { toast('저장할 수 없어요'); return; }
    ta.value = '';
    renderNotes();
    toast(S.who === 'seika' ? '세이카에게 남겼어요 (이 기기에만)' : '메모를 저장했어요 (이 기기에만)');
  }

  document.addEventListener('click', function (e) {
    var del = e.target.closest('[data-del]');
    if (!del) return;
    if (!window.confirm('이 기록을 지울까요? 되돌릴 수 없습니다.')) return;
    if (setNotes(getNotes().filter(function (n) { return n.id !== del.dataset.del; }))) renderNotes();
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
    var f = e.target.files && e.target.files[0]; if (!f) return;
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
          var id = n.id || String(Date.now() + Math.random());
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
     비서 상세 모달
     ========================================================= */
  function openAgent(id) {
    var prev = $('.modal'); if (prev) prev.remove();
    S.focusId = id;
    var m = meta(id);
    var a = live(id);
    var st = statusOf(id), s = STATUS[st];
    var isSeika = id === 'seika';
    var hero = isSeika ? seikaLook() : 'work';

    var gifSrc = hero === 'working' ? 'assets/seika-working.gif' : 'assets/seika-resting.gif';

    var el = document.createElement('div');
    el.className = 'modal';
    el.innerHTML = [
      '<div class="sheet' + (isSeika ? ' agent-sheet' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(nameOf(id)) + ' 상세">',
      '  <button type="button" class="x" aria-label="닫기">✕</button>',
      isSeika ? [
        '  <div class="gifpane">',
        '    <div class="gifwrap" id="gifWrap"><img id="seikaGif" src="' + gifSrc + '" alt="세이카 ' + (hero === 'working' ? '작업' : '휴식') + ' 모션" />',
        '      <div class="gifload" id="gifLoad"><i></i><span>모션 불러오는 중…</span></div>',
        '      <div class="gifbadge" id="gifBadge">' + (hero === 'working' ? '🌙 일하는 세이카' : '🕯 쉬는 세이카') + '</div>',
        '    </div>',
        '    <div class="preview-seg" id="previewSeg">',
        '      <button type="button" data-p="auto" class="' + (S.seikaMode === 'auto' ? 'on' : '') + '">자동</button>',
        '      <button type="button" data-p="working" class="' + (S.seikaMode === 'working' ? 'on' : '') + '">일할 때</button>',
        '      <button type="button" data-p="resting" class="' + (S.seikaMode === 'resting' ? 'on' : '') + '">쉴 때</button>',
        '    </div>',
        '  </div>'
      ].join('\n') : '',
      '  <div class="info">',
      '    <div class="info-top"><img src="' + m.avatar + '" alt="" />',
      '      <div><h2>' + esc(nameOf(id)) + '</h2><p>' + esc(m.role) + '</p></div>',
      '      <span class="pill" id="mdlStatus" style="color:' + s.color + ';border-color:' + s.color + '55"><i style="background:' + s.color + '"></i>' + s.label + '</span>',
      '    </div>',
      '    <div class="kv"><span>지금 하는 일</span><b id="mdlTask">' + esc(taskOf(id)) + '</b></div>',
      '    <div class="kv"><span>자리</span><b id="mdlRoom">' + (ROOMS[normRoom(a.room)] || '라운지') + ' · ' + (a.updatedAt ? ago(a.updatedAt) : '기록 없음') + '</b></div>',
      isSeika ? '    <p class="note-line">실시간 상태가 <b>작업·회의</b>면 코발트 수트와 태블릿, <b>휴식·대기</b>면 크림 니트와 머그로 지도 위 모습과 위 카드가 함께 바뀝니다.</p>' : '',
      isSeika ? '    <button type="button" class="gold mapbtn" id="btnMapSeika">지도에서 세이카 보기</button>' : '',
      '    <div class="info-foot"><span class="led" style="background:' + s.color + '"></span><span>합동 비서실 실시간 상태</span></div>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el || e.target.classList.contains('x')) el.remove();
    });
    var mapBtn = $('#btnMapSeika', el);
    if (mapBtn) mapBtn.addEventListener('click', function () {
      el.remove();
      setTab('office');
      setTimeout(function () { if (S.map) S.map.focusRoom('main'); }, 120);
    });
    if (isSeika) {
      var img = $('#seikaGif', el);
      var load = $('#gifLoad', el);
      var hideLoad = function () { load.classList.add('off'); setTimeout(function () { load.style.display = 'none'; }, 400); };
      img.addEventListener('load', hideLoad);
      img.addEventListener('error', hideLoad);
      if (img.complete) hideLoad();
      setTimeout(hideLoad, 4000);
      $('#previewSeg', el).addEventListener('click', function (e) {
        var b = e.target.closest('button[data-p]'); if (!b) return;
        S.seikaMode = b.dataset.p;
        savePrefs();
        $$('button', $('#previewSeg', el)).forEach(function (x) { x.classList.toggle('on', x === b); });
        applySeikaPreview();
      });
    }
  }

  function seikaAva() { return seikaLook() === 'working' ? 'assets/avatars/seika-working.jpg' : 'assets/avatars/seika-resting.jpg'; }
  function spriteAva(id) {
    var st = statusOf(id);
    var prefix = id === 'reika' ? 'leika' : id;
    return (st === 'working' || st === 'meeting') ? ('assets/avatars/' + prefix + '-working.jpg') : ('assets/avatars/' + prefix + '-resting.jpg');
  }
  function seikaLook() {
    var st = statusOf('seika');
    var mode = S.seikaMode;
    if (mode === 'auto') return (st === 'working' || st === 'meeting') ? 'working' : 'resting';
    return mode === 'working' ? 'working' : 'resting';
  }

  function applySeikaPreview() {
    var hero = seikaLook();
    var img = $('#seikaGif');
    if (img) {
      var src = hero === 'working' ? 'assets/seika-working.gif' : 'assets/seika-resting.gif';
      if (img.getAttribute('src') !== src) {
        var load = $('#gifLoad');
        if (load) load.classList.remove('off');
        img.src = src;
      }
      var badge = $('#gifBadge');
      if (badge) badge.textContent = hero === 'working' ? '🌙 일하는 세이카' : '🕯 쉬는 세이카';
      img.alt = '세이카 ' + (hero === 'working' ? '작업' : '휴식') + ' 모션';
    }
    if (S.map) S.map.setSeikaMode(S.seikaMode); renderRail();
    renderSeikaCard();
  }

  function updateModalLive() {
    var el = $('.modal'); if (!el) return;
    var id = S.focusId;
    var st = statusOf(id), s = STATUS[st];
    var pill = $('#mdlStatus', el);
    if (pill) {
      pill.innerHTML = '<i style="background:' + s.color + '"></i>' + s.label;
      pill.style.color = s.color;
      pill.style.borderColor = s.color + '55';
    }
    var t = $('#mdlTask', el); if (t) t.textContent = taskOf(id);
    var r = $('#mdlRoom', el);
    var a = live(id);
    if (r) r.textContent = (ROOMS[normRoom(a.room)] || '라운지') + ' · ' + (a.updatedAt ? ago(a.updatedAt) : '기록 없음');
    if (id === 'seika') applySeikaPreview();
  }

  /* =========================================================
     음악
     ========================================================= */
  var audio = null;
  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = 'none';
    audio.volume = 0.3;
    audio.addEventListener('ended', function () {
      S.idx = (S.idx + 1) % TRACKS.length;
      if (S.music) { audio.src = TRACKS[S.idx]; audio.play().catch(function () {}); }
    });
    return audio;
  }
  function toggleMusic() { S.music ? stopMusic() : startMusic(); }
  function startMusic() {
    var a = ensureAudio();
    S.music = true;
    if (!a.src) a.src = TRACKS[S.idx];
    a.play().catch(function () { toast('음악을 재생할 수 없어요'); S.music = false; syncChips(); });
    syncChips();
    toast('라운지 음악을 켰어요');
  }
  function stopMusic() {
    S.music = false;
    if (audio) audio.pause();
    syncChips();
  }

  /* =========================================================
     안내
     ========================================================= */
  function openInfo() {
    if ($('.modal')) return;
    var el = document.createElement('div');
    el.className = 'modal';
    el.innerHTML = [
      '<div class="sheet" role="dialog" aria-modal="true" aria-label="안내">',
      '<button type="button" class="x" aria-label="닫기">✕</button>',
      '<h2>비밀 라운지</h2><p class="sub">STUDY NOTES · PRIVATE</p>',
      '<h3>잠금</h3><p>첫 화면은 PIN 4자리로 잠겨 있습니다. 오른쪽 위 <b>즉시 잠금</b>을 누르면 언제든 바로 잠기고, 잠긴 동안 지도·상태·채팅·메모가 화면에서 모두 사라집니다.</p>',
      '<h3>오피스 맵</h3><p>6인 비서의 실시간 상태(/agents)를 8초마다 읽어 지도 위 모습·이름표·말풍선에 반영합니다. 비서를 누르면 상세 카드가 열립니다.</p>',
      '<h3>대화</h3><p>회의실·작업실 탭에서 남긴 글은 기존 합동 비서실과 같은 형식으로 공용 DB(/messages)에 올라갑니다. 읽기는 공용 DB, 비밀메모는 이 브라우저에만 저장됩니다.</p>',
      '<h3>음악</h3><p>Airport Lounge, Cool Vibes — Kevin MacLeod (incompetech.com), CC BY 4.0.</p>',
      '<h3>알아두실 점</h3><p>이 페이지는 링크를 아는 사람이면 열 수 있는 공개 주소입니다. PIN은 화면 잠금이지 암호화가 아니므로 링크는 가까운 사람에게만 공유해 주세요.</p>',
      '</div>'
    ].join('\n');
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el || e.target.classList.contains('x')) el.remove();
    });
  }

  /* ---------------- 시작 ---------------- */
  renderDots();
})();
