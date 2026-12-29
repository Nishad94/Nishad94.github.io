// Public URLs and public integration IDs only. Empty values disable that integration.
export const PRIVATE_DASHBOARD_ORIGIN = 'https://private.nishad.ai';
export const ANALYTICS_ENDPOINT = 'https://metrics.nishad.ai/collect';
export const PUBLIC_ACTIVITY_ENDPOINT = 'https://nishad-ai-proxy.nishad-ai.workers.dev/activity';
// Insights collector Worker (nishad-insights): events, public totals and owner reports.
export const INSIGHTS_ENDPOINT = 'https://nishad-insights.nishad-ai.workers.dev';
export const INFERENCE_CHAT_ENDPOINT = 'https://nishad-ai-laptop.nishad-ai.workers.dev';
export const INFERENCE_METRICS_ENDPOINT = 'https://nishad-ai-laptop.nishad-ai.workers.dev/metrics';
export const WEB_SEARCH_ENABLED = true;

// AdSense publisher and ad-unit IDs are public by design. Leave empty until approved/configured.
export const ADSENSE_CLIENT = '';
export const ADSENSE_SLOT = '';
