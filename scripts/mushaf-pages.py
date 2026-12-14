"""
تجهيز صفحات المصحف (604 صفحة، مصحف المدينة برواية حفص) لصفحة الختمة.

المصدر: https://github.com/Miftah-Fentaw/Quran-Images (ترخيص MIT)،
وأصلها من مشروع quran.com-images. الصور لا تُحفظ في المستودع؛ تُرفع إلى R2 فقط.

رُفعت مرة واحدة في 14 ديسمبر 2026 (604 صفحة، ~61MB) إلى R2 تحت mushaf/NNN.webp.
الاستعمال: python3 -I scripts/mushaf-pages.py <مجلد webp الأصلي> <مجلد الناتج>
كل صفحة تُدمج على ورق كريمي (#FFFDF5) وتُصغَّر إلى 900×1200 وتُحفظ webp بجودة 60.
"""
import sys
from pathlib import Path
from PIL import Image

PAPER = (255, 253, 245, 255)
W, H = 900, 1200


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    total = 0
    for n in range(1, 605):
        name = f"{n:03d}.webp"
        img = Image.open(src / name).convert("RGBA")
        page = Image.new("RGBA", img.size, PAPER)
        page.alpha_composite(img)
        page = page.convert("RGB").resize((W, H), Image.LANCZOS)
        page.save(out / name, "WEBP", quality=60, method=6)
        total += (out / name).stat().st_size
    print(f"pages=604 total={total // 1024} KB avg={total // 604 // 1024} KB")


if __name__ == "__main__":
    main()
