/** ترتيب الشجرة المصوّرة خارج خيط الواجهة، فلا تتجمد الصفحة */
import { arrange, type Job } from './layout';

self.onmessage = (e: MessageEvent<Job>) => self.postMessage(arrange(e.data));
