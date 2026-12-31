// Maps Night Shift progress onto the allowlisted insights funnel. Counts and ids only, never choices or names.
export function nightShiftMilestones({ shiftStarted, investigating, exhibits = 0, handovers = 0, reportOpen, solved, followUp },
  { exhibitsTotal, handoversTotal }) {
  const reached = [];
  if (shiftStarted) reached.push('shift-started');
  if (investigating) reached.push('investigation-begun');
  if (exhibits > 0) reached.push('first-exhibit');
  if (handovers > 0) reached.push('first-handover');
  if (exhibits >= exhibitsTotal) reached.push('all-exhibits');
  if (handovers >= handoversTotal) reached.push('all-handovers');
  if (reportOpen) reached.push('report-opened');
  if (solved) reached.push('case-solved');
  if (followUp) reached.push('follow-up-revealed');
  return reached;
}

// Seat values from the roster: 0 scripted bot, 1 local human, 2 unstaffed desk.
export function nightShiftCrewFeatures(seats) {
  const values = Object.values(seats ?? {});
  return [...(values.includes(1) ? ['crew-local-human'] : []), ...(values.includes(2) ? ['crew-unstaffed'] : [])];
}
