import { defineConfig } from 'vite';
import path from 'node:path';

// بناء صفحة التذكير وحدها (لا علاقة له ببناء الموقع)
export default defineConfig({
  root: __dirname,
  base: '/__memorial/',
  logLevel: 'warn',
  build: {
    outDir: path.resolve(__dirname, '../../.memorial-build'),
    emptyOutDir: true
  }
});
