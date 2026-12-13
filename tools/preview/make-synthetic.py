# يولّد بيانات اصطناعية من بنية الشجرة: المفاتيح والعلاقات فقط، وكل الأسماء وهمية، ولا صور ولا أزواج ولا أمهات ولا ملاحظات.
# يولّد بيانات اصطناعية بنفس بنية الشجرة (المفاتيح والعلاقات فقط) وأسماء وهمية
import json, sys, itertools
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf-8'))
M = ['سالم','ناصر','فهد','راشد','ماجد','خالد','بدر','حمد','عادل','وليد','نبيل','سامي','هاني','طارق','مازن','رامي','جاسم','منصور','زياد','أنور','باسل','ثامر','جمال','حازم','داود','رياض','شاكر','صالح','عامر','غازي','فارس','قاسم','كمال','لؤي','مراد','نادر','هشام','يزن','إياد','أيمن']
F = ['سارة','نورة','مريم','هند','ليلى','أمل','رنا','دانة','لمى','جود','ريم','سلمى','هدى','منى','عبير','غدير','شهد','رهف','بشرى','وعد']
mi, fi = itertools.cycle(M), itertools.cycle(F)
def walk(n):
    n['n'] = next(mi)
    n.pop('note', None)
    for c in n.get('c') or []: walk(c)
walk(d['treeData'])
f = d['familyData']
KEEP = {'id','gender','parent','year','at','del','isDeceased','deathYear'}
mem = []
for m in f['members']:
    x = {k: v for k, v in m.items() if k in KEEP}
    x['name'] = next(fi) if m.get('gender') == 'f' else next(mi)
    x['note'] = ''
    mem.append(x)
f['members'] = mem
KEEPO = {'parent','del','gender','isDeceased','deathYear','year','at'}
over = {}
for k, v in f['over'].items():
    x = {kk: vv for kk, vv in v.items() if kk in KEEPO}
    if 'name' in v: x['name'] = next(fi) if v.get('gender') == 'f' else next(mi)
    if x: over[k] = x
f['over'] = over
f['photos'] = {}; f['spouses'] = {}; f['mothers'] = {}; f['archivalPhotos'] = []
f['notableFigures'] = []; f['deletedPhotos'] = {}
f['contactInfo'] = {'email': 'preview@example.invalid', 'whatsapp': '', 'creditsLines': ['معاينة ببيانات اصطناعية'], 'verifiedBy': 'معاينة'}
json.dump(d, open(out, 'w', encoding='utf-8'), ensure_ascii=False)
print('ok', len(mem), 'members')
