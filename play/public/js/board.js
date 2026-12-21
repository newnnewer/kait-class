/* KAIT-PLAY — 전광판 (프로젝터용). 교사가 로그인한 브라우저에서만 열린다. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var AV = window.CGAvatar;
  var BASE = location.pathname.replace(/\/board\/?$/, '');
  var CODE = (new URLSearchParams(location.search).get('code') || '').replace(/[^0-9]/g, '');
  var ADDR = location.origin + BASE + '/';
  var key = null;
  try { key = localStorage.getItem('kp.admin'); } catch (e) { key = null; }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function av(p) { var s = el('span', 'av' + (p.bot ? ' bot' : '')); s.innerHTML = AV.svg(p.kind, p.color); s.title = p.nick; return s; }
  function mmss(ms) { var t = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(t / 60), s = t % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function msg(title, text) { $('sb-msg-title').textContent = title; $('sb-msg-text').textContent = text; $('sb-msg').hidden = false; }

  // ── 무대 크기: 1920×1080 을 창에 맞춘다 ──
  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    var st = $('stage');
    st.style.transform = 'scale(' + s + ')';
    st.style.left = ((window.innerWidth - 1920 * s) / 2) + 'px';
    st.style.top = ((window.innerHeight - 1080 * s) / 2) + 'px';
  }
  window.addEventListener('resize', function () { fit(); sizeMinis(); });
  fit();

  if (!CODE) { msg('전광판', '교사 화면의 "전광판 열기" 버튼으로 열어 주세요.'); return; }
  if (!key) { msg('로그인이 필요해요', '이 브라우저에서 먼저 교사 화면에 로그인한 뒤 "전광판 열기"를 눌러 주세요.'); return; }

  var socket = io({ path: BASE + '/socket.io', transports: ['polling', 'websocket'] });
  var B = null, gotAt = 0;
  // 0.14.0: 팀 이름 (컴퓨터과학자) — 없으면 'N팀'
  var TEAMS = window.CGTeams;
  function tl(no, names) { return TEAMS.label(names || (B && B.names), no); }

  // ── 소리 (6-2): 브라우저는 한 번 누르기 전에는 소리를 못 낸다 → '소리 켜기' 버튼 ──
  var SND = window.CGSound, soundOn = false, lastTick = 0;
  SND.setVolume(1.2); // 교실 스피커용 (v0.12.0: 0.6 → 1.2)
  function renderSound() {
    var b = $('sb-sound');
    b.textContent = soundOn ? '🔊 소리 켜짐' : '🔈 소리 켜기';
    b.setAttribute('aria-pressed', String(soundOn));
  }
  $('sb-sound').onclick = function () {
    soundOn = !soundOn;
    SND.unlock();
    renderSound();
    if (soundOn) SND.play('start');
    syncBgm();
    this.blur();
  };
  function play(name) { if (soundOn) SND.play(name); }
  // 배경음: 게임 중 · 멈추지 않았을 때 · 교사가 켜 둔 경우만. 마지막 30초는 빠르게
  function syncBgm() {
    if (!B) return;
    var left = B.remainMs - (Date.now() - gotAt);
    SND.bgm(soundOn && B.bgm && B.phase === 'playing' && !B.paused && !(B.countdownMs > 0 && Date.now() - gotAt < B.countdownMs), left < 30000, B.game === 'flip' ? 'flip' : 'rush'); // 1.1.0: 게임마다 다른 곡
  }
  setInterval(syncBgm, 1000);

  socket.on('connect', function () {
    $('sb-msg').hidden = true;
    socket.emit('admin:hello', { key: key }, function (res) {
      if (!res || !res.ok) { msg('로그인이 풀렸어요', '교사 화면에서 다시 로그인한 뒤 "전광판 열기"를 눌러 주세요.'); return; }
      socket.emit('board:watch', { code: CODE }, function (r) {
        if (!r || !r.ok) { msg('공식전이 없어요', (r && r.error) || '코드를 확인해 주세요'); return; }
        update(r.board);
      });
    });
  });
  socket.on('disconnect', function () { setTimeout(function () { if (!socket.connected) msg('서버와 연결이 끊겼어요', '다시 연결하는 중…'); }, 2000); });
  socket.on('board', update);
  socket.on('teach:closed', function () { msg('수업이 끝났어요', '선생님이 공식전을 끝냈어요. 이 창을 닫아도 돼요.'); });

  // ── 소식 줄 · 공격 띠 ──
  var feed = [];
  function addFeed(f) {
    feed.unshift(f);
    feed = feed.slice(0, 8);
    var box = $('sb-feed');
    box.innerHTML = '';
    feed.forEach(function (x) { box.appendChild(el('span', x.kind || '', x.text)); });
  }
  socket.on('board:feed', addFeed);

  var bandTimer = null;
  function band(kind, label, main, sub, ms) {
    var b = $('sb-band');
    b.className = 'sb-band ' + (kind || '');
    $('sb-band-kind').textContent = label;
    $('sb-band-main').textContent = main;
    $('sb-band-sub').textContent = sub || '';
    clearTimeout(bandTimer);
    if (ms) bandTimer = setTimeout(function () { band('', 'BATTLE', idleBand(), ''); }, ms);
  }
  // 1.1.0: 보스 없는 판은 기본 띠 문구가 다르다
  function idleBand() { return B && B.noBoss ? '맵을 먼저 다 깨는 팀이 이겨요!' : '보스를 잡아 아이템을 얻으세요!'; }
  socket.on('board:attack', function (a) {
    play(a.blocked ? 'shield' : 'hit');
    if (a.blocked) {
      band('blocked', 'SHIELD', tl(a.from) + ' ' + a.name + ' → ' + tl(a.to) + ' 방패로 막음!', '', 4000);
      addFeed({ text: tl(a.from) + ' → ' + tl(a.to) + ' ' + a.name + ' (막힘)', kind: 'info' });
    } else {
      band('attack', 'ATTACK', tl(a.from) + ' → ' + tl(a.to) + ' ' + a.name + '!', tl(a.to) + ' ' + a.desc, 4500);
      addFeed({ text: tl(a.from) + ' → ' + tl(a.to) + ' ' + a.name + '!', kind: 'attack' });
    }
  });
  socket.on('board:feed', function (f) {
    if (f.kind === 'clear') { band('clear', 'CLEAR', f.text, '', 4500); play('clear'); }
  });

  // ── 1.1.0 판이 끝나면 화면 가득 축하: 이긴 팀 캐릭터 만세 포즈 + MVP (약 9초, 아무 키 · 클릭이면 닫힘) ──
  var heroBox = null, heroTimer = null, rankScroll = null;
  function closeHero() {
    clearTimeout(heroTimer);
    clearInterval(rankScroll);
    if (heroBox) { heroBox.remove(); heroBox = null; }
    document.removeEventListener('keydown', heroKey, true);
    document.removeEventListener('mousedown', heroKey, true);
  }
  function heroKey(e) { e.preventDefault(); e.stopPropagation(); closeHero(); }
  function celebrate(r) {
    var H = window.CGHero;
    if (!H || !r || !r.teams || !r.teams.length) return;
    closeHero();
    var flip = r.game === 'flip', draw = flip && !r.winner, members, big, sub, team = 0;
    if (flip) {
      team = r.winner || 0;
      members = draw ? r.teams.reduce(function (a, t) { return a.concat(t.members || []); }, []) : ((r.teams.filter(function (t) { return t.no === r.winner; })[0] || {}).members || []);
      big = draw ? 'DRAW' : 'VICTORY!';
      sub = draw ? '무승부!' : TEAMS.josa(tl(r.winner, r.names), '이/가') + ' 이겼어요!';
    } else {
      var tops = r.teams.filter(function (t) { return t.rank === 1; });
      var w = tops[0] || r.teams[0];
      team = w.no;
      if (tops.length > 1) { // 공동 1위 — 무승부 포즈
        draw = true;
        members = tops.reduce(function (a, t) { return a.concat(t.members || []); }, []);
        big = 'DRAW';
        sub = '공동 1위! ' + tops.map(function (t) { return tl(t.no, r.names); }).join(' · ');
      } else {
        members = w.members || [];
        big = 'VICTORY!';
        sub = tl(w.no, r.names) + ' 1위!' + (w.clear ? ' · ' + mmss(w.ms) : '');
      }
    }
    var pose = draw ? 'draw' : 'win';
    var mvp = draw ? null : H.mvp(members, flip ? 'flip' : 'rush', team);
    heroBox = el('div', 'bhero ' + pose);
    if (!draw) H.confetti(heroBox, 60);
    heroBox.appendChild(el('div', 'bh-big', big));
    heroBox.appendChild(el('div', 'bh-sub', sub));
    var n = members.length, size = n <= 4 ? 150 : n <= 8 ? 115 : n <= 12 ? 92 : 74;
    var row = el('div', 'bh-team');
    members.slice(0, 24).forEach(function (p) {
      var d = el('div', 'bh-p');
      d.appendChild(H.avatar(p, pose, size));
      if (mvp && mvp.nick === p.nick) d.appendChild(el('span', 'hcrown', '👑'));
      d.appendChild(el('span', null, p.nick));
      row.appendChild(d);
    });
    heroBox.appendChild(row);
    if (mvp) {
      var mb = el('div', 'bh-mvp');
      mb.appendChild(el('span', 'mvp-badge', 'MVP'));
      mb.appendChild(H.avatar(mvp, 'win', 90));
      var tx = el('div');
      tx.appendChild(el('div', 't1', '🏆 ' + mvp.title));
      tx.appendChild(el('div', 't2', mvp.nick + ' · ' + mvp.why));
      mb.appendChild(tx);
      heroBox.appendChild(mb);
    }
    heroBox.appendChild(el('div', 'hint', '아무 키나 누르면 닫혀요'));
    document.body.appendChild(heroBox);
    document.addEventListener('keydown', heroKey, true);
    document.addEventListener('mousedown', heroKey, true);
    // 1.3.0: 블록 러시는 축하 화면 다음에 블록 랭킹 (아무 키 · 클릭이면 둘 다 닫힘)
    heroTimer = setTimeout(function () {
      if (heroBox) heroBox.classList.add('out');
      heroTimer = setTimeout(function () { if (flip) closeHero(); else showRanking(r); }, 400);
    }, 9000);
  }

  // ── 1.3.0 블록 랭킹: 모든 플레이어를 깬 블록 순으로 (js/shared/ranking.js) · 버저비터 · 마지막 블록 집착캐
  //   사람이 많아 넘치면 천천히 아래로 흘러가고, 버저비터 · 집착캐 줄이 가운데 오면 잠깐 멈춘다. 다 보여 준 뒤 닫힘
  function showRanking(r) {
    closeHero();
    var R = window.CGRank, H = window.CGHero;
    if (!R) return;
    var list = R.rows(r);
    if (!list.length) return;
    heroBox = el('div', 'bhero brank');
    heroBox.appendChild(el('div', 'br-title', '블록 랭킹'));
    var view = el('div', 'br-view');
    var ol = el('ol', 'br-list' + (list.length > 24 ? ' three' : list.length > 8 ? ' two' : ''));
    list.forEach(function (p) {
      var li = el('li', [p.buzzer ? 'buzzer' : '', p.hold ? 'hold' : '', p.bot ? 'bot' : ''].join(' ').trim());
      li.appendChild(el('span', 'rk-no', p.rank));
      if (H) li.appendChild(H.avatar(p, p.buzzer ? 'win' : 'draw', 44));
      if (p.team) { var tm = el('span', 'rk-team', tl(p.team, r.names)); tm.style.setProperty('--tc', teamColor(p.team)); li.appendChild(tm); }
      var nm = el('div', 'rk-name');
      nm.appendChild(el('b', null, p.bot ? '비트' : p.nick + (p.left ? ' (나감)' : '')));
      if (p.buzzer) nm.appendChild(el('span', 'rk-tag', '🏀 버저비터!'));
      if (p.hold) nm.appendChild(el('span', 'rk-tag', '🔒 마지막 블록 집착캐 · ' + R.sec(p.hold)));
      li.appendChild(nm);
      li.appendChild(el('em', null, p.solved));
      ol.appendChild(li);
    });
    var cols = list.length > 24 ? 3 : list.length > 8 ? 2 : 1;
    if (cols > 1) { ol.style.gridAutoFlow = 'column'; ol.style.gridTemplateRows = 'repeat(' + Math.ceil(list.length / cols) + ', auto)'; } // 1등부터 위에서 아래로, 다음 줄
    view.appendChild(ol);
    heroBox.appendChild(view);
    heroBox.appendChild(el('div', 'hint', '아무 키나 누르면 닫혀요'));
    document.body.appendChild(heroBox);
    document.addEventListener('keydown', heroKey, true);
    document.addEventListener('mousedown', heroKey, true);
    // 넘치면 흘려 보기 (처음 3초는 맨 위에서 멈춤)
    // 처음 화면에 안 보이는 버저비터 · 집착캐 줄만 (그 줄이 가운데 오면 잠깐 멈춤)
    var marks = [].slice.call(ol.querySelectorAll('li.buzzer, li.hold')).map(function (li) { return li.offsetTop + li.offsetHeight; })
      .filter(function (y) { return y > view.clientHeight; }).sort(function (a, b) { return a - b; });
    var waitUntil = Date.now() + 3000, done = view.scrollHeight <= view.clientHeight + 4;
    var endAt = 0;
    rankScroll = setInterval(function () {
      var now = Date.now();
      if (now < waitUntil) return;
      if (!done) {
        var before = view.scrollTop;
        view.scrollTop = before + 2;
        var mid = view.scrollTop + view.clientHeight / 2;
        if (marks.length && marks[0] <= mid) { marks.shift(); waitUntil = now + 2500; }
        if (view.scrollTop === before) done = true; // 끝까지 내려감
        return;
      }
      if (!endAt) endAt = now + 20000; // 다 보여 준 뒤 20초
      if (now >= endAt) { clearInterval(rankScroll); if (heroBox) heroBox.classList.add('out'); heroTimer = setTimeout(closeHero, 400); }
    }, 40);
  }

  // ── 화면 그리기 ──
  function update(b) {
    var before = B && B.phase;
    B = b; gotAt = Date.now();
    if (before && before !== b.phase) play(b.phase === 'playing' ? 'start' : 'end');
    if (before === 'playing' && b.phase === 'waiting' && b.result) celebrate(b.result); // 1.1.0
    if (b.phase === 'playing') closeHero();
    // v0.12.0: 새 판이 시작되면 지난 판의 전장 소식을 비운다
    if (b.phase === 'playing' && before !== 'playing') {
      feed = []; $('sb-feed').innerHTML = ''; band('', 'BATTLE', idleBand(), '');
      // 1.1.0: 게임 시작 장면 (새 판이 막 시작됐을 때만 — 전광판을 늦게 연 경우는 빼고)
      if (before && b.countdownMs > 3000 && window.CGTitle) { window.CGTitle.play(b.game === 'flip' ? 'flip' : 'rush', { names: [tl(1), tl(2)] }); setTimeout(function () { play(b.game === 'flip' ? 'titleFlip' : 'titleRush'); }, 450); }
    }
    syncBgm();
    $('sb-join').innerHTML = '';
    $('sb-join').appendChild(document.createTextNode('접속 '));
    $('sb-join').appendChild(el('b', null, ADDR.replace(/^https?:\/\//, '')));
    $('sb-join').appendChild(document.createTextNode(' · 공식전 코드 '));
    $('sb-join').appendChild(el('b', 'code', b.code));
    var at = $('sb-attacks');
    at.textContent = '방해 아이템 ' + (b.attacks ? 'ON' : 'OFF');
    at.classList.toggle('off', !b.attacks);
    // 0.16.0: 게임 이름 · 플립 배틀은 방해 아이템 표시 · 보기 바꾸기 없음 (1.1.0: 전장 소식은 보임 — 아이템 소식)
    var flip = b.game === 'flip';
    if (window.CGTitle) window.CGTitle.pill($('sb-pill'), flip ? 'flip' : 'rush', flip ? '플립 배틀' : '블록 러시'); // 1.1.0: 게임 이름표
    else { $('sb-pill').textContent = flip ? '플립 배틀' : '블록 러시'; $('sb-pill').classList.toggle('flip', flip); }
    document.body.classList.toggle('flip', flip);
    at.hidden = flip;
    $('sb-view').hidden = flip;
    $('sb-paused').hidden = !b.paused;
    var playing = b.phase === 'playing';
    $('sb-wait').hidden = playing;
    $('sb-play').hidden = !playing;
    if (playing) renderPlay(b); else renderWait(b);
    tick();
  }

  function renderWait(b) {
    $('sb-addr').textContent = ADDR.replace(/^https?:\/\//, '');
    $('sb-code').textContent = b.code;
    $('sb-time-label').textContent = '게임 시간';
    var list = $('sb-teamlist');
    list.innerHTML = '';
    b.teams.forEach(function (t) {
      var c = el('div', 'sb-tl' + (b.game === 'flip' ? ' flip t' + t.no : ''));
      var h = el('div', 'sb-tl-head');
      h.appendChild(el('b', null, tl(t.no)));
      var nb = t.members.filter(function (p) { return p.bot; }).length;
      h.appendChild(el('span', null, t.members.length + '명' + (nb ? ' (비트 ' + nb + ')' : '')));
      c.appendChild(h);
      var a = el('div', 'sb-avs');
      t.members.forEach(function (p) { a.appendChild(av(p)); });
      c.appendChild(a);
      list.appendChild(c);
    });
    list.style.gridTemplateColumns = 'repeat(' + (b.teams.length > 4 ? 2 : Math.min(2, b.teams.length)) + ', minmax(0, 1fr))';
    var r = b.result;
    $('sb-result').hidden = !r;
    if (r && r.game === 'flip') { renderFlipResult(r); return; }
    // v0.12.0: 끝난 판의 순위 변동 그래프 (기록이 있을 때만)
    var withChart = !!(r && r.history && r.history.length > 1);
    $('sb-wait').classList.toggle('has-chart', withChart);
    $('sb-result-chart').hidden = !withChart;
    if (r) {
      $('sb-result-title').textContent = '지난 판 결과';
      var ol = $('sb-result-list');
      ol.innerHTML = '';
      r.teams.forEach(function (t) {
        var li = el('li', t.rank === 1 ? 'first' : '');
        li.appendChild(el('span', 'rk', t.rank + '위'));
        li.appendChild(el('b', null, tl(t.no, r.names)));
        li.appendChild(el('span', null, t.clear ? '클리어 ' + mmss(t.ms) : '진행률 ' + t.pct + '%'));
        if (withChart) { var sw = el('i', 'sb-sw'); sw.style.background = teamColor(t.no); li.insertBefore(sw, li.children[1]); }
        ol.appendChild(li);
      });
      if (withChart) {
        var rb = { names: r.names, history: r.history, elapsedMs: r.history[r.history.length - 1].t, limitMs: r.limitMs, fit: true };
        // 화면에 붙은 뒤 크기를 재야 해서 한 박자 늦게
        requestAnimationFrame(function () { renderChart($('sb-result-chart'), rb, r.teams); });
      }
    }
  }

  // ── 보기 방식 (v0.12.0): 판 모양(기본) / 순위 변동 그래프 — 이 브라우저에 기억 ──
  var view = 'grid';
  try { if (localStorage.getItem('kp.boardView') === 'rank') view = 'rank'; } catch (e) { /* 저장 못 해도 됨 */ }
  function setView(v) {
    view = v;
    try { localStorage.setItem('kp.boardView', v); } catch (e) { /* 저장 못 해도 됨 */ }
    $('sb-view').textContent = v === 'rank' ? '🧩 맵으로 보기' : '📈 순위 그래프로 보기';
    if (B && B.phase === 'playing') renderPlay(B);
  }
  $('sb-view').onclick = function () { setView(view === 'rank' ? 'grid' : 'rank'); this.blur(); };
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'b' || e.key === 'B') && !e.ctrlKey && !e.metaKey && !e.altKey) setView(view === 'rank' ? 'grid' : 'rank');
  });
  setView(view);

  // 팀 색 (팀 번호로 고정 — 순위가 바뀌어도 색은 그대로). 어두운 바탕에서 색약도 구분되게 고른 8색
  var TEAM_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];
  function teamColor(no) { return TEAM_COLORS[(no - 1) % TEAM_COLORS.length]; }

  // 오른쪽: 지금 순위 (작게)
  var bars = {}; // 팀 번호 → 한 줄
  function renderBars(teams) {
    var box = $('sb-bars');
    var seen = {};
    teams.forEach(function (t, k) {
      seen[t.no] = 1;
      var r = bars[t.no];
      if (!r) {
        r = bars[t.no] = el('div', 'sb-brow');
        r.setAttribute('role', 'listitem');
        r.innerHTML = '<span class="sb-rank"></span><b class="sb-bname"><i class="sb-sw"></i><span></span></b><span class="sb-bval"></span>' +
          '<div class="sb-btrack"><i class="sb-bfill"></i></div><div class="sb-bmeta"><span class="sb-bchips"></span><span class="sb-bcount"></span></div>';
        box.appendChild(r);
      }
      r.style.order = k;
      r.classList.toggle('first', k === 0);
      r.classList.toggle('done', !!t.rank);
      r.querySelector('.sb-rank').textContent = t.rank ? t.rank : k + 1;
      r.querySelector('.sb-sw').style.background = teamColor(t.no);
      r.querySelector('.sb-bname span').textContent = tl(t.no);
      r.querySelector('.sb-bfill').style.width = t.pct + '%';
      r.querySelector('.sb-bval').textContent = t.rank ? '클리어' : t.pct + '%';
      var fx = t.fx || {}, chips = [];
      if (t.cells && t.cells.indexOf('B') >= 0) chips.push(['c-boss', '보스']);
      if (fx.freeze > 0) chips.push(['c-ice', '얼음']);
      if (fx.cloud > 0) chips.push(['c-cloud', '먹구름']);
      if (fx.confuse > 0) chips.push(['c-flip', '반전']);
      if (t.shields) chips.push(['c-shield', '방패 ×' + t.shields]);
      var cb = r.querySelector('.sb-bchips');
      cb.innerHTML = '';
      chips.forEach(function (c) { cb.appendChild(el('span', c[0], c[1])); });
      r.querySelector('.sb-bcount').textContent = t.rank ? '기록 ' + mmss(t.ms) : t.solved + '/' + t.total + ' · ' + t.members.length + '명';
    });
    Object.keys(bars).forEach(function (no) { if (!seen[no]) { bars[no].remove(); delete bars[no]; } });
  }

  // 왼쪽: 순위 변동 그래프 — 10초마다 남긴 순위(서버) + 지금 순위. 가로 = 게임 시간, 세로 = 순위(1위가 위)
  var NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  /** box: 그릴 곳 · b: { history, elapsedMs, limitMs, fit } (fit: 끝난 판 — 가로를 실제 걸린 시간에 맞춤) · teams: 지금 순위 순서 */
  function renderChart(box, b, teams) {
    var W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    var pts = (b.history || []).slice();
    var nowT = b.elapsedMs || 0;
    var cur = teams.map(function (t) { return t.no; });
    if (!pts.length || nowT > pts[pts.length - 1].t) pts.push({ t: nowT, order: cur });
    else pts[pts.length - 1] = { t: pts[pts.length - 1].t, order: cur };
    var n = Math.max(2, teams.length);
    var L = 70, R = 150, T = 64, Bm = 46; // T: 1위 클리어 이름표 자리 (0.14.0)
    var span = b.fit ? Math.max(nowT, 10000) : Math.max(b.limitMs || 0, nowT, 60000);
    var x = function (t) { return L + (W - L - R) * Math.min(1, t / span); };
    var y = function (rank) { return T + (H - T - Bm) * (rank - 1) / (n - 1); };
    var svg = svgEl('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H });
    // 눈금: 순위 줄 · 분
    for (var r = 1; r <= teams.length; r++) {
      svg.appendChild(svgEl('line', { x1: L, x2: W - R + 20, y1: y(r), y2: y(r), class: 'grid' }));
      svg.appendChild(svgEl('text', { x: L - 16, y: y(r) + 7, class: 'ylab', 'text-anchor': 'end' }, r + '위'));
    }
    var stepMin = span > 20 * 60000 ? 5 : span > 8 * 60000 ? 2 : 1;
    for (var m = 0; m * 60000 <= span; m += stepMin) {
      if (b.fit && m && x(span) - x(m * 60000) < 70) continue; // 끝 표시와 겹치면 뺀다
      svg.appendChild(svgEl('text', { x: x(m * 60000), y: H - 12, class: 'xlab', 'text-anchor': 'middle' }, m ? m + '분' : '시작'));
    }
    if (b.fit) svg.appendChild(svgEl('text', { x: x(span), y: H - 12, class: 'xlab', 'text-anchor': 'middle' }, '끝 ' + mmss(span)));
    // 선: 팀마다. 칸 사이는 부드러운 S자 (가운데에서 꺾임)
    // 0.14.0: 클리어한 팀은 그 순간의 자리에 등수 · 시간(1~3위 트로피)을 붙이고, 그 뒤 선은 회색
    var lines = svgEl('g', {}), heads = svgEl('g', {}), marks = svgEl('g', {});
    teams.forEach(function (t) {
      var done = t.clear != null ? t.clear : !!t.rank;
      var clear = done && t.rank && t.ms != null ? { rank: t.rank, ms: t.ms } : null;
      var ln = window.CGRankChart.lines(pts, t.no, clear, x, y);
      if (!ln) return;
      var c = teamColor(t.no);
      lines.appendChild(svgEl('path', { d: ln.on, class: 'ln-gap' }));
      if (ln.off) lines.appendChild(svgEl('path', { d: ln.off, class: 'ln-gap' }));
      lines.appendChild(svgEl('path', { d: ln.on, class: 'ln', stroke: c }));
      if (ln.off) lines.appendChild(svgEl('path', { d: ln.off, class: 'ln off' }));
      heads.appendChild(svgEl('circle', { cx: ln.last[0], cy: ln.last[1], r: 9, fill: c, class: 'dot' }));
      heads.appendChild(svgEl('text', { x: ln.last[0] + 18, y: ln.last[1] + 8, class: 'tlab' }, TEAMS.name(b.names, t.no)));
      if (ln.mark) marks.appendChild(window.CGRankChart.mark(svgEl, ln.mark, clear, { size: b.fit ? 17 : 20, W: W }));
    });
    svg.appendChild(lines);
    svg.appendChild(heads);
    svg.appendChild(marks);
    box.innerHTML = '';
    box.appendChild(svg);
  }

  var cards = {}; // 팀 번호 → { el, mini, cells }
  function renderPlay(b) {
    $('sb-time-label').textContent = '남은 시간';
    var flip = b.game === 'flip';
    $('sb-flip').hidden = !flip;
    $('sb-band').hidden = flip;
    if (flip) { $('sb-grid').hidden = true; $('sb-rankview').hidden = true; renderFlipPlay(b); return; }
    $('sb-band').hidden = false;
    var teams = b.teams.filter(function (t) { return t.cells; });
    teams.sort(function (a, c) {
      if (a.rank && c.rank) return a.rank - c.rank;
      if (a.rank) return -1;
      if (c.rank) return 1;
      return c.pct - a.pct || c.solved - a.solved || a.no - c.no;
    });
    var asRank = view === 'rank';
    $('sb-rankview').hidden = !asRank;
    $('sb-grid').hidden = asRank;
    if (asRank) { renderBars(teams); renderChart($('sb-chart'), b, teams); return; }
    var grid = $('sb-grid');
    var n = teams.length, cols = n <= 4 ? Math.max(1, n) : Math.ceil(n / 2), rows = n <= 4 ? 1 : 2;
    grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    grid.style.gridTemplateRows = 'repeat(' + rows + ', minmax(0, 1fr))';
    var seen = {};
    teams.forEach(function (t, k) {
      seen[t.no] = 1;
      var c = cards[t.no];
      if (!c) { c = cards[t.no] = makeCard(); grid.appendChild(c.el); }
      c.el.style.order = k;
      fillCard(c, t, k);
    });
    Object.keys(cards).forEach(function (no) { if (!seen[no]) { cards[no].el.remove(); delete cards[no]; } });
    sizeMinis();
  }

  function makeCard() {
    var e = el('section', 'sb-card');
    e.innerHTML = '<div class="sb-card-head"><span class="sb-rank"></span><span class="sb-name"></span><span class="sb-pct"></span></div>' +
      '<div class="sb-bar"><b></b></div><div class="sb-mini-wrap"><div class="sb-mini"></div><div class="sb-over" hidden><b></b><span></span></div></div>' +
      '<div class="sb-card-foot"></div><div class="sb-chips"></div>';
    return { el: e, mini: e.querySelector('.sb-mini'), wrap: e.querySelector('.sb-mini-wrap'), over: e.querySelector('.sb-over'), cells: '' };
  }

  function fillCard(c, t, k) {
    var e = c.el;
    e.classList.toggle('first', k === 0);
    e.querySelector('.sb-rank').textContent = t.rank ? t.rank : k + 1;
    e.querySelector('.sb-name').textContent = tl(t.no);
    var pct = e.querySelector('.sb-pct');
    pct.textContent = t.pct + '%';
    pct.classList.toggle('done', !!t.rank);
    var bar = e.querySelector('.sb-bar b');
    bar.style.width = t.pct + '%';
    bar.classList.toggle('done', !!t.rank);
    // 작은 판: 바뀐 칸만 고친다
    if (c.mini.children.length !== t.cells.length) {
      c.mini.innerHTML = '';
      for (var i = 0; i < t.cells.length; i++) c.mini.appendChild(document.createElement('i'));
      c.cells = '';
      c.rows = Math.ceil(t.cells.length / 12);
    }
    for (var j = 0; j < t.cells.length; j++) {
      if (c.cells[j] !== t.cells[j]) c.mini.children[j].className = t.cells[j] === '0' ? '' : 's' + t.cells[j];
    }
    c.cells = t.cells;
    // 가림막: 완성 > 얼음 > 먹구름 > (시간이 끝나 멈춘 팀)
    var fx = t.fx || {};
    var over = null;
    if (t.rank) over = ['clear', '클리어!', '기록 ' + mmss(t.ms)];
    else if (t.done) over = ['over', '끝', '진행률 ' + t.pct + '%'];
    else if (fx.freeze > 0) over = ['ice', '얼음!', Math.ceil(fx.freeze / 1000) + '초'];
    else if (fx.cloud > 0) over = ['cloud', '먹구름', Math.ceil(fx.cloud / 1000) + '초'];
    c.over.hidden = !over;
    if (over) { c.over.className = 'sb-over ' + over[0]; c.over.querySelector('b').textContent = over[1]; c.over.querySelector('span').textContent = over[2]; }
    // 팀원
    var foot = e.querySelector('.sb-card-foot');
    foot.innerHTML = '';
    t.members.slice(0, 10).forEach(function (p) { foot.appendChild(av(p)); });
    foot.appendChild(el('span', 'muted', t.members.length + '명 · ' + t.total + '블록'));
    // 효과 표시
    var chips = e.querySelector('.sb-chips');
    chips.innerHTML = '';
    function chip(cls, text) { chips.appendChild(el('span', cls, text)); }
    if (t.rank) chip('c-good', t.rank + '위 확정');
    if (t.cells.indexOf('B') >= 0) chip('c-boss', '보스 출현');
    if (fx.freeze > 0) chip('c-ice', '얼음 ' + Math.ceil(fx.freeze / 1000) + '초');
    if (fx.cloud > 0) chip('c-cloud', '먹구름 ' + Math.ceil(fx.cloud / 1000) + '초');
    if (fx.confuse > 0) chip('c-flip', '방향 반전 ' + Math.ceil(fx.confuse / 1000) + '초');
    if (fx.auto > 0) chip('c-good', '자동완성 ' + Math.ceil(fx.auto / 1000) + '초');
    if (t.shields) chip('c-shield', '방패 ×' + t.shields);
  }

  // 작은 판 칸 크기: 카드 안 빈 공간에 꼭 맞게
  function sizeMinis() {
    Object.keys(cards).forEach(function (no) {
      var c = cards[no];
      var w = c.wrap.clientWidth, h = c.wrap.clientHeight, rows = c.rows || 8, g = 3;
      if (!w || !h) return;
      var cw = Math.floor((w - 11 * g) / 12);
      var ch = Math.floor((h - (rows - 1) * g) / rows);
      cw = Math.max(6, Math.min(cw, Math.floor(ch * 1.6)));
      ch = Math.max(5, Math.min(ch, Math.floor(cw * 0.9)));
      c.mini.style.setProperty('--mc', cw + 'px');
      c.mini.style.setProperty('--mh', ch + 'px');
    });
  }

  // ── 0.16.0 플립 배틀 ──
  var FLIP_COLORS = ['#FF4655', '#2F80FF'];
  var fmap = { n: 0, cells: '', avs: {} };
  function renderFlipPlay(b) {
    var m = b.map;
    if (!m) return;
    var box = $('sb-fmap'), wrap = $('sb-fmap-wrap');
    if (fmap.n !== m.cells.length || fmap.cols !== m.cols) {
      box.innerHTML = '';
      for (var i = 0; i < m.cells.length; i++) box.appendChild(document.createElement('i'));
      fmap.n = m.cells.length; fmap.cols = m.cols; fmap.rows = m.rows; fmap.cells = '';
      $('sb-favs').innerHTML = ''; fmap.avs = {};
    }
    // 칸 크기: 맵 자리에 꼭 맞게 (정사각형)
    var g = m.cols > 16 ? 5 : 7;
    var W = wrap.clientWidth, H = wrap.clientHeight;
    var cs = Math.max(8, Math.floor(Math.min((W - (m.cols - 1) * g) / m.cols, (H - (m.rows - 1) * g) / m.rows)));
    box.style.gridTemplateColumns = 'repeat(' + m.cols + ', ' + cs + 'px)';
    box.style.gridAutoRows = cs + 'px';
    box.style.gap = g + 'px';
    box.style.setProperty('--cs', cs + 'px'); // 1.1.0: 아이템 블록 🎁 크기
    var CLS = { '1': 'r', '2': 'b', '0': 'it', a: 'r busy', b: 'b busy', c: 'it busy' }; // 1.1.0: 0 · c = 아이템 블록
    for (var j = 0; j < m.cells.length; j++) {
      var ch = m.cells[j];
      if (fmap.cells[j] !== ch) {
        var before = fmap.cells[j];
        box.children[j].className = CLS[ch] || '';
        // 색이 바뀐 칸은 한 번 튀게
        if (before && (before === '1' || before === 'a') !== (ch === '1' || ch === 'a')) { void box.children[j].offsetWidth; box.children[j].classList.add('pop'); }
      }
    }
    fmap.cells = m.cells;
    // 캐릭터 (맵 위에 작게, 팀 색 빛)
    var layer = $('sb-favs'), ox = box.offsetLeft, oy = box.offsetTop, seen = {};
    (b.players || []).forEach(function (p) {
      if (p.r == null) return;
      seen[p.id] = 1;
      var a = fmap.avs[p.id];
      if (!a) { a = fmap.avs[p.id] = av(p); a.classList.add('fav', 't' + (p.team || 0)); layer.appendChild(a); }
      var sz = Math.round(cs * 0.62);
      a.style.width = sz + 'px'; a.style.height = sz + 'px';
      a.style.transform = 'translate(' + (ox + p.c * (cs + g) + (cs - sz) / 2) + 'px,' + (oy + p.r * (cs + g) - sz * 0.35) + 'px)';
    });
    Object.keys(fmap.avs).forEach(function (id) { if (!seen[id]) { fmap.avs[id].remove(); delete fmap.avs[id]; } });
    // 블록 수 · 막대
    var c = b.counts || [0, 0], tot = c[0] + c[1] || 1, lead = c[0] > c[1] ? 1 : c[1] > c[0] ? 2 : 0;
    [1, 2].forEach(function (no) {
      var e = document.querySelector('.sb-fteam.t' + no);
      e.querySelector('.nm').textContent = tl(no).replace(/ 팀$/, '');
      e.querySelector('.num').textContent = c[no - 1];
      var t = b.teams.filter(function (x) { return x.no === no; })[0];
      e.querySelector('.cnt').textContent = (t ? t.members.length : 0) + '명';
      e.classList.toggle('lead', lead === no);
    });
    var bar = $('sb-fbar');
    bar.querySelector('.r').style.width = (c[0] / tot * 100) + '%';
    bar.querySelector('.b').style.width = (100 - c[0] / tot * 100) + '%';
    bar.classList.toggle('lead1', lead === 1);
    bar.classList.toggle('lead2', lead === 2);
    // 그래프: 5초마다 기록 + 지금 막대(깜빡). 다시 그려도 깜빡임 박자가 끊기지 않게 시계에 맞춘다
    var hist = (b.history || []).concat([{ t: b.elapsedMs || 0, c: c }]);
    var fc = $('sb-fchart');
    fc.innerHTML = '';
    if (window.CGFlipChart) fc.appendChild(window.CGFlipChart.svg(hist, { totalMs: b.limitMs, slotMs: b.snapMs, width: 600, height: 360, live: !b.paused, labels: true }));
    var now = fc.querySelector('.fc-now.live');
    if (now) now.style.animationDelay = -(Date.now() % 1000) + 'ms';
  }

  // 지난 판 결과 (플립 배틀): 승 · 패 · 무 + 블록 수 + 그래프
  function renderFlipResult(r) {
    $('sb-result-title').textContent = '지난 판 결과 · 플립 배틀';
    var ol = $('sb-result-list');
    ol.innerHTML = '';
    var withChart = !!(r.history && r.history.length);
    $('sb-wait').classList.toggle('has-chart', withChart);
    $('sb-result-chart').hidden = !withChart;
    [1, 2].forEach(function (no) {
      var t = r.teams.filter(function (x) { return x.no === no; })[0];
      if (!t) return;
      var li = el('li', t.win ? 'first' : '');
      li.appendChild(el('span', 'rk', t.win ? '승' : r.winner ? '패' : '무'));
      var sw = el('i', 'sb-sw'); sw.style.background = FLIP_COLORS[no - 1]; li.appendChild(sw);
      li.appendChild(el('b', null, tl(no, r.names).replace(/ 팀$/, '')));
      li.appendChild(el('span', null, t.blocks + '블록' + (t.out ? ' · 기권' : '')));
      ol.appendChild(li);
    });
    var box = $('sb-result-chart');
    box.innerHTML = '';
    if (withChart && window.CGFlipChart) box.appendChild(window.CGFlipChart.svg(r.history, { totalMs: r.limitMs, slotMs: r.snapMs, width: 560, height: 260, labels: true }));
  }

  function tick() {
    if (!B) return;
    var left = B.phase === 'playing' ? (B.paused ? B.remainMs : B.remainMs - (Date.now() - gotAt)) : B.limitMs;
    var t = $('sb-time');
    t.textContent = B.paused ? '멈춤' : mmss(left);
    // 시작 카운트다운 (v0.7.6): 시계 자리에 '준비 5'
    if (B.phase === 'playing' && B.countdownMs > 0) {
      var cdl = B.countdownMs - (Date.now() - gotAt);
      if (cdl > 0) { t.textContent = '준비 ' + Math.ceil(cdl / 1000); left = B.limitMs; }
    }
    t.classList.toggle('low', B.phase === 'playing' && !B.paused && left < 30000);
    t.classList.toggle('paused', !!B.paused);
    // 0.16.0: 남은 시간 막대 (게임 중에만)
    var tb = $('sb-timebar');
    tb.hidden = B.phase !== 'playing';
    if (!tb.hidden) {
      tb.firstChild.style.width = Math.max(0, Math.min(100, left / (B.limitMs || 1) * 100)) + '%';
      tb.classList.toggle('warn', left <= 60000 && left > 30000);
      tb.classList.toggle('low', left <= 30000);
      tb.classList.toggle('paused', !!B.paused);
    }
    // 마지막 10초 카운트다운
    var sec = Math.ceil(left / 1000);
    if (B.phase === 'playing' && !B.paused && sec >= 1 && sec <= 10 && sec !== lastTick) { lastTick = sec; play(sec <= 3 ? 'tickLast' : 'tick'); }
  }
  setInterval(tick, 250);
})();
