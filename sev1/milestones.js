// Maps Monsoon Lake progress onto the allowlisted insights funnel. Ids only: never chat, notes or names.
const missionKey = mission => mission.id.split('_')[0];
const stepKey = (mission, step) => `${missionKey(mission)}-${step.id.replace(/_/g, '-')}`;

export function sev1Funnel(missions) {
  return ['drive-in', ...missions.flatMap(mission =>
    [...mission.steps.map(step => stepKey(mission, step)), `${missionKey(mission)}-complete`])];
}

export function sev1Milestones(missions, { started = false, notebook = new Set(), completedMissions = new Set() } = {}) {
  const reached = started ? ['drive-in'] : [];
  for (const mission of missions) {
    for (const step of mission.steps) if (notebook.has(step.doneWhenNotebookId)) reached.push(stepKey(mission, step));
    if (completedMissions.has(mission.id)) reached.push(`${missionKey(mission)}-complete`);
  }
  return reached;
}
