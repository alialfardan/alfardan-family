#!/bin/bash
# قاعدة أرقام أجهزة الإشعارات على المحاكي المعزول (بلا إنتاج). يحتاج Java.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d)"
FB="${FIREBASE_BIN:-npx -y firebase-tools@15}"
cp "$ROOT/firestore.rules" "$WORK/firestore.rules"
sed 's#"../../../firestore.rules"#"firestore.rules"#' "$ROOT/tests/khatma/emulator/firebase.json" > "$WORK/firebase.json"
cd "$WORK"
$FB emulators:exec --only firestore,auth --project demo-alfardan "cd '$ROOT' && npx tsx tests/push/rules.test.ts"
