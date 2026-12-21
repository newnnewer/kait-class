/**
 * 1.3.0 블록 러시 결과 랭킹 — 학생 결과 창 · 전광판이 함께 쓴다
 *   CGRank.rows(r)  → [{ rank, nick, kind, color, bot, left, solved, team, buzzer, hold }]  깬 블록 많은 순 (같으면 같은 등수)
 *     r: 팀 대전 결과({ teams:[{ no, members }] }) 또는 협동 결과({ players })
 *   CGRank.sec(ms)  → '47초'
 *   서버가 붙여 보내는 표시: buzzer(1위 팀이 클리어했을 때 마지막 블록을 깬 사람) · hold(마지막 블록 집착캐 — 잡고 있던 ms)
 */
(function () {
  function rows(r) {
    var list = [];
    if (r && r.teams) {
      r.teams.forEach(function (t) {
        (t.members || []).forEach(function (p) { list.push(copy(p, t.no)); });
      });
    } else if (r && r.players) {
      r.players.forEach(function (p) { list.push(copy(p, 0)); });
    }
    // 블록 많은 순 · 같으면 사람 먼저
    list.sort(function (a, b) { return b.solved - a.solved || (a.bot ? 1 : 0) - (b.bot ? 1 : 0); });
    var rank = 0;
    list.forEach(function (x, k) {
      if (k === 0 || x.solved !== list[k - 1].solved) rank = k + 1;
      x.rank = rank;
    });
    return list;
  }
  function copy(p, team) {
    return { nick: p.nick, kind: p.kind, color: p.color, bot: !!p.bot, left: !!p.left, solved: p.solved || 0, team: team,
      buzzer: !!p.buzzer, hold: p.hold || 0, speed: p.speed || 0 };
  }
  function sec(ms) { return Math.max(1, Math.round((ms || 0) / 1000)) + '초'; }

  var api = { rows: rows, sec: sec };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.CGRank = api;
})();
