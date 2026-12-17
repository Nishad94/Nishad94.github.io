import { defineWorkflow, joinSession } from '@microsoft/copilot-sdk/extension';
import { planPrompt, runLanes } from './planner.mjs';

const fanout = defineWorkflow({
  meta: {
    name: 'studio-parallel',
    description: 'Run independent repository work in parallel when explicitly requested. Never publishes.',
    phases: [{ title: 'Split' }, { title: 'Work' }, { title: 'Handoff' }],
    argsSchema: { type: 'object', properties: { prompt: { type: 'string' } }, required: ['prompt'] }
  },
  run: runLanes
});

await joinSession({
  workflows: [fanout],
  hooks: { handlers: {
    onUserPromptSubmitted({ prompt }) {
      const { lanes, concurrency } = planPrompt(prompt);
      if (concurrency < 2) return;
      return {
        additionalContext: `Parallel candidates (${concurrency} at once): ${lanes.map(l => `${l.name}: ${l.files}`).join('; ')}. ` +
          'Check dependencies before delegating substantial disjoint work. One coordinator owns shared files, staging checks and any explicitly requested release. This hint grants no permissions.'
      };
    }
  } },
  tools: { definitions: [{
    name: 'studio_parallel_plan',
    description: 'Suggest non-overlapping Studio/game work units and a local worker budget. Does not run tasks or deploy.',
    parameters: { type: 'object', properties: { prompt: { type: 'string' } }, required: ['prompt'] },
    handler: async ({ prompt }) => JSON.stringify(planPrompt(prompt))
  }] }
});
