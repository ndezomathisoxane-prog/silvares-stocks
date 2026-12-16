import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  void navigator.storage.persist().catch((err) => {
    console.warn('[Storage] Impossible de demander le stockage persistant:', err);
  });
}

registerSW({
  immediate: true,
});

createRoot(document.getElementById('root')!).render(<App />);
