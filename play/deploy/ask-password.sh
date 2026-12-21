#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
#  KAIT-PLAY 교사 화면 비밀번호를 직접 정한다 — 처음 설치 끝에 설치 스크립트가 부른다
#  (KAIT-CLASS 의 install.sh · play/install.sh).
#
#  ● 입력하는 글자는 화면에 보이지 않고, 두 번 입력받는다.
#  ● 그냥 Enter 를 치면 건너뛴다 — 설치가 자동으로 만든 비밀번호를 그대로 쓴다.
#  ● 정한 비밀번호는 암호화해서 data/game.db 에 저장된다 (scripts/admin-password.js).
#    그때부터 .env 의 처음 비밀번호(ADMIN_PASSWORD)는 쓰이지 않는다.
#  ● 끝남 값: 0 = 정함, 2 = 건너뜀, 1 = 못 정함(입력을 받을 수 없음 · 저장 실패)
#
#  혼자 실행해도 된다(지금 교사 화면 비밀번호가 바뀐다):
#      sudo bash play/deploy/ask-password.sh
# ═══════════════════════════════════════════════════════════════
set -uo pipefail

MIN=6          # server/admin/auth.js 의 MIN_LEN 과 같게
NAME=kait-play # 컨테이너 이름

{ [[ -r /dev/tty ]] && { : < /dev/tty; } 2>/dev/null; } || exit 1

ask() {  # ask "물음" → 답을 REPLY 에 (화면에 보이지 않게)
  printf '%s' "$1" > /dev/tty
  IFS= read -rs REPLY < /dev/tty || return 1
  echo > /dev/tty
}

for _ in 1 2 3 4 5; do
  ask "  KAIT-PLAY 교사 화면 비밀번호 (${MIN}자 이상, 그냥 Enter = 자동으로 만든 것 쓰기): " || exit 1
  pw=$REPLY
  [[ -z "$pw" ]] && exit 2
  if (( ${#pw} < MIN )) || [[ "$pw" =~ [[:space:]] ]]; then
    echo "  ${MIN}자 이상, 띄어쓰기 없이 정해 주세요."
    continue
  fi
  ask "  한 번 더: " || exit 1
  if [[ "$REPLY" != "$pw" ]]; then
    echo "  두 번 입력한 값이 다릅니다. 다시 입력해 주세요."
    continue
  fi
  # 비밀번호를 다시 보여 주지 않도록 출력은 버린다
  if docker exec "$NAME" node scripts/admin-password.js "$pw" > /dev/null 2>&1; then
    echo "  정했습니다. 교사 화면(/play/teacher)에서 이 비밀번호로 로그인하세요."
    exit 0
  fi
  echo "  비밀번호를 저장하지 못했습니다 (KAIT-PLAY 가 켜져 있는지 확인: sudo docker ps)."
  exit 1
done
echo "  비밀번호를 정하지 못했습니다."
exit 1
