import './assets/ai-proxy-compat.js?v=2';
import './assets/ads.js';
import './assets/control-room.js';

// Insights: default-on, privacy-bounded analytics (see /analytics-privacy.html).
// The consent module starts the shared tracker and mounts the "Turn off" control. Loaded
// dynamically so a blocked or failed analytics module never stops the imports above.
Promise.all([
  import('./assets/insights-consent.js'), import('./assets/insights.js'), import('./assets/insights-catalog.js')
]).then(([, { watchReadDepth }, { BLOG_POST_PATTERN, normalizePath }]) => {
  if (typeof document === 'undefined') return;
  const article = document.querySelector('main article');
  if (article && BLOG_POST_PATTERN.test(normalizePath(location.pathname))) watchReadDepth(article);
}).catch(() => { /* Analytics is optional. */ });
