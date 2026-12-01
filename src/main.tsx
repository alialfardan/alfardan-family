import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { unregisterServiceWorkersAndClearCaches, registerServiceWorker } from './pwa/registerServiceWorker';

unregisterServiceWorkersAndClearCaches();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);

