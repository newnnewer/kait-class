/* KAIT-PLAY — 교사 화면 (로그인 · 공식전 만들기 · 팀 현황 · 시작/일시정지/종료 · 지난 기록) */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var AV = window.CGAvatar;
  var store = {
    get: function (k) { try { return localStorage.getItem('kp.' + k); } catch (e) { return null; } },
    set: function (k, v) { try { if (v == null) localStorage.removeItem('kp.' + k); else localStorage.setItem('kp.' + k, v); } catch (e) { /* 저장 못 해도 된다 */ } }
  };
  // 1.2.1 교사 브라우저 아이디 — 체험 서버에서 이 브라우저가 만든(또는 코드로 연) 공식전을 알아보는 데 씀
  var TID = store.get('tid');
  if (!TID || !/^[A-Za-z0-9_-]{8,64}$/.test(TID)) {
    TID = 't';
    for (var ti = 0; ti < 23; ti++) TID += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36));
    store.set('tid', TID);
  }
  var BASE = location.pathname.replace(/\/teacher\/?$/, '');
  var socket = io({ path: BASE + '/socket.io', transports: ['polling', 'websocket'] });

  var TAG_ORDER = ['출력', '입력', '변수', '연산자', '조건문', '반복문', '리스트', '함수'];
  var OPTIONS = null, BANK_TAGS = { normal: [], boss: [] };
  var allowRooms = true;
  var classes = [];
  // 0.14.0: 팀 이름 (컴퓨터과학자) — 없으면 'N팀'
  var TEAMS = window.CGTeams;
  function tl(no, names) { return TEAMS.label(names || (cur && cur.names), no); }
  var cur = null;       // 보고 있는 공식전 (서버가 보낸 교사용 정보)
  var standings = [];
  var clockBase = 0;    // 남은 시간을 받은 시각
  var current = 'loading';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function avatarSpan(kind, color) { var s = el('span', 'av'); s.innerHTML = AV.svg(kind, color); return s; }
  function show(name) {
    current = name;
    ['loading', 'login', 'home', 'class'].forEach(function (s) { $('screen-' + s).hidden = s !== name; });
  }
  function toast(text, kind) {
    var t = $('page-toast');
    t.textContent = text;
    t.className = 'toast page-toast show ' + (kind || '');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.className = 'toast page-toast'; }, 3000);
  }
  function mmss(ms) {
    var t = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(t / 60), s = t % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  // 관리자 요청 — 로그인이 풀렸으면 로그인 화면으로
  function call(ev, msg, done) {
    socket.emit(ev, msg || {}, function (res) {
      if (res && res.auth === false) { store.set('admin', null); show('login'); return; }
      if (done) done(res || { ok: false, error: '응답이 없어요' });
    });
  }

  // ── 연결 · 로그인 ──
  socket.on('connect', function () {
    $('overlay-offline').hidden = true;
    var key = store.get('admin');
    if (!key) { show('login'); return; }
    socket.emit('admin:hello', { key: key, tid: TID }, function (res) {
      if (!res || !res.ok) { store.set('admin', null); show('login'); return; }
      loggedIn(res);
    });
  });
  socket.on('disconnect', function () { setTimeout(function () { if (!socket.connected) $('overlay-offline').hidden = false; }, 1500); });

  $('login-form').onsubmit = function (e) {
    e.preventDefault();
    $('btn-login').disabled = true;
    socket.emit('admin:login', { password: $('login-pw').value, tid: TID }, function (res) {
      $('btn-login').disabled = false;
      if (!res || !res.ok) { $('login-error').textContent = (res && res.error) || '로그인하지 못했어요'; return; }
      $('login-pw').value = '';
      $('login-error').textContent = '';
      store.set('admin', res.key);
      loggedIn(res);
    });
  };

  var pwSource = 'env';
  var DEMO = false;
  function loggedIn(res) {
    showVersion(res.version);
    OPTIONS = res.options; BANK_TAGS = res.bankTags || BANK_TAGS;
    pwSource = res.pwSource || pwSource;
    DEMO = !!res.demo;
    $('demo-pill').hidden = !DEMO;
    $('btn-pw').hidden = DEMO;                  // 체험 서버: 비밀번호 바꾸기 없음
    $('home-rooms').disabled = DEMO;            // 1.2.1 체험 서버: 자유 플레이는 늘 켜짐 (잠금)
    if (DEMO) $('home-rooms-note').textContent = '체험 서버에서는 늘 켜져 있어요 (여러 선생님이 함께 써요)';
    allowRooms = res.allowRooms !== false;
    classes = res.classes || [];
    // 새로고침 전에 보던 공식전으로 돌아간다
    var last = store.get('class');
    if (last && classes.some(function (c) { return c.code === last; })) { openClass(last); return; }
    showHome();
  }

  $('btn-logout').onclick = function () {
    call('admin:logout', {}, function () { store.set('admin', null); store.set('class', null); statsKey = null; statsStore.set(null); show('login'); });
  };

  // ── 1.2.0 버전 표시: 맨 아래 줄 'KAIT-PLAY v1.1' (KAIT-CLASS 꼬리말처럼 앞 두 자리, 마우스를 올리면 전체) ──
  function showVersion(v) {
    if (!v) return;
    var short = String(v).split('.').slice(0, 2).join('.');
    Array.prototype.forEach.call(document.querySelectorAll('.kp-ver'), function (e) { e.textContent = 'KAIT-PLAY v' + short; e.title = 'v' + v; });
  }
  try { fetch(BASE + '/healthz', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { showVersion(j && j.version); }).catch(function () {}); } catch (e) { /* 로그인하면 다시 받음 */ }

  // ── 1.2.0 이용 통계 — 통계 비밀번호가 없으면 교사 로그인만으로, 있으면 한 번 더 (열쇠는 이 탭에만 — 탭을 닫으면 다시 넣기)
  //    체험 서버는 통계 비밀번호가 없으면 열리지 않음 (서버가 정함) ──
  var statsStore = {
    get: function () { try { return sessionStorage.getItem('kp.stats'); } catch (e) { return null; } },
    set: function (v) { try { if (v == null) sessionStorage.removeItem('kp.stats'); else sessionStorage.setItem('kp.stats', v); } catch (e) { /* 저장 못 해도 된다 */ } }
  };
  var statsKey = statsStore.get();
  var statsDays = 7, statsFrom = '', statsTo = '', statsChart = 'plays', statsData = null;
  var statsLocked = false, statsCanRemove = true;
  var KIND_NAME = { 'rush-coop': '블록 러시 · 협동', 'rush-teams': '블록 러시 · 팀 대전', flip: '플립 배틀' };
  var REASON_NAME = { clear: '클리어', time: '게임 시간 끝', stop: '선생님이 끝냄', out: '모두 기권 · 나감', idle: '방치로 끝남', empty: '모두 나감', forfeit: '기권' };
  var PLACE_NAME = { 'class': '공식전', room: '자유 플레이' };
  function statsMode(m) { // lock · none · body
    $('st-lock').hidden = m !== 'lock';
    $('st-none').hidden = m !== 'none';
    $('st-body').hidden = m !== 'body';
    ['st-days', 'btn-st-reload', 'btn-st-down', 'btn-st-pw'].forEach(function (id) { $(id).hidden = m !== 'body'; });
    $('btn-st-lock').hidden = m !== 'body' || !statsLocked; // 통계 닫기: 통계 비밀번호가 있을 때만
    $('st-custom').hidden = m !== 'body' || statsDays !== -1;
    if (m !== 'body') $('st-range').textContent = '';
    if (m === 'lock') setTimeout(function () { $('st-pw').focus(); }, 0);
  }
  function statsParams(extra) {
    var p = statsDays === -1 && statsFrom && statsTo ? { from: statsFrom, to: statsTo } : { days: statsDays === -1 ? 7 : statsDays };
    p.key = statsKey;
    return p;
  }
  function statsFail(res) {
    if (res.locked != null) statsLocked = !!res.locked;
    if (res.none) { statsMode('none'); return true; }
    if (res.statsAuth === false) { statsKey = null; statsStore.set(null); statsMode('lock'); return true; }
    return false;
  }
  function loadStats() {
    call('stats:get', statsParams(), function (res) {
      if (statsFail(res)) return;
      if (!res.ok) { toast(res.error || '불러오지 못했어요', 'warn'); return; }
      statsData = res;
      statsLocked = !!res.locked;
      statsCanRemove = res.canRemove !== false;
      statsMode('body');
      renderStats();
      loadRankAdmin();
    });
  }
  // 1.3.0 타자 속도 랭킹 관리 (통계 탭 안): 기록 하나 지우기(두 번 누름) · 이 기간 모두 지우기
  var rkPeriod = 'day';
  function drawRankAdmin(res) {
    var box = $('rk-admin');
    box.innerHTML = '';
    if (!res || !res.top) return;
    if (!res.top.length) { box.appendChild(el('p', 'muted small', '이 기간에는 기록이 없어요')); return; }
    var tb = el('table', 'st-table');
    res.top.forEach(function (x) {
      var tr = el('tr'), d = new Date(x.at);
      tr.appendChild(el('td', null, x.rank + '위'));
      tr.appendChild(el('td', null, x.nick));
      tr.appendChild(el('td', null, x.speed + '타/분'));
      tr.appendChild(el('td', null, x.blocks + '블록'));
      tr.appendChild(el('td', null, x.mode === 'class' ? '공식전' : '자유 플레이'));
      tr.appendChild(el('td', null, (d.getMonth() + 1) + '/' + d.getDate() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2)));
      var td = el('td'), b = el('button', 'btn small ghost-btn', '지우기');
      b.type = 'button';
      b.onclick = function () {
        if (!b._armed) { b._armed = true; b.textContent = '정말 지우기?'; setTimeout(function () { b._armed = false; b.textContent = '지우기'; }, 3000); return; }
        var p = statsParams(); p.period = rkPeriod; p.id = x.id;
        call('rank:remove', p, function (r) { if (!statsFail(r)) drawRankAdmin(r); });
      };
      td.appendChild(b); tr.appendChild(td);
      tb.appendChild(tr);
    });
    box.appendChild(tb);
  }
  function loadRankAdmin() {
    var p = statsParams(); p.period = rkPeriod;
    call('rank:list', p, function (r) { if (!statsFail(r)) drawRankAdmin(r); });
  }
  [].slice.call($('rk-days').children).forEach(function (b) {
    b.onclick = function () {
      rkPeriod = b.getAttribute('data-p');
      [].slice.call($('rk-days').children).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      loadRankAdmin();
    };
  });
  $('st-lock').onsubmit = function (e) {
    e.preventDefault();
    $('btn-st-open').disabled = true;
    call('stats:login', { password: $('st-pw').value }, function (res) {
      $('btn-st-open').disabled = false;
      if (res.none) { statsMode('none'); return; }
      if (!res.ok) { $('st-error').textContent = res.error || '열지 못했어요'; return; }
      $('st-pw').value = '';
      $('st-error').textContent = '';
      statsKey = res.key || null; statsStore.set(statsKey);
      loadStats();
    });
  };
  $('btn-st-retry').onclick = loadStats;
  $('btn-st-reload').onclick = loadStats;
  $('btn-st-lock').onclick = function () {
    var k = statsKey;
    statsKey = null; statsStore.set(null);
    statsMode('lock');
    if (k) call('stats:logout', { key: k });
  };
  Array.prototype.forEach.call(document.querySelectorAll('#st-days button'), function (b) {
    b.onclick = function () {
      statsDays = Number(b.getAttribute('data-days'));
      Array.prototype.forEach.call(document.querySelectorAll('#st-days button'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (statsDays === -1) { // 직접: 지금 보던 기간을 처음 값으로, 날짜를 고르고 [보기]
        var today = statsData ? statsData.to : '';
        $('st-from').value = statsFrom || (statsData ? statsData.from : '');
        $('st-to').value = statsTo || today;
        $('st-from').max = today; $('st-to').max = today;
        if (statsData && statsData.first) { $('st-from').min = statsData.first; $('st-to').min = statsData.first; }
        $('st-custom').hidden = false;
        $('st-from').focus();
        if (statsFrom && statsTo) loadStats();
        return;
      }
      loadStats();
    };
  });
  $('st-custom').onsubmit = function (e) {
    e.preventDefault();
    var a = $('st-from').value, b = $('st-to').value;
    if (!a || !b) return;
    if (a > b) { var t = a; a = b; b = t; $('st-from').value = a; $('st-to').value = b; }
    statsFrom = a; statsTo = b;
    loadStats();
  };

  // 내려받기 — 지금 보는 기간의 게임 기록 (한 판에 한 줄, 엑셀에서 한글이 깨지지 않게 UTF-8 BOM)
  function csvCell(v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function ymdhm(t) { var d = new Date(t); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  $('btn-st-down').onclick = function () {
    $('btn-st-down').disabled = true;
    call('stats:export', statsParams(), function (res) {
      $('btn-st-down').disabled = false;
      if (statsFail(res)) return;
      if (!res.ok) { toast(res.error || '내려받지 못했어요', 'warn'); return; }
      var lines = [['끝난 시각', '어디서', '게임', '팀 수', '사람', '비트', '게임 시간(분)', '보스 방식', '아이템', '걸린 시간(초)', '끝난 방식']];
      res.rows.forEach(function (g) {
        lines.push([
          ymdhm(g.at), PLACE_NAME[g.place] || g.place,
          g.game === 'flip' ? '플립 배틀' : g.mode === 'coop' ? '블록 러시 · 협동' : '블록 러시 · 팀 대전',
          g.teams || '', g.humans, g.bots, g.limitMin || '',
          g.game === 'flip' ? '' : ({ quiz: '문제 풀이', typing: '타이핑', none: '없음' }[g.bossMode] || g.bossMode),
          g.game === 'flip' ? (g.items ? '아이템 블록' : '없음') : (g.items ? '있음' : '없음'),
          Math.round(g.ms / 1000), REASON_NAME[g.reason] || g.reason
        ]);
      });
      var text = '﻿' + lines.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      a.download = 'KAIT-PLAY-게임기록_' + res.from + (res.to !== res.from ? '~' + res.to : '') + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      toast(res.rows.length + '판을 내려받았어요');
    });
  };

  // 통계 비밀번호 — 있으면 바꾸기 · 없애기(체험 서버 말고), 없으면 안내만 (처음 만들기는 서버 명령으로만)
  function openStatsPw() {
    ['st-pw-old', 'st-pw-new', 'st-pw-new2'].forEach(function (id) { $(id).value = ''; });
    $('st-pw-error').textContent = '';
    $('st-pw-on').hidden = !statsLocked;
    $('st-pw-off').hidden = statsLocked;
    $('btn-st-pw-save').hidden = !statsLocked;
    $('btn-st-pw-remove').hidden = !statsLocked || !statsCanRemove;
    resetRemove();
    $('st-pw-dialog').hidden = false;
    if (statsLocked) setTimeout(function () { $('st-pw-old').focus(); }, 30);
  }
  $('btn-st-pw').onclick = openStatsPw;
  $('btn-st-pw-cancel').onclick = function () { $('st-pw-dialog').hidden = true; };
  $('st-pw-form').onsubmit = function (e) {
    e.preventDefault();
    if (!statsLocked) return;
    var old = $('st-pw-old').value, nw = $('st-pw-new').value;
    if (!old) { $('st-pw-error').textContent = '지금 통계 비밀번호를 넣어 주세요'; return; }
    if (nw.length < 6) { $('st-pw-error').textContent = '새 비밀번호는 6자 이상이어야 해요'; return; }
    if (nw !== $('st-pw-new2').value) { $('st-pw-error').textContent = '새 비밀번호 두 개가 서로 달라요'; return; }
    $('btn-st-pw-save').disabled = true;
    call('stats:password', { old: old, new: nw }, function (res) {
      $('btn-st-pw-save').disabled = false;
      if (!res.ok) { $('st-pw-error').textContent = res.error || '바꾸지 못했어요'; return; }
      statsKey = res.key; statsStore.set(res.key);
      $('st-pw-dialog').hidden = true;
      toast('통계 비밀번호를 바꿨어요');
      loadStats();
    });
  };
  // 없애기는 두 번 눌러야 (지금 비밀번호 칸을 채운 뒤)
  var removeArmed = 0;
  function resetRemove() { removeArmed = 0; $('btn-st-pw-remove').classList.remove('armed'); $('btn-st-pw-remove').textContent = '비밀번호 없애기'; }
  $('btn-st-pw-remove').onclick = function () {
    var old = $('st-pw-old').value;
    if (!old) { $('st-pw-error').textContent = '없애려면 지금 통계 비밀번호를 넣어 주세요'; $('st-pw-old').focus(); return; }
    if (Date.now() - removeArmed > 4000) {
      removeArmed = Date.now();
      $('btn-st-pw-remove').classList.add('armed');
      $('btn-st-pw-remove').textContent = '한 번 더 누르면 없애요';
      $('st-pw-error').textContent = '없애면 교사 비밀번호만으로 통계가 열려요';
      setTimeout(function () { if (removeArmed && Date.now() - removeArmed >= 4000) resetRemove(); }, 4100);
      return;
    }
    call('stats:remove', { password: old }, function (res) {
      resetRemove();
      if (!res.ok) { $('st-pw-error').textContent = res.error || '없애지 못했어요'; return; }
      statsKey = null; statsStore.set(null);
      $('st-pw-dialog').hidden = true;
      toast('통계 비밀번호를 없앴어요 — 이제 교사 로그인만으로 열려요');
      loadStats();
    });
  };
  Array.prototype.forEach.call(document.querySelectorAll('#st-chart-kind button'), function (b) {
    b.onclick = function () {
      statsChart = b.getAttribute('data-kind');
      Array.prototype.forEach.call(document.querySelectorAll('#st-chart-kind button'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (statsData) renderChart(statsData);
    };
  });
  function fmtDay(d, y) { return (y ? d.slice(0, 4) + '년 ' : '') + Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일'; }
  function nf(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function renderStats() {
    var r = statsData;
    var yrs = r.from.slice(0, 4) !== r.to.slice(0, 4); // 해가 넘어가면 연도도
    $('st-range').textContent = r.from === r.to ? fmtDay(r.to) : fmtDay(r.from, yrs) + ' ~ ' + fmtDay(r.to, yrs) + (r.days === 0 ? ' (기록 시작부터)' : '');
    // 지금
    var live = $('st-live');
    live.innerHTML = '';
    live.appendChild(el('span', 'st-live-dot'));
    live.appendChild(el('b', null, '지금'));
    [['접속', r.live.players + '명'], ['자유 플레이 방', r.live.rooms + '개'], ['열린 공식전', r.live.classes + '개'], ['진행 중인 게임', r.live.playing + '판']].forEach(function (x) {
      var s = el('span', 'st-live-item'); s.appendChild(document.createTextNode(x[0] + ' ')); s.appendChild(el('b', null, x[1])); live.appendChild(s);
    });
    // 숫자 카드
    var k = $('st-kpis');
    k.innerHTML = '';
    var s = r.sum;
    [
      ['게임', nf(s.plays) + '판', '공식전 ' + nf(s.classPlays) + ' · 자유 플레이 ' + nf(s.roomPlays)],
      ['플레이한 인원', nf(s.people) + '명', '한 판 평균 ' + s.avgPeople + '명 (여러 판 하면 판마다 셈)'],
      ['입장한 사람', nf(s.visitors) + '명', '이 기간에 들어온 브라우저 수'],
      ['게임한 시간', s.minutes >= 60 ? Math.floor(s.minutes / 60) + '시간 ' + (s.minutes % 60) + '분' : s.minutes + '분', '판마다 실제로 걸린 시간의 합']
    ].forEach(function (x) {
      var c = el('div', 'st-kpi');
      c.appendChild(el('span', 'st-kpi-label', x[0]));
      c.appendChild(el('b', 'st-kpi-num', x[1]));
      c.appendChild(el('span', 'st-kpi-sub', x[2]));
      k.appendChild(c);
    });
    renderChart(r);
    // 게임 종류 · 끝난 방식 (가로 막대)
    function hbars(box, rows, stacked) {
      box.innerHTML = '';
      var max = Math.max.apply(null, [1].concat(rows.map(function (x) { return x.total; })));
      if (!rows.some(function (x) { return x.total; })) { box.appendChild(el('p', 'muted small', '이 기간에 끝난 게임이 없어요')); return; }
      rows.forEach(function (x) {
        var row = el('div', 'st-hrow');
        row.appendChild(el('span', 'st-hname', x.name));
        var bar = el('span', 'st-hbar');
        if (stacked) {
          ['class', 'room'].forEach(function (pl) { if (x[pl]) { var seg = el('i', 'st-seg ' + pl); seg.style.width = (x[pl] / max * 100) + '%'; seg.title = PLACE_NAME[pl] + ' ' + x[pl] + '판'; bar.appendChild(seg); } });
        } else { var seg = el('i', 'st-seg one'); seg.style.width = (x.total / max * 100) + '%'; bar.appendChild(seg); }
        row.appendChild(bar);
        row.appendChild(el('b', 'st-hnum', x.total + '판'));
        box.appendChild(row);
      });
    }
    hbars($('st-kinds'), ['rush-coop', 'rush-teams', 'flip'].map(function (key) {
      var v = r.kinds[key] || { 'class': 0, room: 0 };
      return { name: KIND_NAME[key], 'class': v['class'], room: v.room, total: v['class'] + v.room };
    }), true);
    hbars($('st-reasons'), Object.keys(r.reasons).sort(function (a, b) { return r.reasons[b] - r.reasons[a]; }).map(function (key) {
      return { name: REASON_NAME[key] || key, total: r.reasons[key] };
    }), false);
    // 최근 게임
    var rb = $('st-recent');
    rb.innerHTML = '';
    if (!r.recent.length) { rb.appendChild(el('p', 'muted small', '이 기간에 끝난 게임이 없어요')); return; }
    var table = el('table', 'rec-table');
    var head = el('tr');
    ['끝난 시각', '어디서', '게임', '인원', '설정', '걸린 시간', '끝난 방식'].forEach(function (h) { head.appendChild(el('th', null, h)); });
    var thead = el('thead'); thead.appendChild(head); table.appendChild(thead);
    var tb = el('tbody');
    r.recent.forEach(function (g) {
      var tr = el('tr');
      var d = new Date(g.at);
      tr.appendChild(el('td', 'nowrap', (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')));
      tr.appendChild(el('td', 'nowrap', PLACE_NAME[g.place] || g.place));
      tr.appendChild(el('td', 'nowrap', g.game === 'flip' ? '플립 배틀' : g.mode === 'coop' ? '블록 러시 · 협동' : '블록 러시 · ' + g.teams + '팀'));
      tr.appendChild(el('td', 'nowrap', g.humans + '명' + (g.bots ? ' + 비트 ' + g.bots : '')));
      var set = [g.limitMin ? g.limitMin + '분' : ''];
      if (g.game === 'flip') set.push(g.items ? '아이템 블록' : '아이템 없음');
      else set.push({ quiz: '보스 문제 풀이', typing: '보스 타이핑', none: '보스 없음' }[g.bossMode] || '');
      tr.appendChild(el('td', 'nowrap muted', set.filter(Boolean).join(' · ')));
      tr.appendChild(el('td', 'nowrap', mmss(g.ms)));
      tr.appendChild(el('td', 'nowrap', REASON_NAME[g.reason] || g.reason));
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    rb.appendChild(table);
  }
  // 막대 그래프 — 게임 수(공식전 · 자유 플레이 쌓기) / 입장한 사람
  function renderChart(r) {
    var visitors = statsChart === 'visitors';
    var box = $('st-chart');
    box.innerHTML = '';
    var legend = $('st-legend');
    legend.innerHTML = '';
    $('st-chart-title').textContent = (r.unit === 'hour' ? '시간별 ' : r.unit === 'month' ? '달별 ' : '날짜별 ') + (visitors ? '입장한 사람' : '게임 수');
    if (visitors && r.unit === 'hour') { box.appendChild(el('p', 'muted small st-chart-empty', '입장한 사람은 날짜 단위로만 세요 — 이틀 이상 기간에서 보세요 (이날 ' + nf(r.sum.visitors) + '명)')); return; }
    if (!visitors) ['class', 'room'].forEach(function (pl) { var l = el('span', 'st-key'); l.appendChild(el('i', 'st-seg ' + pl)); l.appendChild(document.createTextNode(PLACE_NAME[pl])); legend.appendChild(l); });
    var val = function (b) { return visitors ? b.visitors : b['class'] + b.room; };
    var max = Math.max.apply(null, [0].concat(r.chart.map(val)));
    var top = max <= 4 ? 4 : Math.ceil(max / 4) * 4; // 눈금이 정수로 떨어지게
    var grid = el('div', 'st-grid');
    for (var i = 4; i >= 0; i--) { var gl = el('div', 'st-gl'); gl.appendChild(el('span', null, nf(top * i / 4))); grid.appendChild(gl); }
    box.appendChild(grid);
    var bars = el('div', 'st-bars');
    var many = r.chart.length > 16;
    r.chart.forEach(function (b, idx) {
      var col = el('div', 'st-col');
      var stack = el('div', 'st-stack');
      var total = val(b);
      if (visitors) { if (b.visitors) { var v = el('i', 'st-seg one'); v.style.height = (b.visitors / top * 100) + '%'; stack.appendChild(v); } }
      else ['room', 'class'].forEach(function (pl) { if (b[pl]) { var seg = el('i', 'st-seg ' + pl); seg.style.height = (b[pl] / top * 100) + '%'; stack.appendChild(seg); } });
      if (total) { var n = el('span', 'st-val', nf(total)); n.style.bottom = (total / top * 100) + '%'; stack.appendChild(n); }
      col.title = b.label + ' · ' + (visitors ? '입장 ' + b.visitors + '명' : '공식전 ' + b['class'] + ' · 자유 플레이 ' + b.room);
      col.appendChild(stack);
      var showLabel = !many || idx % Math.ceil(r.chart.length / 12) === 0 || idx === r.chart.length - 1;
      col.appendChild(el('span', 'st-x', showLabel ? b.label : ''));
      bars.appendChild(col);
    });
    box.appendChild(bars);
  }

  // ── 목록 · 기록 ──
  var tab = 'classes';
  Array.prototype.forEach.call(document.querySelectorAll('#home-tabs button'), function (b) {
    b.onclick = function () { tab = b.getAttribute('data-tab'); renderHome(); if (tab === 'records') loadRecords(); if (tab === 'bank') loadBank(); if (tab === 'stats') loadStats(); };
  });

  function loadList() {
    call('admin:list', {}, function (res) { if (res.ok) { classes = res.classes; allowRooms = res.allowRooms !== false; pwSource = res.pwSource || pwSource; renderHome(); } });
  }
  function showHome() {
    cur = null;
    store.set('class', null);
    show('home');
    codeAsk = false;
    loadList();
    renderHome();
  }
  // 1.2.1 열려 있는 공식전 목록 자동 갱신 — 공식전 탭을 보고 있을 때만 10초마다 (다른 탭 · 코드를 넣는 중이면 쉼)
  function listVisible() { return current === 'home' && tab === 'classes' && !document.hidden; }
  setInterval(function () { if (listVisible() && !codeAsk && socket.connected) loadList(); }, 10000);
  document.addEventListener('visibilitychange', function () { if (listVisible() && !codeAsk) loadList(); });

  // 1.2.1 쉬는 시간 — 대기 중에 10분 넘게 아무 일이 없으면 카드에 표시 (3시간이 되면 저절로 닫힘)
  function idleText(ms) {
    var m = Math.floor((ms || 0) / 60000);
    if (m < 10) return '';
    var h = Math.floor(m / 60);
    return (h ? h + '시간 ' + (m % 60 ? (m % 60) + '분' : '') : m + '분').trim() + '째 사용 안 함';
  }
  var codeAsk = false; // 다른 선생님 공식전에 코드를 넣는 중

  function renderHome() {
    Array.prototype.forEach.call(document.querySelectorAll('#home-tabs button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-tab') === tab));
    });
    $('tab-classes').hidden = tab !== 'classes';
    $('tab-records').hidden = tab !== 'records';
    $('tab-bank').hidden = tab !== 'bank';
    $('tab-stats').hidden = tab !== 'stats';
    $('home-rooms').setAttribute('aria-pressed', String(allowRooms));
    $('pw-warn').hidden = DEMO || pwSource !== 'env';
    var box = $('class-list');
    box.innerHTML = '';
    codeAsk = false;
    if (!classes.length) {
      var e = el('div', 'empty');
      e.appendChild(el('b', null, '열려 있는 공식전이 없어요'));
      e.appendChild(el('span', null, '새 공식전을 누르면 공식전 코드가 만들어져요'));
      box.appendChild(e);
      return;
    }
    var mine = classes.filter(function (c) { return c.mine !== false; });
    var others = classes.filter(function (c) { return c.mine === false; });
    mine.concat(others).forEach(function (c, i) {
      var other = c.mine === false;
      if (other && i === mine.length) box.appendChild(el('div', 'cc-others-head', '다른 선생님의 공식전 — 코드를 아는 공식전만 열 수 있어요'));
      var card = el('article', 'class-card' + (other ? ' other' : ''));
      card.appendChild(el('b', 'code-chip', other ? '••••' : c.code));
      var mid = el('div', 'cc-mid');
      mid.appendChild(el('b', null, c.phase === 'playing' ? '게임 진행 중' : '대기 중'));
      mid.appendChild(el('span', 'muted', '학생 ' + c.count + '명 · ' + c.teams + '팀 · ' + c.tags.join(' · ')));
      var idle = idleText(c.idleMs);
      if (idle) {
        var ib = el('span', 'cc-idle', idle);
        ib.title = '대기 중에 3시간 동안 아무 일이 없으면 저절로 닫혀요';
        mid.appendChild(ib);
      }
      card.appendChild(mid);
      var b = el('button', 'join-btn', other ? '코드로 열기' : '열기');
      b.type = 'button';
      b.onclick = other ? function () { askCode(card, b); } : function () { openClass(c.code); };
      card.appendChild(b);
      box.appendChild(card);
    });
  }

  function roomsSwitch(btn) {
    btn.onclick = function () {
      call('admin:rooms', { allow: !allowRooms }, function (res) {
        if (!res.ok) return toast(res.error || '바꾸지 못했어요', 'warn');
        allowRooms = res.allowRooms;
        renderHome();
        if (cur) { cur.allowRooms = allowRooms; renderClass(); }
        toast(allowRooms ? '자유 플레이를 켰어요' : '자유 플레이를 껐어요');
      });
    };
  }
  roomsSwitch($('home-rooms'));

  var REASON = { clear: '모든 팀 클리어', time: '시간 종료', stop: '교사가 종료', forfeit: '기권' };
  // 0.16.0: 게임 이름 · 플립 배틀 팀 색 (1 빨강 · 2 파랑)
  var GAME_NAME = { rush: '블록 러시', flip: '플립 배틀' };
  var GAME_HELP = { rush: '팀마다 맵을 하나씩 받아 블록을 먼저 다 깨는 팀이 이겨요', flip: '빨강 · 파랑 두 팀이 맵 하나에서 상대 색 블록을 뒤집어요 · 끝났을 때 블록이 많은 팀 승' };
  var FLIP_COLORS = ['#FF4655', '#2F80FF'];
  function isFlip(s) { return !!s && s.game === 'flip'; }
  // 방해 기록: 공격 · 맞음 · 막음 (없으면 빈칸)
  function atkText(a) {
    if (!a || !(a.sent || a.got || a.blocked)) return '';
    return ' · 공격 ' + a.sent + ' · 맞음 ' + a.got + ' · 막음 ' + a.blocked;
  }
  function loadRecords() {
    var box = $('records');
    box.innerHTML = '<p class="muted">불러오는 중…</p>';
    call('admin:records', { n: 30 }, function (res) {
      box.innerHTML = '';
      if (!res.ok) { box.appendChild(el('p', 'error', res.error || '불러오지 못했어요')); return; }
      if (!res.games.length) { var e = el('div', 'empty'); e.appendChild(el('b', null, '아직 기록이 없어요')); e.appendChild(el('span', null, '공식전을 한 판 끝내면 여기에 남아요')); box.appendChild(e); return; }
      var table = el('table', 'rec-table');
      var head = el('tr');
      ['날짜', '공식전 코드', '태그', '팀별 결과 (블록 러시: 진행률 · 클리어 시간 / 플립 배틀: 블록 수)', '끝난 방식'].forEach(function (h) { head.appendChild(el('th', null, h)); });
      var thead = el('thead'); thead.appendChild(head); table.appendChild(thead);
      var tb = el('tbody');
      res.games.forEach(function (g) {
        var tr = el('tr');
        var d = new Date(g.startedAt);
        tr.appendChild(el('td', 'nowrap', (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')));
        tr.appendChild(el('td', 'mono', g.code));
        tr.appendChild(el('td', null, (g.settings.tags || []).join(' · ')));
        var td = el('td', 'rec-teams');
        if (g.result.game === 'flip') { // 0.16.0 플립 배틀: 게임 이름 · 이긴 팀 · 블록 수
          td.appendChild(el('span', 'rec-game flip', GAME_NAME.flip));
          (g.result.teams || []).forEach(function (t) {
            var chip = el('span', 'rec-chip flip t' + t.no + (t.win ? ' first' : ''));
            chip.appendChild(el('b', null, (t.win ? '승 ' : g.result.winner ? '' : '무 ') + tl(t.no, g.result.names || [])));
            chip.appendChild(document.createTextNode(' ' + t.blocks + '블록 · ' + t.members.length + '명' + (t.bots ? '(비트 ' + t.bots + ')' : '') + (t.out ? ' · 기권' : '')));
            td.appendChild(chip);
          });
          tr.appendChild(td);
          tr.appendChild(el('td', 'nowrap', REASON[g.reason] || g.reason));
          tb.appendChild(tr);
          return;
        }
        (g.result.teams || []).forEach(function (t) {
          var chip = el('span', 'rec-chip' + (t.rank === 1 ? ' first' : ''));
          chip.appendChild(el('b', null, t.rank + '위 ' + tl(t.no, g.result.names || [])));
          chip.appendChild(document.createTextNode(' ' + t.pct + '%' + (t.clear ? ' · ' + mmss(t.ms) : '') + ' · ' + t.members.length + '명' + (t.bots ? '(비트 ' + t.bots + ')' : '') + atkText(t.atk)));
          td.appendChild(chip);
        });
        tr.appendChild(td);
        tr.appendChild(el('td', 'nowrap', REASON[g.reason] || g.reason));
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      box.appendChild(table);
    });
  }

  // ── 문제 은행 (6단계) ──
  var bk = { list: [], kind: 'normal', tag: '', q: '', show: 150, editing: null, lastPreview: '' };
  function loadBank() {
    $('bk-list').innerHTML = '<p class="muted">불러오는 중…</p>';
    call('bank:list', {}, function (res) {
      if (!res.ok) { $('bk-list').innerHTML = ''; $('bk-list').appendChild(el('p', 'error', res.error || '불러오지 못했어요')); return; }
      bk.list = res.problems;
      // 방 만들기 · 교사 설정의 태그별 문제 수도 새로
      BANK_TAGS = { normal: bk.list.filter(function (p) { return p.kind === 'normal'; }).map(function (p) { return p.tags; }),
        boss: bk.list.filter(function (p) { return p.kind === 'boss'; }).map(function (p) { return p.tags; }) };
      renderBank();
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('#bk-kind button'), function (b) {
    b.onclick = function () { bk.kind = b.getAttribute('data-kind'); bk.show = 150; renderBank(); };
  });
  $('bk-q').addEventListener('input', function () { bk.q = this.value.trim().toLowerCase(); bk.show = 150; renderBank(); });
  $('btn-bk-more').onclick = function () { bk.show += 300; renderBank(); };

  function renderBank() {
    Array.prototype.forEach.call(document.querySelectorAll('#bk-kind button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-kind') === bk.kind));
    });
    var nN = 0, nB = 0;
    bk.list.forEach(function (p) { if (p.kind === 'boss') nB++; else nN++; });
    $('bk-count').textContent = '일반 ' + nN + '개 · 보스 ' + nB + '개';
    var ofKind = bk.list.filter(function (p) { return p.kind === bk.kind; });
    // 태그 거르기
    var tl = $('bk-tags');
    tl.innerHTML = '';
    [''].concat(TAG_ORDER).forEach(function (t) {
      var n = t ? ofKind.filter(function (p) { return p.tags.indexOf(t) >= 0; }).length : ofKind.length;
      var b = el('button', 'tag-btn', t || '전체');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(bk.tag === t));
      b.appendChild(el('small', null, String(n)));
      b.onclick = function () { bk.tag = t; bk.show = 150; renderBank(); };
      tl.appendChild(b);
    });
    var list = ofKind.filter(function (p) {
      if (bk.tag && p.tags.indexOf(bk.tag) < 0) return false;
      if (bk.q) return (p.code + ' ' + (p.title || '') + ' ' + (p.answers || []).join(' ')).toLowerCase().indexOf(bk.q) >= 0;
      return true;
    });
    var box = $('bk-list');
    box.innerHTML = '';
    if (!list.length) { var e = el('div', 'empty'); e.appendChild(el('b', null, '조건에 맞는 문제가 없어요')); box.appendChild(e); }
    list.slice(0, bk.show).forEach(function (p) {
      var row = el('button', 'bk-row' + (p.kind === 'boss' ? ' boss' : ''));
      row.type = 'button';
      row.setAttribute('aria-label', (p.title || p.code) + ' 고치기');
      if (p.kind === 'boss') {
        var head = el('span', 'bk-head');
        head.appendChild(el('b', null, p.title));
        head.appendChild(el('em', 'bk-type', p.code.indexOf('___') >= 0 ? '빈칸 채우기' : '출력 결과 맞히기'));
        row.appendChild(head);
        row.appendChild(el('code', 'bk-code-view', p.code));
        row.appendChild(el('span', 'bk-ans', '정답: ' + p.answers.join(' | ') + (p.input != null ? '   · 입력: ' + p.input : '')));
      } else {
        row.appendChild(el('code', 'bk-code-view', p.code));
      }
      var tg = el('span', 'tagline');
      p.tags.forEach(function (t) { tg.appendChild(el('span', null, '#' + t)); });
      row.appendChild(tg);
      row.onclick = function () { openEdit(p); };
      box.appendChild(row);
    });
    $('btn-bk-more').hidden = list.length <= bk.show;
    $('btn-bk-more').textContent = '더 보기 (' + (list.length - bk.show) + '개 남음)';
  }

  // 한 문제 고치기
  var editTags = [];
  function renderEditTags() {
    var box = $('bk-f-tags');
    box.innerHTML = '';
    TAG_ORDER.forEach(function (t) {
      var b = el('button', 'tag-btn', t);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(editTags.indexOf(t) >= 0));
      b.onclick = function () { var k = editTags.indexOf(t); if (k >= 0) editTags.splice(k, 1); else editTags.push(t); renderEditTags(); };
      box.appendChild(b);
    });
  }
  function fitCode() { var ta = $('bk-f-code'); ta.rows = Math.max(1, Math.min(14, ta.value.split('\n').length)); }
  $('bk-f-code').addEventListener('input', fitCode);
  function openEdit(p) {
    bk.editing = p;
    var boss = p.kind === 'boss';
    $('bk-edit').classList.toggle('is-boss', boss);
    $('bk-edit-title').textContent = boss ? '보스 문제 고치기' : '일반 문제 고치기';
    $('bk-f-code-label').textContent = boss ? '코드 (여러 줄, 들여쓰기 그대로)' : '코드 (한 줄)';
    $('bk-f-title').value = p.title || '';
    $('bk-f-code').value = p.code;
    $('bk-f-input').value = p.input == null ? '' : p.input;
    $('bk-f-answers').value = (p.answers || []).join(' | ');
    $('bk-try-in').value = '';
    $('bk-try-out').textContent = '';
    $('bk-edit-error').textContent = '';
    $('btn-bk-del').textContent = '이 문제 지우기';
    editTags = p.tags.slice();
    renderEditTags();
    fitCode();
    $('bk-edit').hidden = false;
    setTimeout(function () { $('bk-f-code').focus(); }, 30);
  }
  function editFields() {
    return { title: $('bk-f-title').value, code: $('bk-f-code').value, input: $('bk-f-input').value, answers: $('bk-f-answers').value,
      tags: TAG_ORDER.filter(function (t) { return editTags.indexOf(t) >= 0; }) };
  }
  $('btn-bk-cancel').onclick = function () { $('bk-edit').hidden = true; };
  $('bk-edit-form').onsubmit = function (e) {
    e.preventDefault();
    $('btn-bk-save').disabled = true;
    call('bank:update', { id: bk.editing.id, fields: editFields() }, function (res) {
      $('btn-bk-save').disabled = false;
      if (!res.ok) { $('bk-edit-error').textContent = res.error || '저장하지 못했어요'; return; }
      $('bk-edit').hidden = true;
      toast('저장했어요 — 다음 게임부터 나와요');
      loadBank();
    });
  };
  armed($('btn-bk-del'), '이 문제 지우기', '정말 지우기?', function () { // 1.1.0: 두 번째 문구가 빠져 있던 것
    call('bank:remove', { id: bk.editing.id }, function (res) {
      if (!res.ok) { $('bk-edit-error').textContent = res.error || '지우지 못했어요'; return; }
      $('bk-edit').hidden = true;
      toast('지웠어요');
      loadBank();
    });
  });
  function tryGrade() {
    var f = editFields();
    call('bank:try', { kind: bk.editing.kind, code: f.code, answers: f.answers, text: $('bk-try-in').value }, function (res) {
      var o = $('bk-try-out');
      o.textContent = res.ok ? (res.correct ? '정답으로 채점돼요' : '오답으로 채점돼요') : '';
      o.className = 'bk-try-out ' + (res.correct ? 'good' : 'bad');
    });
  }
  $('btn-bk-try').onclick = tryGrade;
  $('bk-try-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); tryGrade(); } });

  // 붙여넣기로 추가 · 내려받기 (글자가 많아 HTTP 로 보낸다)
  function adminFetch(url, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ 'X-Admin-Key': store.get('admin') || '' }, opts.headers || {});
    return fetch(BASE + url, opts).then(function (r) {
      if (r.status === 401) { store.set('admin', null); show('login'); throw new Error('login'); }
      return r;
    });
  }
  $('btn-bk-add').onclick = function () {
    $('bk-add').hidden = false;
    $('btn-bk-apply').disabled = true;
    setTimeout(function () { $('bk-add-text').focus(); }, 30);
  };
  $('btn-bk-add-cancel').onclick = function () { $('bk-add').hidden = true; };
  $('bk-add-text').addEventListener('input', function () { $('btn-bk-apply').disabled = true; });
  function showPreview(r, applied) {
    var box = $('bk-preview');
    box.innerHTML = '';
    var sum = el('div', 'bk-sum');
    [['새 문제', r.added, 'good'], ['태그만 더함', r.merged, ''], ['이미 있음', r.same, 'muted'], ['오류', r.errors.length, r.errors.length ? 'bad' : 'muted']].forEach(function (x) {
      var d = el('span', x[2]); d.appendChild(el('b', null, String(x[1]))); d.appendChild(document.createTextNode(' ' + x[0])); sum.appendChild(d);
    });
    box.appendChild(sum);
    if (applied) box.appendChild(el('p', 'bk-done', '추가했어요! 다음 게임부터 나와요.'));
    if (r.errors.length) {
      box.appendChild(el('h3', null, '확인할 곳'));
      var ul = el('ul', 'bk-errs');
      r.errors.slice(0, 30).forEach(function (m) { ul.appendChild(el('li', null, m)); });
      box.appendChild(ul);
    }
    if (r.newBoss.length) {
      box.appendChild(el('h3', null, '새 보스 문제'));
      var ub = el('ul');
      r.newBoss.forEach(function (b) { ub.appendChild(el('li', null, b.title + ' (' + (b.blank ? '빈칸' : '출력') + ') #' + b.tags.join(' #'))); });
      box.appendChild(ub);
    }
    if (r.newNormal.length) {
      box.appendChild(el('h3', null, '새 일반 문제'));
      var un = el('ul', 'mono-list');
      r.newNormal.forEach(function (n) { un.appendChild(el('li', null, n.code + '   #' + n.tags.join(' #'))); });
      box.appendChild(un);
    }
    if (r.mergedList.length) {
      box.appendChild(el('h3', null, '태그만 더하는 문제'));
      var um = el('ul', 'mono-list');
      r.mergedList.forEach(function (m) { um.appendChild(el('li', null, m.code + '   + #' + m.add.join(' #'))); });
      box.appendChild(um);
    }
  }
  $('btn-bk-preview').onclick = function () {
    var text = $('bk-add-text').value;
    if (!text.trim()) return;
    adminFetch('/admin/bank/add', { method: 'POST', body: text }).then(function (r) { return r.json(); }).then(function (r) {
      showPreview(r, false);
      bk.lastPreview = text;
      $('btn-bk-apply').disabled = !(r.added || r.merged);
    }).catch(function (e) { if (e.message !== 'login') toast('미리보기를 못 했어요', 'warn'); });
  };
  $('btn-bk-apply').onclick = function () {
    var text = $('bk-add-text').value;
    if (text !== bk.lastPreview) { $('btn-bk-apply').disabled = true; return; }
    $('btn-bk-apply').disabled = true;
    adminFetch('/admin/bank/add?apply=1', { method: 'POST', body: text }).then(function (r) { return r.json(); }).then(function (r) {
      showPreview(r, true);
      loadBank();
    }).catch(function (e) { if (e.message !== 'login') toast('추가하지 못했어요', 'warn'); });
  };
  $('btn-bk-export').onclick = function () {
    adminFetch('/admin/bank/export').then(function (r) { return r.text(); }).then(function (text) {
      var d = new Date();
      var name = 'bank-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.txt';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }).catch(function (e) { if (e.message !== 'login') toast('내려받지 못했어요', 'warn'); });
  };

  // ── 공식전 만들기 · 열기 ──
  function defaults() {
    function d(k, v) { return OPTIONS && OPTIONS[k] && OPTIONS[k].def != null ? OPTIONS[k].def : v; }
    return { botSpeed: 'normal', tags: ['출력', '입력', '변수'], teams: d('teams', 4), limitMin: d('limitMin', 3), occSec: d('occSec', 20), bossLimitSec: d('bossLimitSec', 30), bossEverySec: d('bossEverySec', 15), bossWaitSec: d('bossWaitSec', 8), bossMode: 'quiz', bossLineSec: d('bossLineSec', 7), penalty: true, blocks: 0, items: true };
  }
  $('btn-new-class').onclick = function () {
    var last = null;
    try { last = JSON.parse(store.get('lastSettings') || 'null'); } catch (e) { last = null; }
    $('btn-new-class').disabled = true;
    call('class:create', { settings: last || defaults() }, function (res) {
      $('btn-new-class').disabled = false;
      if (!res.ok) return toast(res.error || '만들지 못했어요', 'warn');
      enterClass(res.cls);
    });
  };

  // 1.2.1 체험 서버: 다른 선생님 공식전은 공식전 코드를 넣어야 열린다
  function askCode(card, btn) {
    if (codeAsk) return;
    codeAsk = true;
    var f = el('form', 'cc-code');
    var inp = document.createElement('input');
    inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = 4; inp.placeholder = '코드 4자리'; inp.autocomplete = 'off';
    inp.setAttribute('aria-label', '공식전 코드');
    var go = el('button', 'join-btn', '열기'); go.type = 'submit';
    var no = el('button', 'btn small ghost-btn', '취소'); no.type = 'button';
    f.appendChild(inp); f.appendChild(go); f.appendChild(no);
    btn.replaceWith(f);
    card.classList.add('asking');
    var mid = card.querySelector('.cc-mid');
    mid.innerHTML = '';
    mid.appendChild(el('span', 'cc-warn', '다른 선생님이 수업 중일 수 있어요. 내가 연 공식전이 맞는지 확인하고 코드를 넣으세요.'));
    inp.focus();
    function cancel() { codeAsk = false; renderHome(); }
    no.onclick = cancel;
    inp.onkeydown = function (e) { if (e.key === 'Escape') cancel(); };
    inp.oninput = function () { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); };
    f.onsubmit = function (e) {
      e.preventDefault();
      if (!/^\d{4}$/.test(inp.value)) { toast('공식전 코드 4자리를 넣어 주세요', 'warn'); inp.focus(); return; }
      go.disabled = true;
      call('class:watch', { code: inp.value }, function (res) {
        go.disabled = false;
        if (!res.ok) { toast(res.error || '열지 못했어요', 'warn'); inp.select(); return; }
        codeAsk = false;
        enterClass(res.cls);
      });
    };
  }

  function openClass(code) {
    call('class:watch', { code: code }, function (res) {
      if (!res.ok) { toast(res.error || '열지 못했어요', 'warn'); showHome(); return; }
      enterClass(res.cls);
    });
  }

  function enterClass(c) {
    cur = c;
    standings = c.standings || [];
    clockBase = Date.now();
    store.set('class', c.code);
    show('class');
    renderClass();
  }

  $('btn-back').onclick = function () { showHome(); };

  socket.on('teach', function (d) {
    if (!cur || d.code !== cur.code) return;
    cur = d;
    standings = d.standings || standings;
    clockBase = Date.now();
    renderClass();
  });
  socket.on('standings', function (st) { standings = st || []; if (cur) renderTeams(); });
  socket.on('teach:closed', function (m) {
    if (cur && m.code === cur.code) { toast(m.reason === 'idle' ? '오래 쓰지 않아 공식전이 닫혔어요' : '공식전을 끝냈어요'); showHome(); }
  });

  // ── 설정 ──
  function sets() { return cur.settings; }
  function countFor(tags) {
    function n(list) { return list.filter(function (ts) { return ts.some(function (t) { return tags.indexOf(t) >= 0; }); }).length; }
    return { normal: n(BANK_TAGS.normal), boss: n(BANK_TAGS.boss) };
  }
  var sendTimer = null;
  function changeSettings(fn) {
    if (!cur || cur.phase !== 'waiting') return;
    var s = JSON.parse(JSON.stringify(cur.settings));
    fn(s);
    cur.settings = s;
    renderSettings();
    clearTimeout(sendTimer);
    sendTimer = setTimeout(function () {
      if (!s.tags.length) { $('c-set-error').textContent = '태그를 하나 이상 고르세요'; return; }
      call('class:settings', { settings: s }, function (res) {
        $('c-set-error').textContent = res.ok ? '' : (res.error || '바꾸지 못했어요');
        if (res.ok) store.set('lastSettings', JSON.stringify(s));
      });
    }, 250);
  }

  function seg(id, list, value, unit, onPick, disabled) {
    var box = $(id);
    box.innerHTML = '';
    list.forEach(function (v) {
      var b = el('button', 'ss-opt', v + unit); // 1.1.0: 하나만 고르는 것은 스위치 모양 (.seg-switch)
      b.type = 'button';
      b.disabled = disabled;
      b.setAttribute('aria-pressed', String(v === value));
      b.onclick = function () { changeSettings(function (s) { onPick(s, v); }); };
      box.appendChild(b);
    });
  }

  function renderSettings() {
    var s = sets(), o = OPTIONS || {}, lock = cur.phase !== 'waiting';
    var flip = isFlip(s);
    $('c-settings').classList.toggle('locked', lock);
    $('c-set-note').textContent = lock ? '게임 중에는 바꿀 수 없어요' : '';
    // 0.16.0: 게임 고르기 — 블록 러시 / 플립 배틀
    var gs = $('c-game');
    gs.innerHTML = '';
    ['rush', 'flip'].forEach(function (v) {
      var b = el('button', 'ss-opt', GAME_NAME[v]);
      b.type = 'button';
      b.disabled = lock;
      b.setAttribute('aria-pressed', String(v === (s.game || 'rush')));
      b.onclick = function () { changeSettings(function (x) { setGame(x, v); }); };
      gs.appendChild(b);
    });
    $('c-gamehelp').textContent = GAME_HELP[flip ? 'flip' : 'rush'];
    [].forEach.call(document.querySelectorAll('#c-settings .rush-only'), function (x) { x.hidden = flip; });
    [].forEach.call(document.querySelectorAll('#c-settings .flip-only'), function (x) { x.hidden = !flip; }); // 1.1.0
    $('c-teams-field').hidden = flip;
    $('c-teams-flip').hidden = !flip;
    $('c-blk-title').textContent = flip ? '블록 수 (두 팀이 함께 쓰는 맵)' : '블록 수 (팀마다 같음)';
    var tl = $('c-tags');
    tl.innerHTML = '';
    TAG_ORDER.forEach(function (t) {
      var c = countFor([t]);
      var b = el('button', 'tag-btn', t);
      b.type = 'button';
      b.disabled = lock;
      b.setAttribute('aria-pressed', String(s.tags.indexOf(t) >= 0));
      b.appendChild(el('small', null, c.normal + '·' + c.boss));
      b.onclick = function () {
        changeSettings(function (x) {
          var k = x.tags.indexOf(t);
          if (k >= 0) x.tags.splice(k, 1); else x.tags.push(t);
          x.tags.sort(function (a, b2) { return TAG_ORDER.indexOf(a) - TAG_ORDER.indexOf(b2); });
        });
      };
      tl.appendChild(b);
    });
    var cnt = countFor(s.tags), info = $('c-taginfo');
    info.className = 'tag-info' + (s.tags.length && (cnt.boss || flip) ? '' : ' warn');
    info.textContent = !s.tags.length ? '태그를 하나 이상 고르세요' : flip ? '일반 ' + cnt.normal + '문제 출제 (플립 배틀은 보스가 없어요)' : '일반 ' + cnt.normal + '문제 · 보스 ' + cnt.boss + '문제 출제' + (cnt.boss ? '' : ' — 보스가 나오지 않아요');
    $('c-teams').textContent = s.teams;
    $('c-teams-down').disabled = lock || s.teams <= 2;
    $('c-teams-up').disabled = lock || s.teams >= 8;
    var lim = (o.limitMin || {}), limMin = lim.min || 1, limMax = lim.max || 10;
    if (document.activeElement !== $('c-lim')) $('c-lim').value = s.limitMin;
    $('c-lim').disabled = lock;
    $('c-lim-down').disabled = lock || s.limitMin <= limMin;
    $('c-lim-up').disabled = lock || s.limitMin >= limMax;
    seg('c-occ', (o.occSec || {}).list || [10, 15, 20, 30], s.occSec, '초', function (x, v) { x.occSec = v; }, lock);
    seg('c-bosslimit', (o.bossLimitSec || {}).list || [20, 30, 45, 60], s.bossLimitSec, '초', function (x, v) { x.bossLimitSec = v; }, lock);
    // 0.15.0 보스 방식: 문제 풀이 / 타이핑 — 타이핑이면 '풀이 시간' 대신 '줄마다 시간'
    var typing = s.bossMode === 'typing';
    var bm = $('c-bossmode');
    bm.innerHTML = '';
    [['quiz', '문제 풀이'], ['typing', '타이핑'], ['none', '없음']].forEach(function (x) { // 1.1.0: 없음
      var b = el('button', 'ss-opt', x[1]);
      b.type = 'button';
      b.disabled = lock;
      b.setAttribute('aria-pressed', String(x[0] === (s.bossMode || 'quiz')));
      b.onclick = function () { changeSettings(function (y) { y.bossMode = x[0]; }); };
      bm.appendChild(b);
    });
    var noBoss = s.bossMode === 'none';
    $('c-bosshelp').textContent = noBoss ? '보스 · 아이템 없이 타이핑 속도로만 겨뤄요' : typing ? '보스 코드를 한 줄씩 그대로 쳐서 깨요 (틀린 줄은 다시)' : '빈칸 채우기 · 출력 결과 맞히기 (한 번만 제출)';
    [].forEach.call(document.querySelectorAll('#c-settings .boss-more'), function (x) { x.hidden = flip || noBoss; }); // 보스가 없으면 보스 시간 · 페널티 숨김
    $('c-bosslimit-field').hidden = typing || flip || noBoss;
    $('c-bossline-field').hidden = !typing || flip || noBoss;
    // 1.1.0 플립 배틀 아이템 블록: 나옴 / 없음
    var ib = $('c-items');
    ib.innerHTML = '';
    [[true, '나옴'], [false, '없음']].forEach(function (x) {
      var b = el('button', 'ss-opt', x[1]);
      b.type = 'button';
      b.disabled = lock;
      b.setAttribute('aria-pressed', String(x[0] === (s.items !== false)));
      b.onclick = function () { changeSettings(function (y) { y.items = x[0]; }); };
      ib.appendChild(b);
    });
    $('c-itemshelp').textContent = s.items !== false ? '두 팀이 뒤집기를 30번 할 때마다 🎁 아이템 블록 (폭탄 · 자동완성 · 얼음)' : '아이템 블록이 나오지 않아요';
    seg('c-bossline', (o.bossLineSec || {}).list || [5, 7, 10, 12], s.bossLineSec || 7, '초', function (x, v) { x.bossLineSec = v; }, lock);
    seg('c-bossevery', (o.bossEverySec || {}).list || [10, 15, 30, 60], s.bossEverySec, '초', function (x, v) { x.bossEverySec = v; }, lock);
    seg('c-bosswait', (o.bossWaitSec || {}).list || [5, 8, 12, 20], s.bossWaitSec, '초', function (x, v) { x.bossWaitSec = v; }, lock);
    var SPEED = { slow: '느림 (20초)', normal: '보통 (12초)', fast: '빠름 (7초)' };
    var sb = $('c-botspeed');
    sb.innerHTML = '';
    ((o.botSpeed || {}).list || ['slow', 'normal', 'fast']).forEach(function (v) {
      var b = el('button', 'ss-opt', SPEED[v] || v);
      b.type = 'button';
      b.disabled = lock;
      b.setAttribute('aria-pressed', String(v === (s.botSpeed || 'normal')));
      b.onclick = function () { changeSettings(function (x) { x.botSpeed = v; }); };
      sb.appendChild(b);
    });
    $('c-pen').setAttribute('aria-pressed', String(s.penalty));
    $('c-pen').disabled = lock;
    $('c-pentext').textContent = s.penalty ? '보스 보상의 15%가 페널티' : '페널티 없이 좋은 아이템만';
    var auto = !s.blocks;
    $('c-auto').setAttribute('aria-pressed', String(auto));
    $('c-auto').disabled = lock;
    $('c-blk').textContent = auto ? '자동' : String(s.blocks);
    $('c-blk-down').disabled = lock || auto || s.blocks <= (flip ? 40 : 24);
    $('c-blk-up').disabled = lock || auto || s.blocks >= (flip ? 320 : 144);
    $('c-blkhelp').textContent = cur.phase === 'playing' && cur.blocks ? '이번 판: ' + (flip ? '' : '팀마다 ') + cur.blocks + '블록'
      : flip ? (auto ? '지금 시작하면 ' + cur.blocksNow + '블록' : '40 ~ 320블록, 10블록씩')
      : auto ? '' : '24 ~ 144블록, 12블록씩 (' + (s.blocks / 12) + '줄)';
  }
  $('c-teams-down').onclick = function () { changeSettings(function (s) { s.teams = Math.max(2, s.teams - 1); }); };
  // 게임 시간: − / + 또는 숫자 직접 입력 (1.1.0: 두 게임 모두 1 ~ 10분)
  function setLimit(v) {
    var o = (OPTIONS && OPTIONS.limitMin) || {}, lo = o.min || 1, hi = o.max || 10;
    var empty = String(v).trim() === ''; // 빈칸이면 이전 값 그대로
    v = Math.round(Number(v));
    if (empty || !Number.isFinite(v)) { if (cur) $('c-lim').value = cur.settings.limitMin; return; }
    v = Math.max(lo, Math.min(hi, v));
    $('c-lim').value = v;
    changeSettings(function (s) { s.limitMin = v; });
  }
  $('c-lim-down').onclick = function () { if (cur) setLimit(cur.settings.limitMin - 1); };
  $('c-lim-up').onclick = function () { if (cur) setLimit(cur.settings.limitMin + 1); };
  $('c-lim').addEventListener('input', function () { this.value = this.value.replace(/[^0-9]/g, ''); });
  $('c-lim').addEventListener('change', function () { setLimit(this.value); });
  $('c-lim').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); this.blur(); }
    else if (e.key === 'ArrowUp' && cur) { e.preventDefault(); setLimit(cur.settings.limitMin + 1); }
    else if (e.key === 'ArrowDown' && cur) { e.preventDefault(); setLimit(cur.settings.limitMin - 1); }
  });
  $('c-teams-up').onclick = function () { changeSettings(function (s) { s.teams = Math.min(8, s.teams + 1); }); };
  $('c-pen').onclick = function () { changeSettings(function (s) { s.penalty = !s.penalty; }); };
  $('c-blk-down').onclick = function () { changeSettings(function (s) { s.blocks = isFlip(s) ? Math.max(40, s.blocks - 10) : Math.max(24, s.blocks - 12); }); };
  $('c-blk-up').onclick = function () { changeSettings(function (s) { s.blocks = isFlip(s) ? Math.min(320, s.blocks + 10) : Math.min(144, s.blocks + 12); }); };

  // 0.16.0: 게임 바꾸기 — 플립 배틀은 2팀 · 블록 40 ~ 320 / 블록 러시로 돌아오면 전에 쓰던 팀 수 (게임 시간은 1.1.0 부터 그대로)
  //   (3팀 이상에 있던 학생은 서버가 빨강 · 파랑 중 사람이 적은 팀으로 넣는다)
  function setGame(x, v) {
    if ((x.game || 'rush') === v) return;
    if (v === 'flip') {
      x.rushTeams = x.teams;
      x.teams = 2;
    } else {
      x.teams = x.rushTeams || x.teams || 4;
    }
    x.blocks = 0; // 블록 수 범위가 달라서 자동으로
    x.game = v;
  }
  $('c-auto').onclick = function () { changeSettings(function (s) { s.blocks = s.blocks ? 0 : (cur.blocksNow || (isFlip(s) ? 120 : 72)); }); };

  // ── 팀 현황 ──
  var STATE = { on: ['접속', 'ok'], off: ['연결 끊김', 'off'], wait: ['참여 대기', 'muted'], play: ['이동 중', 'ok'], typing: ['입력 중', 'hot'], boss: ['보스 공략', 'boss'], bot: ['비트 · 대기', 'muted'] };
  var kickArm = {};

  function personRow(p, no) {
    var row = el('div', 'person' + (p.online ? '' : ' off'));
    row.appendChild(avatarSpan(p.kind, p.color));
    var who = el('span', 'pwho');
    var nm = el('b', 'pname', p.nick);
    nm.title = p.nick;
    if (p.bot) { row.classList.add('is-bot'); nm.insertBefore(el('span', 'bot-badge', '비트'), nm.firstChild); }
    who.appendChild(nm);
    var st = STATE[p.state] || ['', ''];
    who.appendChild(el('span', 'pstate ' + st[1], st[0]));
    row.appendChild(who);
    var sel = el('select', 'move-sel');
    sel.setAttribute('aria-label', p.nick + ' 팀 옮기기');
    var o0 = el('option', null, '미선택'); o0.value = '0'; sel.appendChild(o0);
    for (var k = 1; k <= cur.settings.teams; k++) { var o = el('option', null, TEAMS.name(cur.names, k)); o.value = String(k); sel.appendChild(o); }
    sel.value = String(no);
    sel.onchange = function () {
      call('class:move', { id: p.id, no: Number(sel.value) }, function (res) { if (!res.ok) toast(res.error || '옮기지 못했어요', 'warn'); });
      sel.blur(); // 고르면 바로 놓아 준다 → 미뤄 둔 다시 그리기
    };
    // 0.16.0: 메뉴를 연 동안에는 팀 현황을 다시 그리지 않는다 (다시 그리면 열린 메뉴가 닫혀 버렸음)
    sel.onblur = function () { if (teamsPending) { teamsPending = false; setTimeout(renderTeams, 0); } };
    row.appendChild(sel);
    if (p.bot) {
      var rb = el('button', 'kick-btn', '빼기');
      rb.type = 'button';
      rb.setAttribute('aria-label', p.nick + ' 비트 빼기');
      rb.onclick = function () { call('class:bot:remove', { id: p.id }, function (res) { if (!res.ok) toast(res.error || '빼지 못했어요', 'warn'); }); };
      row.appendChild(rb);
      return row;
    }
    var kb = el('button', 'kick-btn', kickArm[p.id] && Date.now() - kickArm[p.id] < 3000 ? '한 번 더' : '강퇴');
    kb.type = 'button';
    kb.setAttribute('aria-label', p.nick + ' 강퇴');
    kb.onclick = function () {
      if (!kickArm[p.id] || Date.now() - kickArm[p.id] > 3000) { kickArm[p.id] = Date.now(); kb.textContent = '한 번 더'; kb.classList.add('armed'); return; }
      delete kickArm[p.id];
      call('class:kick', { id: p.id }, function (res) { if (!res.ok) toast(res.error || '강퇴하지 못했어요', 'warn'); else toast(p.nick + ' 강퇴'); });
    };
    row.appendChild(kb);
    return row;
  }

  var teamsPending = false;
  function renderTeams() {
    var grid = $('c-teams-grid');
    // 팀 옮기기 메뉴를 누르고 있는 중이면 미뤘다가 메뉴를 놓을 때 그린다 (위쪽 가로 막대는 그대로 갱신)
    var act = document.activeElement;
    if (act && act.classList && act.classList.contains('move-sel') && grid.contains(act)) {
      teamsPending = true;
      renderFlipBar(isFlip(cur.settings) && cur.phase === 'playing');
      return;
    }
    teamsPending = false;
    grid.innerHTML = '';
    var byNo = {};
    standings.forEach(function (x) { byNo[x.no] = x; });
    var playing = cur.phase === 'playing';
    var flip = isFlip(cur.settings);
    renderFlipBar(flip && playing);
    cur.teams.forEach(function (t) {
      var card = el('div', 'card tteam' + (flip ? ' flip t' + t.no : ''));
      if (flip) card.style.setProperty('--tc', FLIP_COLORS[(t.no - 1) % 2]);
      var head = el('div', 'tt-head');
      var nm = el('b', 'tt-name', tl(t.no));
      nm.title = TEAMS.desc(cur.names, t.no);
      head.appendChild(nm);
      var nb = t.members.filter(function (p) { return p.bot; }).length;
      head.appendChild(el('span', 'muted', t.members.length + '명' + (nb ? ' (비트 ' + nb + ')' : '')));
      var x = byNo[t.no];
      if (playing && x) {
        head.appendChild(el('span', 'grow'));
        head.appendChild(el('span', 'tt-pct' + (x.rank ? ' done' : ''), x.game === 'flip' ? x.blocks + '블록' : x.rank ? x.rank + '위 클리어' : x.pct + '%'));
      }
      card.appendChild(head);
      if (playing && x) {
        var bar = el('i', 'tt-bar'); var fill = el('b'); fill.style.width = x.pct + '%'; bar.appendChild(fill); card.appendChild(bar);
      }
      if (!t.members.length) card.appendChild(el('span', 'muted small', '아직 아무도 없어요'));
      t.members.forEach(function (p) { card.appendChild(personRow(p, t.no)); });
      var ab = el('button', 'add-bot', '+ 비트 부르기');
      ab.type = 'button';
      ab.setAttribute('aria-label', tl(t.no) + '에 비트 부르기');
      ab.onclick = function () { call('class:bot:add', { no: t.no }, function (res) { if (!res.ok) toast(res.error || '넣지 못했어요', 'warn'); }); };
      card.appendChild(ab);
      grid.appendChild(card);
    });
    // 0.15.0: 게임 중에는 학생이 팀을 못 고른다 → 기다리는 학생을 눈에 띄게 (맨 앞 카드 + 위쪽 알림 줄)
    var waiting = playing ? cur.unassigned.filter(function (p) { return !p.bot; }) : [];
    var un = el('div', 'card tteam unassigned' + (waiting.length ? ' hot' : ''));
    var uh = el('div', 'tt-head');
    uh.appendChild(el('b', 'tt-name', waiting.length ? '⏳ 팀을 기다리는 학생' : '팀 미선택'));
    uh.appendChild(el('span', 'muted', cur.unassigned.length + '명'));
    un.appendChild(uh);
    if (!cur.unassigned.length) un.appendChild(el('span', 'muted small', playing ? '기다리는 학생이 없어요' : '모두 팀을 골랐어요'));
    cur.unassigned.forEach(function (p) { un.appendChild(personRow(p, 0)); });
    if (waiting.length) grid.insertBefore(un, grid.firstChild); else grid.appendChild(un);
    var wa = $('c-waitalert');
    wa.hidden = !waiting.length;
    wa.innerHTML = '';
    if (waiting.length) {
      wa.appendChild(el('b', null, '⏳ 팀을 기다리는 학생 ' + waiting.length + '명'));
      wa.appendChild(el('span', 'wa-names', waiting.map(function (p) { return p.nick; }).join(' · ')));
      wa.appendChild(el('span', 'muted small', '게임 중에는 학생이 팀을 고를 수 없어요 — 팀을 정해 주면 바로 들어가요'));
      var ab2 = el('button', 'btn small', '자동 배정 (사람 적은 팀부터)');
      ab2.type = 'button';
      ab2.onclick = function () { call('class:autoassign', {}, function (res) { if (!res.ok) toast(res.error || '배정하지 못했어요', 'warn'); }); };
      wa.appendChild(ab2);
    }
    $('btn-autoassign').disabled = !cur.unassigned.length;
    // v0.12.0: 팀 선택 잠그기 · 무작위로 섞기
    var lk = $('btn-teamlock');
    lk.setAttribute('aria-pressed', String(!!cur.teamLock));
    lk.textContent = cur.teamLock ? '🔒 팀 선택 잠김' : '🔓 팀 선택 열림';
    lk.classList.toggle('locked', !!cur.teamLock);
    $('btn-shuffle').disabled = cur.phase !== 'waiting' || !cur.count;
    $('btn-botclear').hidden = !cur.bots;
  }

  // 0.16.0 플립 배틀 게임 중: 학생 화면과 같은 빨강 | 파랑 가로 막대 (앞선 팀 쪽 밝게)
  function renderFlipBar(on) {
    var bar = $('c-flipbar');
    bar.hidden = !on;
    if (!on) return;
    var c = [0, 0];
    standings.forEach(function (x) { if (x.no === 1 || x.no === 2) c[x.no - 1] = x.blocks || 0; });
    var tot = c[0] + c[1] || 1, lead = c[0] > c[1] ? 1 : c[1] > c[0] ? 2 : 0;
    var sides = bar.querySelectorAll('.fb-side');
    [0, 1].forEach(function (k) {
      sides[k].querySelector('.fb-name').textContent = TEAMS.name(cur.names, k + 1);
      sides[k].querySelector('.fb-num').textContent = c[k];
      sides[k].classList.toggle('lead', lead === k + 1);
    });
    bar.querySelector('.fb-red-fill').style.width = (c[0] / tot * 100) + '%';
    bar.querySelector('.fb-blue-fill').style.width = (100 - c[0] / tot * 100) + '%';
    bar.classList.toggle('lead1', lead === 1);
    bar.classList.toggle('lead2', lead === 2);
  }

  function renderClass() {
    if (!cur) return;
    var playing = cur.phase === 'playing';
    $('c-code').textContent = cur.code;
    var inTeam = cur.count - cur.unassigned.length;
    $('c-counts').innerHTML = '';
    $('c-counts').appendChild(document.createTextNode('접속 '));
    $('c-counts').appendChild(el('b', null, (cur.students != null ? cur.students : cur.count) + '명')); // 0.14.0: 비트 빼고
    $('c-counts').appendChild(document.createTextNode(' · 팀 미선택 '));
    $('c-counts').appendChild(el('b', null, cur.unassigned.length + '명'));
    $('c-help').innerHTML = '';
    $('c-help').appendChild(document.createTextNode('학생 안내: '));
    $('c-help').appendChild(el('b', 'mono', location.origin + BASE + '/'));
    $('c-help').appendChild(document.createTextNode(' 에 들어가 캐릭터를 고른 뒤, 로비의 '));
    $('c-help').appendChild(el('b', null, '공식전 코드'));
    $('c-help').appendChild(document.createTextNode(' 입력란에 '));
    $('c-help').appendChild(el('b', 'pixel', cur.code));
    $('c-help').appendChild(document.createTextNode(' 입력 → 팀 선택'));
    $('btn-start').hidden = playing;
    $('btn-start').disabled = !inTeam || !cur.settings.tags.length;
    $('btn-start').title = !inTeam ? '팀을 고른 학생이 있어야 시작할 수 있어요' : '';
    $('btn-pause').hidden = !playing;
    $('btn-pause').textContent = cur.paused ? '다시 시작' : '일시정지';
    $('btn-pause').classList.toggle('on', !!cur.paused);
    $('btn-stop').hidden = !playing;
    $('btn-close').hidden = playing; // 0.14.0: 게임 시작 옆으로 옮김 — 게임 중에는 숨김
    $('c-timer').hidden = !playing;
    $('btn-names').disabled = cur.phase !== 'waiting'; // 0.14.0: 팀 이름 다시 뽑기는 게임 전에만
    allowRooms = cur.allowRooms !== false;
    // 게임 중에는 설정(바꿀 수 없음) 대신 한 줄 요약만 — 팀 현황을 넓게
    $('c-settings').hidden = playing;
    $('c-summary').hidden = !playing;
    var s = cur.settings;
    var BS = { slow: '느림', normal: '보통', fast: '빠름' };
    if (isFlip(s)) $('c-summary').textContent = '이번 판: 플립 배틀 · ' + s.tags.join(' · ') + ' · 게임 시간 ' + s.limitMin + '분 · ' + (cur.blocks || cur.blocksNow) + '블록 · 점유 ' + s.occSec + '초 · 아이템 블록 ' + (s.items === false ? '없음' : '나옴') + ' · 비트 ' + (BS[s.botSpeed] || '보통');
    else if (s.bossMode === 'none') $('c-summary').textContent = '이번 판: 블록 러시 · ' + s.tags.join(' · ') + ' · 게임 시간 ' + s.limitMin + '분 · 팀마다 ' + (cur.blocks || cur.blocksNow) + '블록 · 점유 ' + s.occSec + '초 · 보스 없음 · 비트 ' + (BS[s.botSpeed] || '보통');
    else $('c-summary').textContent = '이번 판: 블록 러시 · ' + s.tags.join(' · ') + ' · 게임 시간 ' + s.limitMin + '분 · 팀마다 ' + (cur.blocks || cur.blocksNow) + '블록 · 점유 ' + s.occSec + '초 · 보스 ' + (s.bossMode === 'typing' ? '타이핑 · ' : '') + s.bossEverySec + '초마다(잔류 ' + s.bossWaitSec + '초 · ' + (s.bossMode === 'typing' ? '줄마다 ' + (s.bossLineSec || 7) : '풀이 ' + s.bossLimitSec) + '초) · 비트 ' + (BS[s.botSpeed] || '보통') + ' · 페널티 ' + (s.penalty ? '있음' : '없음');
    $('c-teams-grid').classList.toggle('wide', playing);
    renderSettings();
    renderTeams();
    tick();
  }

  function tick() {
    if (!cur || cur.phase !== 'playing') return;
    var left = cur.paused ? cur.remainMs : cur.remainMs - (Date.now() - clockBase);
    var tm = $('c-timer');
    tm.textContent = mmss(left);
    tm.classList.toggle('low', left < 30000 && !cur.paused);
    tm.classList.toggle('paused', !!cur.paused);
  }
  setInterval(tick, 250);

  // ── 진행 버튼 ──
  $('btn-start').onclick = function () {
    $('btn-start').disabled = true;
    $('c-error').textContent = '';
    call('class:start', {}, function (res) {
      $('btn-start').disabled = false;
      if (!res.ok) $('c-error').textContent = res.error || '시작하지 못했어요';
      else store.set('lastSettings', JSON.stringify(cur.settings));
    });
  };
  // Ctrl+Enter: 게임 시작 (v0.11.0) — 시작 버튼이 화면에 보이고 누를 수 있을 때만. 여러 줄 글 칸에서는 안 함
  window.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    if (e.target && e.target.tagName === 'TEXTAREA') return;
    var b = $('btn-start');
    if (!b || b.hidden || b.disabled || !b.offsetParent) return;
    e.preventDefault();
    if (!e.repeat) b.click();
  });
  $('btn-pause').onclick = function () {
    call('class:pause', { on: !cur.paused }, function (res) { if (!res.ok) toast(res.error || '안 됐어요', 'warn'); });
  };
  // 두 번 눌러야 하는 단추: 첫 번째에 짧은 문구 + 빨강으로 채움. 폭은 원래 크기로 고정해 위쪽 줄이 흔들리지 않게 (1.0.0)
  function armed(btn, label, again, fn) {
    var t = 0;
    function reset() { btn.textContent = label; btn.classList.remove('armed'); btn.style.width = ''; }
    btn.onclick = function () {
      if (Date.now() - t > 3000) {
        t = Date.now();
        btn.style.width = btn.getBoundingClientRect().width + 'px';
        btn.textContent = again;
        btn.classList.add('armed');
        setTimeout(function () { if (Date.now() - t >= 3000) reset(); }, 3050);
        return;
      }
      t = 0;
      reset();
      fn();
    };
  }
  armed($('btn-stop'), '게임 종료', '정말 종료?', function () {
    call('class:stop', {}, function (res) { if (!res.ok) toast(res.error || '안 됐어요', 'warn'); });
  });
  armed($('btn-close'), '공식전 끝내기', '정말 끝내기?', function () {
    call('class:close', {}, function (res) { if (res.ok) { toast('공식전을 끝냈어요'); showHome(); } });
  });
  $('btn-autoassign').onclick = function () { call('class:autoassign', {}, function () {}); };
  // 전광판: 새 창 (같은 브라우저라 로그인이 이어짐). 프로젝터 화면으로 옮긴 뒤 F11 로 전체 화면
  $('btn-board').onclick = function () {
    window.open(BASE + '/board?code=' + encodeURIComponent(cur.code), 'cg-board-' + cur.code);
  };
  $('btn-botfill').onclick = function () {
    call('class:bot:fill', {}, function (res) {
      if (!res.ok) return toast(res.error || '채우지 못했어요', 'warn');
      toast(res.added ? '비트 ' + res.added + '명을 넣었어요' : '이미 인원이 같아요');
    });
  };
  armed($('btn-rk-clear'), '이 기간 모두 지우기', '정말 모두 지우기?', function () {
    var p = statsParams(); p.period = rkPeriod;
    call('rank:clear', p, function (r) { if (!statsFail(r)) { drawRankAdmin(r); toast((r.removed || 0) + '개 기록을 지웠어요'); } });
  });
  armed($('btn-botclear'), '비트 모두 빼기', '정말 빼기?', function () { call('class:bot:clear', {}, function () {}); }); // 1.1.0: 두 번째 문구가 빠져 코드가 글자로 보이던 것
  $('btn-teamlock').onclick = function () {
    var on = !(cur && cur.teamLock);
    call('class:teamlock', { on: on }, function (res) {
      if (!res.ok) return toast(res.error || '바꾸지 못했어요', 'warn');
      toast(on ? '팀 선택을 잠갔어요 — 학생은 팀을 바꿀 수 없어요' : '팀 선택을 열었어요');
    });
  };
  $('btn-names').onclick = function () { // 0.14.0: 팀 이름 다시 뽑기
    call('class:names', {}, function (res) {
      if (!res.ok) return toast(res.error || '뽑지 못했어요', 'warn');
      toast('팀 이름을 새로 뽑았어요');
    });
  };
  $('btn-shuffle').onclick = function () { // 한 번 누르면 바로 (v0.12.0)
    call('class:shuffle', {}, function (res) {
      if (!res.ok) return toast(res.error || '섞지 못했어요', 'warn');
      toast('학생들을 무작위로 섞었어요');
    });
  };

  // ── 비밀번호 바꾸기 ──
  function openPw() {
    ['pw-old', 'pw-new', 'pw-new2'].forEach(function (id) { $(id).value = ''; });
    $('pw-error').textContent = '';
    $('pw-dialog').hidden = false;
    setTimeout(function () { $('pw-old').focus(); }, 30);
  }
  $('btn-pw').onclick = openPw;
  $('btn-pw2').onclick = openPw;
  $('btn-pw-cancel').onclick = function () { $('pw-dialog').hidden = true; };
  $('pw-form').onsubmit = function (e) {
    e.preventDefault();
    var nw = $('pw-new').value;
    if (nw !== $('pw-new2').value) { $('pw-error').textContent = '새 비밀번호 두 개가 서로 달라요'; return; }
    $('btn-pw-save').disabled = true;
    call('admin:password', { old: $('pw-old').value, new: nw }, function (res) {
      $('btn-pw-save').disabled = false;
      if (!res.ok) { $('pw-error').textContent = res.error || '바꾸지 못했어요'; return; }
      store.set('admin', res.key);
      pwSource = res.pwSource || 'db';
      $('pw-dialog').hidden = true;
      renderHome();
      toast('비밀번호를 바꿨어요');
    });
  };

  // ── 한 판 결과 ──
  var lastShown = 0;
  socket.on('class:result', function (r) {
    if (!cur || r.code !== cur.code) return;
    lastShown = r.endedAt;
    $('tr-flip').hidden = true;
    if (r.game === 'flip') { showFlipResult(r); return; }
    $('tr-kind').textContent = (REASON[r.reason] || '게임 끝') + ' · ' + mmss(r.ms) + ' · 팀마다 ' + r.blocks + '블록';
    $('tr-title').textContent = r.teams.length ? r.teams.filter(function (t) { return t.rank === 1; }).map(function (t) { return tl(t.no, r.names || []); }).join(' · ') + ' 1위!' : '게임 끝';
    var ol = $('tr-teams');
    ol.innerHTML = '';
    r.teams.forEach(function (t) {
      var li = el('li');
      li.appendChild(el('span', 'rt-rank', t.rank + '위'));
      li.appendChild(el('b', null, tl(t.no, r.names || [])));
      li.appendChild(el('em', null, (t.clear ? '클리어 ' + mmss(t.ms) : '진행률 ' + t.pct + '%') + ' · 블록 ' + t.solved + '/' + t.total + ' · 보스 ' + t.bosses + ' · ' + t.members.length + '명' + (t.bots ? '(비트 ' + t.bots + ')' : '') + atkText(t.atk)));
      ol.appendChild(li);
    });
    $('t-result').hidden = false;
    setTimeout(function () { $('btn-tr-ok').focus(); }, 50);
  });
  $('btn-tr-ok').onclick = function () { $('t-result').hidden = true; };

  // 0.16.0 플립 배틀 결과 — 이긴 팀(무승부) · 두 팀 블록 수 · 블록 수 변화 그래프
  function showFlipResult(r) {
    var names = r.names || [];
    $('tr-kind').textContent = '플립 배틀 · ' + (REASON[r.reason] || '게임 끝') + ' · ' + mmss(r.ms) + ' · ' + r.blocks + '블록';
    $('tr-title').textContent = r.winner ? TEAMS.name(names, r.winner) + ' 승리!' : '무승부!';
    var ol = $('tr-teams');
    ol.innerHTML = '';
    [1, 2].forEach(function (no) {
      var t = r.teams.filter(function (x) { return x.no === no; })[0];
      if (!t) return;
      var li = el('li', 'flip t' + no + (t.win ? ' win' : ''));
      li.appendChild(el('span', 'rt-rank', t.win ? '승' : r.winner ? '패' : '무'));
      var nb = el('b', null, TEAMS.name(names, no));
      nb.style.color = FLIP_COLORS[no - 1];
      li.appendChild(nb);
      li.appendChild(el('em', null, t.blocks + '블록 · ' + t.members.length + '명' + (t.bots ? '(비트 ' + t.bots + ')' : '') + (t.out ? ' · 기권' : '')));
      ol.appendChild(li);
    });
    var fc = $('tr-flip');
    fc.innerHTML = '';
    if (window.CGFlipChart && r.history && r.history.length) fc.appendChild(window.CGFlipChart.svg(r.history, { totalMs: r.limitMs, slotMs: r.snapMs, width: 460, height: 150, labels: true }));
    fc.hidden = !fc.firstChild;
    $('t-result').hidden = false;
    setTimeout(function () { $('btn-tr-ok').focus(); }, 50);
  }

  // 1.1.0: 교사 화면에는 인트로를 띄우지 않는다 (학생 입장 화면의 '선생님' 링크로 들어오므로 — 사용자 결정 2026-10-23)
})();
