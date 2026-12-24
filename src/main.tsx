import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {FirebaseErrorBoundary} from './components/common/FirebaseErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <FirebaseErrorBoundary>
    <App />
  </FirebaseErrorBoundary>
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL || '/';
    const swUrl = `${base.endsWith('/') ? base : `${base}/`}sw.js`;
    navigator.serviceWorker.register(swUrl).catch(() => {
      // Ignore registration failures in restricted embedded frames
    });
  });
}

