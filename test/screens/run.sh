#!/bin/bash
# Uses the whole app in a real browser, with Windows and Android simulated: all screens, the page tests and the core's tests at once.
#   npm run check                 everything
#   npm run check -- 'phone-.*'   only the checks with such a name
# What fails is run again on its own, because a busy computer can be too slow for the ones that watch movement.
# Needs Playwright with Chromium. Pictures end up in $OUT.
export T=$(cd "$(dirname "$0")" && pwd); R=$(cd "$T/../.." && pwd)
export OUT=${OUT:-${TMPDIR:-/tmp}/ambren-screens} NODE_PATH=${NODE_PATH:-$(npm root -g)}
mkdir -p "$OUT/log"; start=$(date +%s)

list() {
  echo "core cd '$R/src-tauri' && cargo test --locked"
  echo "pages cd '$R' && node --test test/*.test.js"
  for n in p1 m1 m2 m3 m4 k1 k2 k3 k4 k6 big c1 c2 n1 n2 n3 n5 n8 p3 x8; do echo "$n node t4.js ./$n.js"; done
  for n in k5 v4a v4b $(cd "$T" && ls new-*.js 2>/dev/null | sed 's/\.js$//'); do echo "$n PAGES=1 node t4.js ./$n.js"; done
  echo "c5 node t5.js ./c5.js"; echo "n4 node t6.js ./n4.js"
  for n in n6 n7 p2; do echo "$n node t7.js ./$n.js"; done
  for f in "$T"/phone-*.js "$T/first-steps.js"; do n=$(basename "$f" .js); [ $n = phone-alone ] || echo "$n node $n.js"; done
  echo "alone-both X=1 node phone-alone.js"
  echo "alone-give BRING=0 node phone-alone.js"
  echo "alone-later GIVE=0 LATER=1 node phone-alone.js"
  echo "alone-none GIVE=0 BRING=0 node phone-alone.js"
  echo "whole-app node sim.js"
}

one() {
  local name=${1%% *} what=${1#* } s=$(date +%s) code
  mkdir -p "$OUT/$name"; cd "$OUT/$name"
  what=$(sed -E "s#node (t[0-9]|[a-z-]+)\.js#timeout 170 node \"$T/\1.js\"#" <<< "$what")
  bash -c "$what" > "$OUT/log/$name.txt" 2>&1; code=$?
  grep -qE 'FAIL|SMALL PAGE|^ERR|^not ok|panicked' "$OUT/log/$name.txt" && code=1
  echo "$code $(($(date +%s) - s))s $name"
}
export -f one

list | grep -E "^(${1:-.*}) " > "$OUT/jobs"
tr '\n' '\0' < "$OUT/jobs" | xargs -0 -P "${P:-5}" -I{} bash -c 'one "$1"' _ {} > "$OUT/result"
bad=0
for n in $(awk '$1 != 0 { print $3 }' "$OUT/result"); do
  again=$(one "$(grep "^$n " "$OUT/jobs")"); echo "again: $again"
  if [ "${again%% *}" != 0 ]; then bad=$((bad + 1)); tail -c 1200 "$OUT/log/$n.txt"; fi
done
echo "$(wc -l < "$OUT/result") checks, $bad failed, $(($(date +%s) - start)) s"
[ $bad = 0 ]
