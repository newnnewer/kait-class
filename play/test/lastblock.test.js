'use strict';
// 1.3.0 버저비터 · 마지막 블록 집착캐 — 마지막 블록을 잡고 있던 시간 · 깬 사람
const test = require('node:test');
const assert = require('node:assert');
const { Match, markLast } = require('../server/game/match');

function fakeIo() {
  const log = [];
  const room = { emit: (ev, data) => log.push({ ev, data }) };
  return { log, to: () => room };
}
function makeRoom() {
  const io = fakeIo();
  const ends = [];
  const room = new Match({
    io, channel: 'c', codes: ['print(1)'], bosses: [],
    s: { blocks: 24, occMs: 600000 }, onEnd: r => ends.push(r),
  });
  clearInterval(room.sweeper);
  const add = (id, bot) => {
    const p = { id, nick: 'n' + id, kind: 'cat', color: '#FFD23F', online: true, socketId: 's' + id, bot: !!bot };
    room.add(p);
    return p;
  };
  // i 번 칸만 남기고 모두 해결
  const leaveOnly = i => room.board.cells.forEach((c, k) => { if (k !== i) c.solved = true; });
  const stand = (p, i) => room.pos.set(p.id, { r: Math.floor(i / room.board.cols), c: i % room.board.cols });
  // 잡고 있던 시간을 꾸민다 (ms 전에 잡은 것처럼)
  const grabFor = (p, i, ms) => { stand(p, i); assert.ok(room.occupy(p).ok); room.occ.get(i).at = Date.now() - ms; };
  return { room, ends, add, leaveOnly, grabFor };
}

test('빌런이 오래 잡다 놓고 다른 사람이 깨면 — 깬 사람은 버저비터, 빌런은 집착캐', () => {
  const { room, ends, add, leaveOnly, grabFor } = makeRoom();
  const v = add('v'), h = add('h');
  leaveOnly(5);
  grabFor(v, 5, 47000); room.submit(v, 'wrong'); // 일부러 틀림
  grabFor(h, 5, 3000); room.submit(h, 'print(1)');
  const r = ends[0];
  assert.strictEqual(r.reason, 'clear');
  assert.strictEqual(r.last.cleared, true);
  assert.strictEqual(r.last.by, 'h');
  assert.strictEqual(r.last.holds[0].id, 'v');
  assert.ok(r.last.holds[0].ms >= 47000);
  const first = markLast(r.players, r.last, true);
  assert.strictEqual(first.find(p => p.id === 'h').buzzer, true);
  assert.ok(first.find(p => p.id === 'v').hold >= 47000);
  // 1위가 아니면 버저비터는 없고 집착캐만
  const second = markLast(r.players, r.last, false);
  assert.ok(!second.some(p => p.buzzer));
  assert.ok(second.find(p => p.id === 'v').hold >= 47000);
});

test('혼자 바로 깨면 버저비터만 (본인은 집착캐가 아님)', () => {
  const { room, ends, add, leaveOnly, grabFor } = makeRoom();
  const a = add('a'); add('b');
  leaveOnly(3);
  grabFor(a, 3, 2000); room.submit(a, 'print(1)');
  const m = markLast(ends[0].players, ends[0].last, true);
  assert.strictEqual(m.find(p => p.id === 'a').buzzer, true);
  assert.ok(!m.some(p => p.hold));
});

test('한 블록 남기고 시간이 끝나면 — 끝날 때 잡고 있던 시간까지 더해 집착캐, 버저비터 없음', () => {
  const { room, ends, add, leaveOnly, grabFor } = makeRoom();
  const v = add('v'), b = add('b', true); // b 는 비트
  leaveOnly(7);
  grabFor(b, 7, 5000); room.release(b, 'esc');
  grabFor(v, 7, 30000); // 끝날 때까지 쥐고 있음
  room.finish('time');
  const r = ends[0];
  assert.strictEqual(r.last.cleared, false);
  assert.strictEqual(r.last.by, null);
  const m = markLast(r.players, r.last, true);
  assert.ok(!m.some(p => p.buzzer));
  assert.ok(m.find(p => p.id === 'v').hold >= 30000);
  assert.ok(!m.find(p => p.id === 'b').hold);
});

test('두 블록 이상 남으면 마지막 블록이 없다 · 나간 집착캐도 목록에 남는다', () => {
  const { room, ends, add, grabFor } = makeRoom();
  const a = add('a');
  grabFor(a, 1, 9000); room.release(a, 'esc');
  room.finish('time');
  assert.strictEqual(ends[0].last, null);

  const t = makeRoom();
  const v = t.add('v'); t.add('k');
  t.leaveOnly(2);
  t.grabFor(v, 2, 20000); t.room.release(v, 'esc');
  t.room.remove ? t.room.remove(v) : t.room.leave(v);
  t.room.finish('time');
  const m = markLast(t.ends[0].players, t.ends[0].last, true);
  const left = m.find(p => p.id === 'v');
  assert.ok(left && left.left && left.hold >= 20000);
});

test('일시정지 동안은 잡고 있던 시간에 넣지 않는다', () => {
  const { room, ends, add, leaveOnly, grabFor } = makeRoom();
  const v = add('v');
  leaveOnly(4);
  grabFor(v, 4, 70000);   // 70초 전에 잡았고
  room.pause();
  room.pausedAt -= 60000; // 그중 1분 동안 멈춰 있었던 것처럼
  room.resume();
  room.finish('stop');
  const ms = ends[0].last.holds[0].ms;
  assert.ok(ms >= 10000 && ms < 20000, String(ms));
});
