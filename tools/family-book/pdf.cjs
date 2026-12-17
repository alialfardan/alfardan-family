const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + (process.env.BOOK_OUT || '/tmp/family-book') + '/book.html', { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  // تصغير محتوى الصفحة إن فاض عن ارتفاعها
  const fixed = await p.evaluate(() => { let n = 0; document.querySelectorAll('.frame').forEach((f) => { let s = 1; while (f.scrollHeight > f.clientHeight + 2 && s > 0.6) { s -= 0.04; f.style.zoom = String(s); n++; } }); return n; });
  await p.pdf({ path: (process.env.BOOK_OUT || '/tmp/family-book') + '/' + (process.env.BOOK_PDF || 'كتاب-عائلة-الفردان.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log('zoom steps', fixed); await b.close(); })();
