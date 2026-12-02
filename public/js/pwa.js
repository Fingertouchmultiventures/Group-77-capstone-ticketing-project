// Registers the service worker so the site can be installed and opens offline.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* fine without it */ }); });
}
