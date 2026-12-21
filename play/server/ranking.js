'use strict';
// 1.3.0 블록 러시 타자 속도 랭킹 (원소콕 랭킹을 옮김)
//  · 로그인이 없다 — 판이 끝날 때의 닉네임 · 캐릭터로 한 줄. 같은 학생이 여러 줄일 수 있다. 플립 배틀은 넣지 않는다.
//  · 기준은 타자 속도(타/분). 자유 플레이 · 공식전 기록을 한 랭킹에 (mode 로 구분만).
//  · 일간 · 주간 · 월간 탭, 한국 시간: 일간 = 오늘 0시부터, 주간 = 이번 주 월요일 0시부터, 월간 = 이번 달 1일 0시부터.
//  · 최근 keepDays 일(40) 기록을 남기고 탭마다 상위 keep 개(50). 속도가 같으면 먼저 세운 기록이 위.
//  · stats.db 에 둔다 — 체험 서버의 매일 되돌리기(game.db)에도 남게.

const DAY = 24 * 60 * 60 * 1000;
const KST = 9 * 60 * 60 * 1000;
const PERIODS = ['day', 'week', 'month'];
const MIN_BLOCKS = 10; // 한 판에서 직접 쳐서 깬 블록이 이보다 적으면 랭킹에 넣지 않는다

/** 기간이 시작하는 시각(ms) — 서버 시간대와 상관없이 한국 시간으로 */
function periodStart(period, now) {
  const k = now + KST;
  const dayNo = Math.floor(k / DAY); // 1970-01-01 은 목요일
  if (period === 'week') return (dayNo - (dayNo + 3) % 7) * DAY - KST;
  if (period === 'month') { const d = new Date(k); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - KST; }
  return dayNo * DAY - KST;
}

class Ranking {
  constructor(sql, opts) {
    const o = opts || {};
    this.keep = Math.max(1, o.keep || 50);
    this.keepDays = Math.max(32, o.keepDays || 40); // 월간 탭이 끊기지 않게 32일보다 짧게는 못 한다
    this.now = o.now || Date.now;
    sql.exec(`
      CREATE TABLE IF NOT EXISTS speed_ranking (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nick TEXT NOT NULL, kind TEXT NOT NULL, color TEXT NOT NULL,
        speed INTEGER NOT NULL, blocks INTEGER NOT NULL, chars INTEGER NOT NULL,
        mode TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS speed_ranking_at ON speed_ranking(created_at);
    `);
    this.add = sql.prepare('INSERT INTO speed_ranking(nick, kind, color, speed, blocks, chars, mode, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)');
    this.above = sql.prepare('SELECT COUNT(*) AS n FROM speed_ranking WHERE created_at >= ? AND (speed > ? OR (speed = ? AND id < ?))');
    this.prune = sql.prepare('DELETE FROM speed_ranking WHERE created_at < ?');
    this.list = sql.prepare('SELECT * FROM speed_ranking WHERE created_at >= ? ORDER BY speed DESC, id ASC LIMIT ?');
    this.best = sql.prepare('SELECT MAX(speed) AS s FROM speed_ranking WHERE created_at >= ?');
    this.del = sql.prepare('DELETE FROM speed_ranking WHERE id = ?');
    this.countFrom = sql.prepare('SELECT COUNT(*) AS n FROM speed_ranking WHERE created_at >= ?');
    this.delFrom = sql.prepare('DELETE FROM speed_ranking WHERE created_at >= ?');
    this.cleanup();
  }

  cleanup() { this.prune.run(this.now() - this.keepDays * DAY); }

  /** 한 판 기록 → { id, ranks: { day, week, month } } — 그 탭 상위 keep 안이면 순위, 밖이면 null */
  record(r) {
    const now = this.now();
    const speed = r.speed | 0;
    const res = this.add.run(String(r.nick), String(r.kind), String(r.color), speed, r.blocks | 0, r.chars | 0, r.mode === 'class' ? 'class' : 'free', now);
    const id = Number(res.lastInsertRowid);
    const ranks = {};
    for (const p of PERIODS) {
      const n = this.above.get(periodStart(p, now), speed, speed, id).n + 1;
      ranks[p] = n <= this.keep ? n : null;
    }
    this.cleanup();
    return { id, ranks };
  }

  /** 탭마다 1위 속도 (게임 화면 게이지의 눈금) — 기록이 없으면 0 */
  tops() {
    const now = this.now(), out = {};
    for (const p of PERIODS) out[p] = this.best.get(periodStart(p, now)).s || 0;
    return out;
  }

  remove(id) { return Number(this.del.run(Number(id)).changes) > 0; }
  count(period) { return this.countFrom.get(periodStart(PERIODS.includes(period) ? period : 'day', this.now())).n; }
  /** 그 탭 기간의 기록을 모두 지운다 — 월간을 지우면 오늘 · 이번 주 것도 사라진다 */
  clear(period) { return PERIODS.includes(period) ? Number(this.delFrom.run(periodStart(period, this.now())).changes) : 0; }

  top(period) {
    const p = PERIODS.includes(period) ? period : 'day';
    return this.list.all(periodStart(p, this.now()), this.keep).map((r, i) => ({
      rank: i + 1, id: r.id, nick: r.nick, kind: r.kind, color: r.color, speed: r.speed, blocks: r.blocks, mode: r.mode, at: r.created_at,
    }));
  }
}

module.exports = { Ranking, periodStart, PERIODS, MIN_BLOCKS };
