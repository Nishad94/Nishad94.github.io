// Public URLs and public integration IDs only. Empty values disable that integration.
// The self-hosted Go dashboard/collector is inactive; keep these empty unless it returns.
export const PRIVATE_DASHBOARD_ORIGIN = '';
export const ANALYTICS_ENDPOINT = '';
// Insights collector Worker (nishad-insights): events, public totals and owner reports. Bare origin.
export const INSIGHTS_ENDPOINT = 'https://nishad-insights.nishad-ai.workers.dev';
export const INFERENCE_CHAT_ENDPOINT = 'https://nishad-ai-laptop.nishad-ai.workers.dev';
export const INFERENCE_METRICS_ENDPOINT = 'https://nishad-ai-laptop.nishad-ai.workers.dev/metrics';
export const WEB_SEARCH_ENABLED = true;

// AdSense publisher and ad-unit IDs are public by design. Leave empty until approved/configured.
export const ADSENSE_CLIENT = '';
export const ADSENSE_SLOT = '';
