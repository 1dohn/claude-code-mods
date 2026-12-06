#!/bin/sh
# Runs every proof of the mods' hidden rules. Ends with 0 only if all of them hold.
#   1. lean/          the Lean proofs (no `sorry` allowed), then the models' tables (Dump.lean)
#   2. conform/*.ts   the real code against the models' tables, every case (node)
#   3. tla/*.cfg      every TLA+ model, every reachable state
#        X.cfg         must hold
#        X.broken.cfg  the code before its fix: must be violated
#        X.open.cfg    a known counterexample left open (see RESULTS.md): must be violated
# Needs: node, `brew install openjdk elan-init`. The TLA+ jar is fetched into .cache/ if missing.
set -u
cd "$(dirname "$0")"
export PATH="$HOME/.nvm/versions/node/v22.15.0/bin:/opt/homebrew/bin:$PATH"
JAVA=/opt/homebrew/opt/openjdk/bin/java
JAR="$PWD/.cache/tla2tools.jar"
bad=0
say() { printf '%-8s %s\n' "$1" "$2"; }

mkdir -p .cache
[ -f "$JAR" ] || curl -sL -o "$JAR" https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar

if (cd lean && lake build > ../.cache/lean.log 2>&1); then
  if grep -rn --include='*.lean' -w 'sorry' lean/Proofs lean/Proofs.lean; then say FAILED "lean: a sorry is left"; bad=1
  else say ok "lean  ($(grep -rhc '^theorem\|^  theorem' lean/Proofs | paste -sd+ - | bc) theorems)"; fi
else
  say FAILED lean; tail -30 .cache/lean.log; bad=1
fi
(cd lean && lake env lean --run Dump.lean > ../.cache/lean-dump.txt 2>> ../.cache/lean.log) || { say FAILED "lean: the models' tables"; bad=1; }

# A copy of pixel-office with its two drawing caches off (`still`, the drawn people), for conform/pixel-office-draw.ts.
mkdir -p .cache/nocache
cp -R ../pixel-office/hooks ../pixel-office/types ../pixel-office/tests .cache/nocache/
sed 's/if (fb.clip) return draw(fb)/return draw(fb)/' ../pixel-office/hooks/gfx/fb.ts > .cache/nocache/hooks/gfx/fb.ts
sed 's/px = drawn.get(key)/px = undefined/' ../pixel-office/hooks/art/people.ts > .cache/nocache/hooks/art/people.ts
if cmp -s ../pixel-office/hooks/gfx/fb.ts .cache/nocache/hooks/gfx/fb.ts || cmp -s ../pixel-office/hooks/art/people.ts .cache/nocache/hooks/art/people.ts; then
  say FAILED "the caches' code changed: the no-cache copy is no longer without them (run.sh)"; bad=1
fi

for f in conform/*.ts; do
  case "$f" in */lib.ts|*/stub.ts) continue ;; esac
  out=".cache/$(basename "$f" .ts).cjs"
  if npx -y esbuild@0.24.0 "$f" --bundle --platform=node --format=cjs --log-level=error --outfile="$out" \
      --alias:claude-code=./conform/stub.ts --alias:claude-code/testing=./conform/stub.ts && node "$out" > ".cache/$(basename "$f" .ts).log" 2>&1; then
    say ok "$f  ($(tail -1 ".cache/$(basename "$f" .ts).log"))"
  else
    say FAILED "$f"; tail -15 ".cache/$(basename "$f" .ts).log"; bad=1
  fi
done

# The office's own fuzz, on 100 seeded days of 2 500 ticks: with pixel-office-sim.ts, the "seeds" rows of RESULTS.md.
if npx -y esbuild@0.24.0 ../pixel-office/tools/fuzz.ts --bundle --platform=node --format=cjs --log-level=error --outfile=.cache/fuzz.cjs \
    && node .cache/fuzz.cjs 2500 100 > .cache/fuzz.log 2>&1 && grep -q '^every rule held' .cache/fuzz.log; then
  say ok "pixel-office/tools/fuzz.ts  (100 days: every rule held)"
else
  say FAILED "pixel-office/tools/fuzz.ts"; grep -A6 BROKEN .cache/fuzz.log | head -30; bad=1
fi

for cfg in tla/*.cfg; do
  [ -f "$cfg" ] || continue
  name=$(basename "$cfg" .cfg); spec=${name%%.*}
  log="$PWD/.cache/$name.tlc.log"
  (cd tla && "$JAVA" -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers auto -config "$name.cfg" \
      -metadir "../.cache/states/$name" "$spec.tla" > "$log" 2>&1)
  states=$(grep -o '[0-9]* distinct states found' "$log" | tail -1)
  case "$name" in
    *.broken|*.open)
      if grep -q 'is violated\|Deadlock reached' "$log"; then say ok "$cfg  (violated, as it must be)"
      else say FAILED "$cfg  (expected a counterexample)"; bad=1; fi ;;
    *)
      if grep -q 'No error has been found' "$log"; then say ok "$cfg  ($states)"
      else say FAILED "$cfg"; grep -A40 'Error:' "$log" | head -60; bad=1; fi ;;
  esac
done
rm -rf .cache/states
[ $bad = 0 ] && echo "all proofs hold" || echo "SOME PROOFS FAILED"
exit $bad
