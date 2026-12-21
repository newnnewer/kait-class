'use strict';
// 1.3.0 타자 속도 (게이지 · 랭킹) — 빼는 시간 · 랭킹 탭
const test = require('node:test');
const assert = require('node:assert');
const { DatabaseSync } = require('node:sqlite');
const { Match, speedRank } = require('../server/game/match');
const { Ranking, periodStart } = require('../server/ranking');

function make(s) {
  const log = [];
  const io = { to: () => ({ emit: (ev, data) => log.push({ ev, data }) }) };
  const ends = [];
  const m = new Match({ io, channel: 'c', codes: ['print(1)'], bosses: [], s: Object.assign({ blocks: 24, occMs: 600000 }, s), onEnd: r => ends.push(r) });
  clearInterval(m.sweeper);
  const add = (id, bot) => { const p = { id, nick: 'n' + id, kind: 'cat', color: '#FFD23F', online: true, socketId: 's' + id, bot: !!bot }; m.add(p); return p; };
  // ms 만큼 시간이 흐른 것처럼 (지난 구간을 세게 한 뒤 시계를 뒤로)
  const pass = ms => { m.spdTick(); for (const e of m.spd.values()) e.last -= ms; m.spdTick(); };
  const solve = (p, i) => { m.pos.set(p.id, { r: Math.floor(i / m.board.cols), c: i % m.board.cols }); assert.ok(m.occupy(p).ok); return m.submit(p, 'print(1)'); };
  return { m, ends, add, pass, solve };
}

test('타자 속도 = 직접 친 글자 수 ÷ 게임에 있던 시간 · 비트는 재지 않음', () => {
  const { m, add, pass, solve } = make();
  const a = add('a'); add('b', true);
  pass(30000);
  solve(a, 0); solve(a, 1); solve(a, 2);          // print(1) = 8글자 × 3
  const v = m.spdOf('a');
  assert.strictEqual(v.chars, 24);
  assert.strictEqual(v.typed, 3);
  assert.ok(v.speed >= 47 && v.speed <= 48, String(v.speed)); // 24글자 / 0.5분
  assert.ok(!m.spd.has('b'));
  m.stop();
});

test('빼는 시간: 얼음 · 먹구름 · 일시정지 · 접속 끊김 · 깰 블록 없음 / 빼지 않는 시간: 혼란', () => {
  const { m, add, pass } = make();
  const a = add('a'), b = add('b');
  pass(10000);
  const at = () => Math.round(m.spd.get('a').ms / 1000);
  assert.strictEqual(at(), 10);
  m.fx.freeze = Date.now() + 999999; pass(5000); m.fx.freeze = 0;      // 얼음 · 자폭
  m.fx.cloud = Date.now() + 999999; pass(5000); m.fx.cloud = 0;        // 먹구름
  assert.strictEqual(at(), 10);
  m.fx.confuse = Date.now() + 999999; pass(5000); m.fx.confuse = 0;    // 혼란 · 방향 반전은 그대로 셈
  assert.strictEqual(at(), 15);
  m.pause(); pass(5000); m.resume();
  assert.strictEqual(at(), 15);
  a.online = false; pass(5000); a.online = true;
  assert.strictEqual(at(), 15);
  // 남은 블록 하나를 b 가 잡고 있으면 a 는 깰 블록이 없다 (b 는 치는 중이라 셈)
  m.board.cells.forEach((c, i) => { if (i > 0) c.solved = true; });
  m.pos.set('b', { r: 0, c: 0 }); m.occupy(b);
  const bBefore = m.spd.get('b').ms;
  pass(5000);
  assert.strictEqual(at(), 15);
  assert.ok(m.spd.get('b').ms - bBefore >= 5000);
  m.stop();
});

test('아이템이 대신 깬 블록 · 자동완성으로 깬 블록은 그 블록에 쓴 시간을 뺀다 (자동완성은 글자도)', () => {
  const { m, add, pass } = make();
  const a = add('a');
  pass(10000);
  m.pos.set('a', { r: 0, c: 0 }); m.occupy(a);
  m.occ.get(0).at = Date.now() - 4000;           // 4초 전에 잡음
  m.itemSolve([0], a, 'bomb');
  assert.strictEqual(Math.round(m.spd.get('a').ms / 1000), 6);
  assert.strictEqual(m.spd.get('a').chars, 0);
  m.pos.set('a', { r: 0, c: 1 }); m.occupy(a);
  m.occ.get(1).at = Date.now() - 2000;
  m.fx.auto = Date.now() + 99999;
  m.submit(a, 'print(1)');
  assert.strictEqual(Math.round(m.spd.get('a').ms / 1000), 4);
  assert.deepStrictEqual([m.spd.get('a').chars, m.spd.get('a').typed], [0, 0]);
  m.stop();
});

test('끝나면 10블록 이상 깬 사람만 랭킹에 · 결과에 속도와 순위', () => {
  const sql = new DatabaseSync(':memory:');
  const rk = new Ranking(sql);
  speedRank.record = r => rk.record(r); speedRank.tops = () => rk.tops();
  try {
    const { m, ends, add, pass, solve } = make();
    const a = add('a'), b = add('b');
    pass(60000);
    for (let i = 0; i < 10; i++) solve(a, i);
    for (let i = 10; i < 15; i++) solve(b, i);
    assert.deepStrictEqual(m.snapshot('a').tops, { day: 0, week: 0, month: 0 });
    m.finish('time');
    const pa = ends[0].players.find(p => p.id === 'a'), pb = ends[0].players.find(p => p.id === 'b');
    assert.ok(pa.speed >= 79 && pa.speed <= 80, String(pa.speed)); // 80글자 / 1분
    assert.deepStrictEqual(pa.ranks, { day: 1, week: 1, month: 1 });
    assert.ok(pb.speed > 0 && !pb.ranks);
    assert.strictEqual(rk.top('day').length, 1);
    assert.strictEqual(rk.tops().day, pa.speed);
  } finally { speedRank.record = null; speedRank.tops = null; }
});

test('랭킹: 한국 시간 기준 일간 · 주간 · 월간 · 동점은 먼저 세운 기록이 위 · 지우기', () => {
  // 2026-12-21(월) 10:00 KST
  let now = Date.UTC(2026, 11, 21, 1, 0, 0);
  const rk = new Ranking(new DatabaseSync(':memory:'), { now: () => now, keep: 3 });
  assert.strictEqual(new Date(periodStart('week', now) + 9 * 3600000).getUTCDay(), 1);
  const rec = (nick, speed) => rk.record({ nick, kind: 'cat', color: '#fff', speed, blocks: 12, chars: 100, mode: 'free' });
  now = Date.UTC(2026, 11, 5, 3); rec('월초', 300);               // 12월 5일 — 이번 달
  now = Date.UTC(2026, 10, 25, 3); rec('지난달', 400);            // 11월 25일
  now = Date.UTC(2026, 11, 21, 1);
  const a = rec('가', 200), b = rec('나', 200);
  assert.deepStrictEqual([a.ranks.day, b.ranks.day, a.ranks.month], [1, 2, 2]);
  assert.deepStrictEqual(rk.tops(), { day: 200, week: 200, month: 300 });
  assert.deepStrictEqual(rk.top('month').map(x => x.nick), ['월초', '가', '나']);
  rec('다', 150); 
  assert.strictEqual(rec('라', 100).ranks.day, null);            // 상위 3 밖
  assert.ok(rk.remove(a.id));
  assert.strictEqual(rk.top('day')[0].nick, '나');
  assert.strictEqual(rk.clear('day'), 3);
  assert.strictEqual(rk.top('month').length, 1);
  now += 41 * 24 * 3600000; rk.cleanup();
  assert.strictEqual(rk.count('month'), 0);
});
