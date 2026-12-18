import { WorkerEntrypoint } from 'cloudflare:workers';
import { runOne } from './review-queue.js';

export { default } from './studio-webhook.js';

// Only the service binding exposes the job runner, never the public HTTP router.
export class Dispatch extends WorkerEntrypoint {
  run(id) { return runOne(this.env, id); }
}
