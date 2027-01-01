#!/usr/bin/env bash
# Browser test suites against LOCAL emulators. Never production.
#
#   bash e2e/run.sh              all suites
#   bash e2e/run.sh quiz store   only these
#
# What it does: starts the Firebase Auth and Firestore emulators (project
# "demo-warfare", which cannot be a real project) and a development server
# wired to them (src/lib/testEmulator.ts), runs each suite in a real browser,
# prints one line per suite, and stops everything it started. Exit code 0
# only if every suite ran and every check passed.
#
# Safety: it refuses to start if anything is already listening on the ports
# it needs, so the suites can only ever talk to the server this script
# started. It sets no production credentials and reads none.
#
# Needs: Node, Java (for the emulators), and Playwright with Chromium
# (cd e2e && npm install && npx playwright install chromium).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
ROOT="$(pwd)"
OUT="$ROOT/e2e/.out"
ALL="quiz store flow yours pubtheme intro chal tour tourdev paid built reset reset2 deltest ongoing workout superset builder lists stats trainer coach healthweb nutrition progressbody chalplay tracking"
SUITES="${*:-$ALL}"
APP_PORT=3000; FS_PORT=8080; AUTH_PORT=9099
SUITE_TIMEOUT="${E2E_SUITE_TIMEOUT:-900}"

for s in $SUITES; do [ -f "e2e/suites/$s.js" ] || { echo "No such suite: $s"; exit 2; }; done

listening() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
for p in $APP_PORT $FS_PORT $AUTH_PORT; do
  if listening "$p"; then
    echo "Port $p is already in use. Refusing to run: the suites must only talk to the server this script starts."
    echo "Stop whatever is using it (never run this on the production server) and try again."
    exit 2
  fi
done

rm -rf "$OUT"; mkdir -p "$OUT"
PIDS=""
cleanup() {
  for pid in $PIDS; do kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null; done
  sleep 2
  for pid in $PIDS; do kill -KILL -- "-$pid" 2>/dev/null || true; done
}
trap cleanup EXIT INT TERM

echo "==> Starting the Firebase emulators (auth, firestore)"
setsid npx --yes firebase-tools@13 emulators:start --only auth,firestore --project demo-warfare > "$OUT/emulators.log" 2>&1 &
PIDS="$PIDS $!"

echo "==> Starting the development server against the emulators"
# Every value the app needs, set here so no .env file of a real project is used.
env \
  NEXT_PUBLIC_WF_EMU=1 \
  NEXT_PUBLIC_FIREBASE_API_KEY=demo-key \
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-warfare.firebaseapp.com \
  NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-warfare \
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-warfare.appspot.com \
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1 \
  NEXT_PUBLIC_FIREBASE_APP_ID=1:1:web:1 \
  FIRESTORE_EMULATOR_HOST=127.0.0.1:$FS_PORT \
  FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:$AUTH_PORT \
  FIREBASE_PROJECT_ID=demo-warfare FIREBASE_CLIENT_EMAIL= FIREBASE_PRIVATE_KEY= \
  NEXT_TELEMETRY_DISABLED=1 \
  setsid npx next dev -p $APP_PORT > "$OUT/dev-server.log" 2>&1 &
PIDS="$PIDS $!"

ready=0
for i in $(seq 1 100); do
  if listening $FS_PORT && listening $AUTH_PORT && curl -s -o /dev/null --max-time 60 "http://localhost:$APP_PORT/login"; then ready=1; break; fi
  sleep 3
done
if [ "$ready" != 1 ]; then echo "The emulators or the server did not start. See $OUT/emulators.log and $OUT/dev-server.log"; exit 1; fi

# The server must be the one wired to the emulators: it reports the demo project.
if ! grep -q "Project: demo-warfare" "$OUT/dev-server.log"; then
  echo "The development server is not using the demo project. Refusing to run."; exit 1
fi

echo "==> Warming up the pages the suites open (the first compile of each is slow)"
for path in /login /register /dashboard /onboarding /training /training/session /training/build /programs /community/challenges /body /nutrition /strength /forgot-password /api/health; do
  curl -s -o /dev/null --max-time 180 "http://localhost:$APP_PORT$path" || true
done

# Playwright from e2e/node_modules when installed there, else wherever Node can already find it.
if [ ! -d "$ROOT/e2e/node_modules/playwright" ]; then
  for d in /opt/node-tools/node_modules "$(npm root -g 2>/dev/null)"; do [ -d "$d/playwright" ] && export NODE_PATH="$d${NODE_PATH:+:$NODE_PATH}" && break; done
fi

run_suite() { # name attempt
  local log="$OUT/$1${2:+.retry}.log"
  ( cd "$OUT" && timeout "$SUITE_TIMEOUT" node "$ROOT/e2e/suites/$1.js" "$OUT" ) > "$log" 2>&1
  local code=$?
  local pass fail crash
  pass=$(grep -c '^PASS' "$log"); fail=$(grep -c '^FAIL' "$log"); crash=$(grep -c '^CRASH' "$log")
  echo "$pass $fail $crash $code"
}

echo "==> Running: $SUITES"
TOTAL_PASS=0; FAILED=""; RETRIED=""
printf '%-10s %6s %6s  %s\n' suite pass fail result
for s in $SUITES; do
  read -r pass fail crash code <<< "$(run_suite "$s")"
  if [ "$fail" != 0 ] || [ "$crash" != 0 ] || [ "$pass" = 0 ] || [ "$code" != 0 ]; then
    # One more try. The development server compiles pages on first use, and a
    # slow compile can time a navigation out. A second failure is real.
    read -r pass2 fail2 crash2 code2 <<< "$(run_suite "$s" retry)"
    if [ "$fail2" = 0 ] && [ "$crash2" = 0 ] && [ "$pass2" != 0 ] && [ "$code2" = 0 ]; then
      RETRIED="$RETRIED $s"; result="ok on the second attempt (first: pass=$pass fail=$fail crash=$crash exit=$code)"; pass=$pass2; fail=0
    else
      FAILED="$FAILED $s"; pass=$pass2; fail=$fail2; result="FAILED (crash=$crash2 exit=$code2) see e2e/.out/$s.retry.log"
    fi
  else
    result="ok"
  fi
  TOTAL_PASS=$((TOTAL_PASS + pass))
  printf '%-10s %6s %6s  %s\n' "$s" "$pass" "$fail" "$result"
done

echo
echo "Checks passed: $TOTAL_PASS"
[ -n "$RETRIED" ] && echo "Passed only on a second attempt:$RETRIED"
if [ -n "$FAILED" ]; then
  echo "FAILED suites:$FAILED"
  for s in $FAILED; do echo "--- $s"; grep -E '^(FAIL|CRASH)' "$OUT/$s.retry.log" | head -10; done
  exit 1
fi
echo "All suites passed."
