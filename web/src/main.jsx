import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';

// A failure before the window draws should leave a trace instead of a blank page.
window.addEventListener('error', (event) => {
  document.body.dataset.bootError = String((event && event.message) || event);
});
window.addEventListener('unhandledrejection', (event) => {
  document.body.dataset.bootError = String((event && event.reason && event.reason.message) || event.reason);
});

const boot = document.getElementById('boot');
if (boot) boot.remove();

createRoot(document.getElementById('root')).render(<App />);
