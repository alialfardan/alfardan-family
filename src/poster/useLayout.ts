import { useEffect, useRef, useState } from 'react';
import { loadArt, measure } from './art';
import { arrange, type Job, type Layout, type Order } from './layout';
import type { Tree } from './model';

/** نتائج سابقة، فيعود التراجع والتنقل بين المراحل فوراً. لا تحمل أسماء ولا معرّفات. */
const kept = new Map<string, Layout>();

function run(job: Job, seed: number, note: (tries: number) => void): { result: Promise<Layout>; stop: () => void } {
  let worker: Worker | null = null;
  let stopped = false;
  const result = new Promise<Layout>((done, fail) => {
    // متصفح لا يقبل العامل الخلفي: نرتّب في الصفحة نفسها
    const here = () => setTimeout(() => {
      if (stopped) return;
      try {
        done(arrange(job, note, 9000, seed));
      } catch (e) {
        fail(e);
      }
    }, 30);
    try {
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = () => {
        worker?.terminate();
        here();
      };
      worker.onmessage = (e: MessageEvent<{ layout?: Layout; tries?: number }>) => {
        if (e.data.layout) {
          worker?.terminate();
          done(e.data.layout);
        } else note(e.data.tries ?? 0);
      };
      worker.postMessage({ job, seed });
    } catch {
      here();
    }
  });
  return { result, stop: () => { stopped = true; worker?.terminate(); } };
}

export type Arranged = { tree: Tree; layout: Layout };
/** يرتّب اللوحة كلما تغيّرت أسماؤها، ويلغي الترتيب السابق إن لم يكتمل. */
export function useLayout(tree: Tree | null, order: Order, seed: number) {
  const [done, setDone] = useState<Arranged | null>(null);
  const [tries, setTries] = useState(0);
  const [error, setError] = useState('');
  const latest = useRef(tree);
  latest.current = tree;
  useEffect(() => {
    setError('');
    setTries(0);
    if (!tree) return setDone(null);
    let stop = () => {};
    let alive = true;
    (async () => {
      await loadArt();
      if (!alive) return;
      const job: Job = { nodes: tree.nodes.map((n) => ({ father: n.father, w: measure(n.name) })), trunk: tree.trunk, order };
      const key = JSON.stringify([job, seed]);
      let layout = kept.get(key);
      if (!layout) {
        const task = run(job, seed, (t) => alive && setTries(t));
        stop = task.stop;
        layout = await task.result;
        if (kept.size > 24) kept.delete(kept.keys().next().value!);
        kept.set(key, layout);
      }
      if (alive) setDone({ tree, layout });
    })().catch(() => alive && setError('تعذّر تحميل خامات اللوحة. تحقق من الاتصال ثم أعد المحاولة.'));
    return () => {
      alive = false;
      stop();
    };
  }, [tree, order, seed]);
  const fresh = done?.tree === tree ? done : null;
  return { sheet: fresh, last: tree ? done : null, tries, error };
}
