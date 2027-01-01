/** توزيع الأسماء خارج خيط الواجهة، فلا تتجمد الصفحة أثناء ترتيب ٤٠٠ اسم */
import { arrange, type Job } from './layout';

/** ٢٤ ثانية حتى ٣٠٠ اسم، وتزيد بعدها حتى ٨٤ ثانية عند ٤٠٠، لأن الهاتف أبطأ. ينتهي فور نجاح الترتيب. */
const patience = (n: number) => 24000 + Math.max(0, n - 300) * 600;

self.onmessage = (e: MessageEvent<{ job: Job; seed: number }>) => {
  self.postMessage({ layout: arrange(e.data.job, (tries) => self.postMessage({ tries }), patience(e.data.job.nodes.length), e.data.seed) });
};
