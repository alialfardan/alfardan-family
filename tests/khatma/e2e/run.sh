#!/bin/bash
# اختبار المتصفح الفعلي للختمة على المحاكي المعزول (demo-alfardan). لا إنتاج ولا أسرار.
# الاستعمال: MUSHAF_DIR=<مجلد صفحات webp محلية> bash tests/khatma/e2e/run.sh
#   (صفحات المصحف تُقدَّم من مجلد محلي حتى لا يعتمد الاختبار على خدمة الصور)
set -e
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
WORK="$(mktemp -d)"
FB="${FIREBASE_BIN:-npx -y firebase-tools@15}"
OUT_DIR="${OUT_DIR:-$WORK/out}"
cd "$ROOT"
OUT="$WORK/dist" npx vite build --config tools/preview/vite.emu.mjs --logLevel warn
cp "$ROOT/firestore.rules" "$WORK/firestore.rules"
sed 's#"../../../firestore.rules"#"firestore.rules"#' "$ROOT/tests/khatma/emulator/firebase.json" > "$WORK/firebase.json"
# المحاكي يكتب على 8080 و9099، والموقع على 4620
(cd "$WORK/dist" && npx -y serve -s . -l 4620 >/dev/null 2>&1 &)
cd "$WORK"
$FB emulators:exec --only firestore,auth --project demo-alfardan \
  "cd '$ROOT' && SITE=http://127.0.0.1:4620 OUT_DIR='$OUT_DIR' MUSHAF_DIR='${MUSHAF_DIR}' npx tsx tests/khatma/e2e/${E2E:-collective}.e2e.ts"
