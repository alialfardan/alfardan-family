#!/bin/bash
# معاينة تفاعلية محلية للموقع ببيانات اصطناعية، دون Firebase ودون أي بيانات حقيقية.
# الاستعمال: bash tools/preview/run.sh [المنفذ]   ثم افتح http://127.0.0.1:4300
# ملاحظة: الصفحة تحاول الاتصال بـ Firestore؛ لعزل تام افتحها بمتصفح Playwright (tools/preview/open.mjs)
# أو اقطع الشبكة. لا تكتب الصفحة شيئاً لأن الزائر لا يملك صلاحية كتابة.
set -e
PORT=${1:-4300}
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/alf-preview"
mkdir -p "$WORK"
python3 -I "$ROOT/tools/preview/make-synthetic.py" "$ROOT/src/data/initialTreeData.json" "$WORK/synthetic-tree.json"
cd "$ROOT"
CFG=tools/preview/vite.preview.mjs; [ -n "$ADMIN_UI" ] && CFG=tools/preview/vite.admin-ui.mjs && WORK="$WORK-admin" && mkdir -p "$WORK" && cp "${TMPDIR:-/tmp}/alf-preview/synthetic-tree.json" "$WORK/"
SYNTH_TREE="$WORK/synthetic-tree.json" OUT="$WORK/dist" npx vite build --config $CFG --logLevel warn
# حذف الملفات الحقيقية المنسوخة من public، وملف لقطة فارغ حتى تبقى البيانات اصطناعية
rm -rf "$WORK/dist/avatars" "$WORK/dist/fardan_family_tree_backup.json" "$WORK/dist/avatars-manifest.json" "$WORK/dist/original-document.jpg" "$WORK/dist/original.jpg"
echo '{"version":1,"generatedAt":"2026-01-01T00:00:00Z","maxUpdatedAt":0,"maxServerTime":null,"people":[],"meta":null}' > "$WORK/dist/tree-snapshot.json"
echo "المعاينة: http://127.0.0.1:$PORT"
cd "$WORK/dist" && exec python3 -m http.server "$PORT" --bind 127.0.0.1
