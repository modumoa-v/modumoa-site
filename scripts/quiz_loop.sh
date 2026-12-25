#!/usr/bin/env bash
# 퀴즈 정답을 한 번 켜진 김에 약 50분 동안 정해진 시각마다 다시 확인한다 (.github/workflows/quiz-sync.yml 이 부른다).
# 매시 1분·11분·21분…에 확인하고, 새 정답이 거의 없는 새벽 2~5시대와 밤 10~11시대는 30분마다 확인한다.
# 확인할 때마다 저장소의 새 글을 받아 오므로 데일리 글에 적은 정답도 다음 차례에 올라간다.
#
# 시험: QUIZ_DRY=1 이면 --dry-run 으로만 돌고 저장소도 새로 받지 않는다.
#       QUIZ_LOOP_S(전체 초) · QUIZ_STEP_S(간격 초) · QUIZ_ARGS(더 넘길 옵션)로 짧게 돌려 볼 수 있다.
set -uo pipefail

main() { # 도는 사이에 이 파일이 새것으로 바뀌어도 탈이 없게 통째로 읽은 뒤 돈다
  local end=$(( $(date +%s) + ${QUIZ_LOOP_S:-3000} )) rounds=0 failed=0 step offset now next hour
  local py=${QUIZ_PYTHON:-python3}
  while :; do
    if [ -z "${QUIZ_DRY:-}" ] && [ "$rounds" -gt 0 ]; then
      git fetch -q --depth 1 origin "${GITHUB_REF_NAME:-main}" && git reset -q --hard FETCH_HEAD || echo "::warning::quiz-loop: 새 글을 받지 못해 있던 것으로 진행"
    fi
    rounds=$((rounds + 1))
    echo "── $(TZ=UTC-9 date '+%H:%M:%S') KST · ${rounds}번째 확인"
    # shellcheck disable=SC2086
    "$py" -I -X utf8 scripts/sync_quiz_kv.py ${QUIZ_DRY:+--dry-run} ${QUIZ_ARGS:-} || failed=$((failed + 1))

    hour=$(TZ=UTC-9 date +%H)
    case $hour in 22 | 23 | 02 | 03 | 04 | 05) step=1800 ;; *) step=600 ;; esac
    step=${QUIZ_STEP_S:-$step}
    offset=$((step >= 600 ? 60 : 0)) # 정각에 올라온 것까지 담기게 1분 뒤에 본다
    now=$(date +%s)
    next=$((((now - offset) / step + 1) * step + offset))
    [ "$next" -ge "$end" ] && break
    sleep $((next - now))
  done
  echo "quiz-loop: ${rounds}번 확인, 실패 ${failed}번"
  [ "$failed" -lt "$rounds" ] # 한 번도 성공하지 못했을 때만 실패로 표시한다 (GitHub 가 메일로 알린다)
}

main "$@"
exit $?
