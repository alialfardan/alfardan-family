#!/bin/bash
# الموافقة على طلب مشرف على المحاكي المعزول (demo-alfardan): الكود الحقيقي + القواعد الحقيقية، بلا إنتاج.
# SRC=<مجلد src آخر> لتجربة نسخة أقدم من الكود.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d)"
FB="${FIREBASE_BIN:-npx -y firebase-tools@15}"
cp -r "${SRC:-$ROOT/src}" "$WORK/src"
cp "$ROOT/firebase-applet-config.json" "$ROOT/firestore.rules" "$WORK/"
mkdir -p "$WORK/tests/security" && cp "$ROOT/tests/security/approve.emu.ts" "$WORK/tests/security/"
ln -s "$ROOT/node_modules" "$WORK/node_modules"
echo '{"type":"module"}' > "$WORK/package.json"
cat > "$WORK/src/firebase/config.ts" <<'T'
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
export const app = initializeApp({ projectId: 'demo-alfardan', apiKey: 'demo-key', appId: 'demo' });
export const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);
export const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
export const isFirestoreQuotaExhausted = () => false;
export const tripFirestoreCircuitBreaker = () => {};
T
sed 's#"../../../firestore.rules"#"firestore.rules"#' "$ROOT/tests/khatma/emulator/firebase.json" > "$WORK/firebase.json"
cd "$WORK"
$FB emulators:exec --only firestore,auth --project demo-alfardan "$ROOT/node_modules/.bin/tsx tests/security/approve.emu.ts"
