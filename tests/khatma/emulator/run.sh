#!/bin/bash
# اختبارات الختمة الفعلية على محاكي Firebase المعزول (demo-alfardan): بلا إنتاج، بلا أسرار.
# الاستعمال: bash tests/khatma/emulator/run.sh   (يحتاج Java؛ firebase-tools يُجلب بـ npx إن لم يكن مثبّتاً)
set -e
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
WORK="$(mktemp -d)"
FB="${FIREBASE_BIN:-npx -y firebase-tools@15}"
node "$ROOT/tests/khatma/emulator/prepare.mjs" "$WORK/actors" >/dev/null
# المحاكي يقرأ القواعد من داخل مجلد المشروع: ننسخ القواعد الحقيقية وإعداد المحاكي إلى مجلد مؤقت
cp "$ROOT/firestore.rules" "$WORK/firestore.rules"
sed 's#"../../../firestore.rules"#"firestore.rules"#' "$ROOT/tests/khatma/emulator/firebase.json" > "$WORK/firebase.json"
cd "$WORK"
$FB emulators:exec --only firestore,auth --project demo-alfardan \
  "cd '$ROOT' && ACTORS='$WORK/actors' REPORT='${REPORT:-$WORK/report.json}' npx tsx tests/khatma/emulator/service.test.ts"
