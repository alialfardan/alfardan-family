/** توزيع الأسماء خارج خيط الواجهة، فلا تتجمد الصفحة أثناء ترتيب ٣٠٠ اسم */
import { arrange, type Job } from './layout';

self.onmessage = (e: MessageEvent<{ job: Job; seed: number }>) => {
  self.postMessage({ layout: arrange(e.data.job, (tries) => self.postMessage({ tries }), 24000, e.data.seed) });
};
