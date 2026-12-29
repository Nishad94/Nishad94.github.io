import './assets/ai-proxy-compat.js?v=2';
import './assets/ads.js';
import './assets/control-room.js';
// Insights: default-on, privacy-bounded analytics (see /analytics-privacy.html).
// The consent module starts the shared tracker and mounts the "Turn off" control.
import './assets/insights-consent.js';
import { watchReadDepth } from './assets/insights.js';
import { BLOG_POST_PATTERN, normalizePath } from './assets/insights-catalog.js';

if (typeof document !== 'undefined') {
  const article = document.querySelector('main article');
  if (article && BLOG_POST_PATTERN.test(normalizePath(location.pathname))) watchReadDepth(article);
}
