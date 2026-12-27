import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Register PWA service worker safely
if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .catch(() => {
        // Silently ignore registration issues on unsupported local dev origins
      });
  });
}

// Prevent accidental pinch-zoom on mobile Safari/Chrome during frantic tank duels
window.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

