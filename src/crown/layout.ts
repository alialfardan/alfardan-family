/**
 * توزيع الشجرة المصوّرة: نقاط متساوية داخل تاج بيضاوي، ثم يُقسم نصيب كل أب على أبنائه قطاعاتٍ حوله، ثم تباعد ناعم.
 * لا يعرف أسماء ولا معرّفات: أرقام الآباء فقط. والنتيجة ثابتة للشجرة نفسها.
 */
export type Job = {
  /** رقم الأب، وهو أصغر من رقم ابنه دائماً. للأول -1 */
  father: number[];
  rose: boolean[];
  /** من في الجذع، من الأقدم إلى فردان: 0..stem-1 */
  stem: number;
};
export type Placed = { x: number[]; y: number[]; r: number[]; /** هو ومن بعده */ w: number[]; /** البعد عن الجذع: 0 للجذع */ g: number[]; top: number; side: number };

/** لوحات الجذع: فردان في الأعلى، ومن فوقه نسباً تحته نزولاً إلى الجذور */
export const plaqueY = (stepsAboveFardan: number) => (stepsAboveFardan ? 138 + stepsAboveFardan * 182 : 70);

export function arrange({ father, rose, stem }: Job): Placed {
  const n = father.length, root = stem - 1;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const x = new Float64Array(n), y = new Float64Array(n), r = new Float64Array(n), pin = new Uint8Array(n);
  const w = new Array<number>(n).fill(1), g = new Array<number>(n).fill(0), h = new Array<number>(n).fill(0);
  const kids: number[][] = Array.from({ length: n }, () => []);
  for (let i = stem; i < n; i++) {
    // من تفرّع من جدٍّ فوق فردان يُقسم له من التاج مع أبناء فردان، وغصنه يخرج من موضع أبيه في الجذع
    const f = father[i] < stem ? root : father[i];
    g[i] = father[i] < stem ? 1 : g[f] + 1;
    kids[f].push(i);
  }
  for (let i = n - 1; i >= stem; i--) {
    const f = father[i] < stem ? root : father[i];
    w[f] += w[i];
    h[f] = Math.max(h[f], h[i] + 1);
  }
  // فوق الجذع متسع لخمسة فروع كبرى ثابتة. إن زادت تباعدت كغيرها
  const few = kids[root].filter((c) => !rose[c]).length <= 5;
  for (let i = stem; i < n; i++) r[i] = rose[i] ? 35 : g[i] === 1 ? (few ? 135 : 88) : !kids[i].length ? 43 : g[i] === 2 ? 88 : g[i] === 3 ? 68 : 54;
  for (let i = 0; i < stem; i++) y[i] = plaqueY(root - i);

  const d = 104, count = Math.max(60, n), A = Math.max(900, Math.sqrt((count * d * d * 1.42) / Math.PI / 1.22)), B = A * 1.22, CY = -B + 330;
  const edge = (u: number, v: number) => (u / (A * (v > CY ? 1 : 1 - 0.1 * ((CY - v) / B) ** 2))) ** 2 + ((v - CY) / B) ** 2;
  type P = [number, number];
  const points: P[] = [];
  for (let v = CY - B, row = 0; v < CY + B; v += d * 0.88, row++)
    for (let u = -A + ((row % 2) * d) / 2; u < A; u += d) {
      const a = u + (rnd() - 0.5) * 34, b = v + (rnd() - 0.5) * 34;
      if (edge(a, b) < 1 && !(b > -330 && Math.abs(a) < 430 + (b + 330) * 0.9)) points.push([a, b]);
    }

  const turn = Math.PI * 2;
  const split = (p: number, mine: P[]) => {
    const list = kids[p];
    if (!list.length) return;
    const up = p === root ? Math.PI / 2 : Math.atan2(y[g[p] === 1 ? root : father[p]] - y[p], x[g[p] === 1 ? root : father[p]] - x[p]);
    const angle = (q: P) => {
      const a = (Math.atan2(q[1] - y[p], q[0] - x[p]) - up) % turn;
      return a <= 0 ? a + turn : a;
    };
    const sorted = mine.map((q) => [angle(q), q] as const).sort((a, b) => b[0] - a[0]).map((q) => q[1]);
    const total = list.reduce((s, c) => s + w[c], 0);
    let at = 0, sum = 0;
    for (const c of list) {
      sum += w[c];
      const end = Math.max(at + 1, Math.round((sorted.length * sum) / total)), own = sorted.slice(at, end);
      at = end;
      if (!own.length) {
        const a = rnd() * turn;
        x[c] = x[p] + Math.cos(a) * 120;
        y[c] = y[p] + Math.sin(a) * 120;
        split(c, []);
        continue;
      }
      let mx = 0, my = 0;
      for (const q of own) { mx += q[0] / own.length; my += q[1] / own.length; }
      const len = Math.hypot(mx - x[p], my - y[p]) || 1, ux = (mx - x[p]) / len, uy = (my - y[p]) / len;
      if (g[c] === 1 && !rose[c]) {
        // الفروع الكبرى فوق الجذع مباشرة باتجاه نصيبها
        const a = Math.max(-0.86 * Math.PI, Math.min(-0.14 * Math.PI, Math.atan2(uy, ux)));
        x[c] = Math.cos(a) * 585;
        y[c] = -70 + Math.sin(a) * 520;
        pin[c] = Number(few);
        split(c, own.filter((q) => Math.hypot(q[0] - x[c], q[1] - y[c]) > 170));
        continue;
      }
      const far = Math.max(...own.map((q) => (q[0] - x[p]) * ux + (q[1] - y[p]) * uy)), reach = Math.max(d, far / (h[c] + 1.25));
      const tx = x[p] + ux * reach, ty = y[p] + uy * reach;
      let best = 0, near = Infinity;
      own.forEach((q, i) => { const e = Math.hypot(q[0] - tx, q[1] - ty); if (e < near) { near = e; best = i; } });
      [x[c], y[c]] = own[best];
      own.splice(best, 1);
      split(c, own);
    }
  };
  // المتفرّع من فوق فردان في طرف التاج، فلا يقطع غصنه أغصان أبناء فردان
  kids[root].sort((a, b) => Number(father[a] < root) - Number(father[b] < root));
  split(root, points);
  // الفروع الكبرى لا تتزاحم
  const big = kids[root].filter((c) => pin[c]).sort((a, b) => x[b] - x[a]);
  for (let pass = 0; pass < 30; pass++) for (let i = 1; i < big.length; i++) {
    const a = big[i - 1], b = big[i], gap = 390 - Math.hypot(x[a] - x[b], y[a] - y[b]);
    if (gap > 0) for (const [c, s] of [[a, 1], [b, -1]] as const) {
      const t = Math.max(-0.88 * Math.PI, Math.min(-0.12 * Math.PI, Math.atan2((y[c] + 70) / 520, x[c] / 585) + (s * gap) / 1400));
      x[c] = Math.cos(t) * 585;
      y[c] = -70 + Math.sin(t) * 520;
    }
  }

  const cell = 240, cols = Math.ceil((2 * A + 2400) / cell), rows = Math.ceil((2 * B + 2400) / cell);
  const head = new Int32Array(cols * rows), next = new Int32Array(n);
  const col = (v: number) => Math.max(1, Math.min(cols - 2, Math.floor((v + A + 1200) / cell))), line = (v: number) => Math.max(1, Math.min(rows - 2, Math.floor((v - CY + B + 1200) / cell)));
  // بعد 760 دورة نتوقف حالما لا يتلامس اثنان
  let clash = true;
  for (let it = 0; it < 1000 && (it < 760 || clash); it++) {
    clash = false;
    const air = it < 560 ? 42 : 24;
    head.fill(-1);
    for (let i = stem; i < n; i++) { const k = line(y[i]) * cols + col(x[i]); next[i] = head[k]; head[k] = i; }
    for (let i = stem; i < n; i++) {
      const cx = col(x[i]), cy = line(y[i]);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let j = head[(cy + a) * cols + cx + b]; j >= 0; j = next[j]) {
        if (j <= i) continue;
        let dx = x[j] - x[i], dy = y[j] - y[i];
        const need = r[i] + r[j] + air, sq = dx * dx + dy * dy;
        if (sq >= need * need) continue;
        if (sq < (r[i] + r[j] + 2) ** 2) clash = true;
        if (sq < 1) { dx = 1; dy = 0.5; }
        const D = Math.sqrt(sq) || 1, m = ((need - D) / D) * 0.5, si = pin[i] ? 0 : pin[j] ? 1 : r[j] / (r[i] + r[j]), sj = pin[j] ? 0 : pin[i] ? 1 : 1 - si;
        x[i] -= dx * m * si; y[i] -= dy * m * si; x[j] += dx * m * sj; y[j] += dy * m * sj;
      }
    }
    for (let i = stem; i < n; i++) {
      if (pin[i] || it >= 720) continue;
      const f = father[i] < stem ? root : father[i], D = Math.hypot(x[i] - x[f], y[i] - y[f]), want = r[f] + r[i] + (kids[i].length ? 150 : 46);
      if (D > want && it < 450) {
        const m = 0.012 * (1 - want / D) * (kids[i].length ? 0.15 : 1.1);
        x[i] += (x[f] - x[i]) * m;
        y[i] += (y[f] - y[i]) * m;
      }
      const e = edge(x[i], y[i]);
      if (e > 1) { const s = 1 - (1 - 1 / Math.sqrt(e)) * 0.5; x[i] *= s; y[i] = CY + (y[i] - CY) * s; }
      if (y[i] > -250 && Math.abs(x[i]) < 470 + (y[i] + 250) * 0.8) x[i] += (x[i] < 0 ? -1 : 1) * 9;
    }
  }
  let top = 0, side = 0;
  for (let i = stem; i < n; i++) { top = Math.min(top, y[i] - r[i]); side = Math.max(side, Math.abs(x[i]) + r[i]); }
  const flat = (a: Float64Array) => Array.from(a, (v) => Math.round(v * 10) / 10);
  return { x: flat(x), y: flat(y), r: flat(r), w, g, top, side };
}
