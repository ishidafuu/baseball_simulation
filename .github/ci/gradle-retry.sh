#!/usr/bin/env bash
# ./gradlew をまわし、「依存の取得の失敗」（Maven Central の混み合い 429・通信の途切れ）で
# 落ちたときだけ、少し待ってやり直す。検査の本物の失敗（assert で落ちた・組めない）はやり直さず、そのまま赤にする。
#
# 使い方（mobile/ で）: bash ../.github/ci/gradle-retry.sh :shared:jvmTest --console=plain
#
# - やり直しは最大2回（待ちは1分→3分）。取れた依存は ~/.gradle に残るので、2回目は足りない分だけ取りに行く
# - Gradle 自身の取り直しも増やす（3回→6回、最初の待ち1秒→2秒で倍々）
set -uo pipefail

waits=(60 180)
log="$(mktemp)"
# 依存の取得で落ちたときのログの印。Robolectric は検査の中で Android の部品を取りに行き、
# 落ちると MavenArtifactFetcher の名前が出る（どの検査も classMethod で落ちる）
network='status code 429|Too Many Requests|Could not GET|Could not HEAD|Could not download|Read timed out|Connect timed out|Connection reset|Remote host terminated|Premature end of Content|MavenArtifactFetcher'

attempt=1
while :; do
  ./gradlew "$@" \
    -Dorg.gradle.internal.repository.max.retries=6 \
    -Dorg.gradle.internal.repository.initial.backoff=2000 \
    2>&1 | tee "$log"
  status=${PIPESTATUS[0]}
  [ "$status" = 0 ] && exit 0
  if ! grep -qE "$network" "$log"; then
    echo "::notice::依存の取得の失敗ではないので、やり直さない（本物の失敗）"
    exit "$status"
  fi
  if [ "$attempt" -gt "${#waits[@]}" ]; then
    echo "::error::依存の取得が $attempt 回とも落ちた（Maven Central が混み合っている）。時間をおいて Re-run してください"
    exit "$status"
  fi
  wait=${waits[$((attempt - 1))]}
  echo "::warning::依存の取得で落ちた（$attempt 回目）。${wait}秒待ってやり直す"
  sleep "$wait"
  attempt=$((attempt + 1))
done
