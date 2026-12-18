// FOGSPLIT — Swoop-In 3D Landmark Interior Explorer Data & Pure Helpers
// Zero Three.js or DOM imports so every invariant is unit-testable in Node.

export const INTERIORS = Object.freeze({
  'shaniwar-wada': Object.freeze({
    id: 'shaniwar-wada',
    mapId: 'pune',
    landmarkId: 'shaniwar-wada',
    name: 'Shaniwar Wada',
    subtitle: 'Seat of the Peshwas & the Maratha Confederacy · Est. 1732',
    fidelityNote:
      '1732 mode is an artistic historical reconstruction inspired by archival Maratha architecture; Present-Day mode reflects the post-1828 stone plinths & fortified walls.',
    portalLabel: '🏰 Enter Shaniwar Wada',
    defaultMode: '1732',
    modes: Object.freeze([
      Object.freeze({ id: '1732', label: '1732 Peshwa Splendour' }),
      Object.freeze({ id: 'present', label: 'Present-Day Ruins' })
    ]),
    cameraDefault: Object.freeze({
      pos: Object.freeze([0, 3.8, 7.6]),
      target: Object.freeze([0, 1.1, -0.5])
    }),
    guide: Object.freeze({
      personId: 'anand-joshi',
      name: 'Anand Joshi',
      role: 'Retired History Teacher · Peshwai Guide',
      pos: Object.freeze([-2.1, 0, -4.6])
    }),
    plaques: Object.freeze([
      Object.freeze({
        id: 'foundation-1732',
        number: 1,
        title: 'Bhoomi Pujan & Peshwa Bajirao I (1730–1732)',
        era: '1730 – 1732 · Foundation',
        summary: 'Choosing Kasba Peth on the Mutha bank to found the political capital of the Maratha Empire.',
        detail:
          'Legend holds that Peshwa Bajirao I chose this site on the south bank of the Mutha River in Kasba Peth after witnessing a fearless hare chase down a hound—a traditional omen of unconquerable ground. Groundbreaking took place on a Saturday (Shaniwar) in January 1730, and the palace was inaugurated on January 22, 1732 at a cost of roughly sixteen thousand rupees. Within a decade, this fortified wada transformed quiet Pune into the nerve centre of the expanding Maratha Confederacy.',
        pos: Object.freeze([-2.4, 0, -3.2]),
        camPos: Object.freeze([0.5, 2.5, -1.2]),
        lookAt: Object.freeze([-2.1, 1.3, -4.6])
      }),
      Object.freeze({
        id: 'dilli-darwaza',
        number: 2,
        title: 'Dilli Darwaza & Nagarkhana',
        era: '1732 · Northern Ceremonial Gate',
        summary: 'North-facing gateway aimed toward Delhi, armed with 72 elephant spikes per teak door and a royal drum balcony.',
        detail:
          'Pointing squarely north toward the Mughal capital of Delhi as a statement of Bajirao I\'s imperial ambition, the twenty-one-foot Dilli Darwaza was built wide enough for caparisoned state elephants to pass in procession. Each massive Burma-teak door leaf was studded with seventy-two twelve-inch steel spikes arranged in tight grids to deter battering war elephants. Directly overhead sat the carved wooden Nagarkhana, where shehnai players and kettledrummers announced the Peshwa\'s departures and triumphant returns across the city.',
        pos: Object.freeze([2.1, 0, -4.6]),
        camPos: Object.freeze([0.3, 2.8, -1.4]),
        lookAt: Object.freeze([0, 2.9, -6.7])
      }),
      Object.freeze({
        id: 'ganesh-mahal',
        number: 3,
        title: 'Ganesh Mahal & Maratha Court Arts',
        era: '1732 – 1818 · Peshwai Darbar',
        summary: 'Cypress teakwood colonnades, cusped mehrab arches, crimson gadi darbars, Lavani music, and Modi-script statecraft.',
        detail:
          'Inside the multi-storey palace wings—including the Ganesh Mahal, Aarsa Mahal, and Thorle Rayancha Diwankhana—fluted teak cypress pillars framed cusped mehrab arches lit by cut-glass chandeliers and brass samai lamps. Seated on bolstered crimson gadi cushions, the Peshwas hosted lavish Ganeshotsav celebrations, classical music recitals, Lavani performances, and scholarly assemblies. Scribes working in swift cursive Modi script dispatched state treaties, revenue ledgers, and diplomatic letters from these very halls.',
        pos: Object.freeze([-2.6, 0, 1.8]),
        camPos: Object.freeze([1.6, 2.4, 2.4]),
        lookAt: Object.freeze([-4.8, 1.8, 1.6])
      }),
      Object.freeze({
        id: 'hazari-karanje',
        number: 4,
        title: 'Hazari Karanje — Fountain of a Thousand Jets',
        era: 'c. 1750s · Deccan Hydraulics',
        summary: 'A 16-petal carved stone lotus fountain powered purely by gravity from the Katraj lake aqueducts.',
        detail:
          'Commissioned under Balaji Bajirao (Nanasaheb Peshwa) in honour of his young son, the Hazari Karanje was the most celebrated hydraulic showpiece of eighteenth-century Pune. Sixteen sculpted stone lotus petals cradled tiered jets that formed a shimmering sixteen-foot water arch without a single mechanical pump. Terracotta and lime-mortar underground ducts carried pressurized water miles downhill by gravity from the twin Katraj reservoirs south of the city.',
        pos: Object.freeze([2.0, 0, -0.4]),
        camPos: Object.freeze([3.6, 2.4, 2.1]),
        lookAt: Object.freeze([0, 0.7, -0.4])
      }),
      Object.freeze({
        id: 'mastani-darwaza',
        number: 5,
        title: 'Mastani Darwaza & Cultural Synthesis',
        era: '1730s · Eastern Gateway',
        summary: 'The eastern gate named for Mastani of Bundelkhand, symbolizing artistic fusion across Maratha and North Indian courts.',
        detail:
          'Opening along the eastern fortification wall, the Mastani Darwaza—also known historically as the Ali Bahadur Darwaza—was used by Mastani, the accomplished warrior-diplomat, poet, and musician from Bundelkhand who married Bajirao I. Her presence at the Pune court bridged Deccan Maratha austerity with Bundela and North Indian aesthetics in textiles, architecture, and courtly music. Though court politics remained turbulent, the gateway endures as an emblem of cultural synthesis in Peshwai Pune.',
        pos: Object.freeze([4.8, 0, -1.2]),
        camPos: Object.freeze([1.6, 2.2, 0.8]),
        lookAt: Object.freeze([6.4, 1.8, -1.2])
      }),
      Object.freeze({
        id: 'maratha-zenith',
        number: 6,
        title: 'From Attock to Tanjore & Madhavrao I',
        era: '1758 – 1772 · Subcontinental Reach',
        summary: 'Dispatches from this courtyard linked Maratha states across India and powered young Madhavrao I\'s revival after Panipat.',
        detail:
          'At its mid-eighteenth-century zenith, horse-borne couriers riding out of Shaniwar Wada connected Maratha garrisons, courts, and allies from Attock on the Indus to Tanjore in the deep south. Following the devastating Third Battle of Panipat in 1761, sixteen-year-old Peshwa Madhavrao I ruled from these halls with rare discipline, reforming finances, restoring fair courts, and reviving Maratha authority across Hindustan within a single decade. Historians still regard his eleven-year reign as one of the finest chapters in Maratha administration.',
        pos: Object.freeze([-2.6, 0, -1.0]),
        camPos: Object.freeze([1.2, 2.8, 0.2]),
        lookAt: Object.freeze([-4.8, 2.1, -1.4])
      }),
      Object.freeze({
        id: 'great-fire-1828',
        number: 7,
        title: 'The Great Fire of 1828 & Living Heritage',
        era: 'February 27, 1828 – Present',
        summary: 'A mysterious seven-day blaze claimed the teakwood interiors, leaving the basalt fort walls and plinths standing as Pune\'s heart.',
        detail:
          'On February 27, 1828, a decade after the fall of the Peshwai to the East India Company, an unexplained fire broke out inside the timber-framed upper storeys and burned furiously for seven days. The flames consumed the painted teakwood ceilings, glass halls, and gilded balconies, leaving only the granite foundations, lotus basin, and massive Deccan basalt curtain walls and bastions intact. Toggle between 1732 Splendour and Present-Day Ruins to see how those quiet stone plinths still anchor Pune\'s living memory.',
        pos: Object.freeze([3.2, 0, 2.8]),
        camPos: Object.freeze([3.6, 3.6, 3.6]),
        lookAt: Object.freeze([-1.2, 1.0, -0.8])
      })
    ])
  }),

  'golden-gate-bridge': Object.freeze({
    id: 'golden-gate-bridge',
    mapId: 'sf',
    landmarkId: 'golden-gate-bridge',
    name: 'Golden Gate Bridge',
    subtitle: 'Art Deco South Tower & Main Cable Observatory · Opened 1937',
    fidelityNote:
      "Artistic 3D interior cutaway celebrating the bridge's 1937 Art Deco steelwork and suspension engineering.",
    portalLabel: '🌉 Enter GG Bridge',
    defaultMode: '1937',
    modes: Object.freeze([
      Object.freeze({ id: '1937', label: '1937 Tower & Cable Observatory' })
    ]),
    cameraDefault: Object.freeze({
      pos: Object.freeze([5.4, 3.5, 6.2]),
      target: Object.freeze([0, 1.9, 0])
    }),
    guide: null,
    plaques: Object.freeze([
      Object.freeze({
        id: 'art-deco-orange',
        number: 1,
        title: "Irving Morrow's International Orange (1933–1937)",
        era: '1933 – 1937 · Art Deco Architecture',
        summary: 'Rejecting battleship grey and yellow-black stripes for warm vermilion International Orange glowing through Pacific fog.',
        detail:
          'When the U.S. Navy suggested painting the span black-and-yellow stripes for ship visibility and engineers defaulted to battleship grey, consulting architect Irving Morrow fell in love with the warm reddish-orange primer coating the arriving steel. He formulated International Orange to harmonize with the golden Marin hills, contrast vividly against cool blue bay waters, and slice cleanly through coastal fog. Morrow also sculpted the South Tower\'s stepped Art Deco setbacks so the 746-foot steel legs taper skyward like twin modernist cathedrals.',
        pos: Object.freeze([-2.0, 1.85, 0.9]),
        camPos: Object.freeze([2.8, 4.4, 5.4]),
        lookAt: Object.freeze([-2.1, 3.6, 0])
      }),
      Object.freeze({
        id: 'cable-spinning',
        number: 2,
        title: '80,000 Miles of Parallel Steel Wire',
        era: '1935 – 1936 · Suspension Engineering',
        summary: 'Roebling spinning wheels wove 27,572 parallel galvanized steel wires into each 36.4-inch main cable.',
        detail:
          'Inside the cast-steel saddle cutaway before you, each 36.4-inch main cable bundles sixty-one hexagonal strands totaling 27,572 parallel galvanized steel wires—enough wire to circle Earth more than three times. John A. Roebling\'s Sons adapted aerial spinning wheels that shuttled back and forth across the strait day and night, compressing the loose wires under hydraulic collars until they formed a solid steel rope. Together, the two cables carry over 63,000 tons of tension down into concrete anchorages embedded in coastal bedrock.',
        pos: Object.freeze([0.0, 1.85, 1.0]),
        camPos: Object.freeze([1.5, 3.0, 3.3]),
        lookAt: Object.freeze([0, 2.45, 0.2])
      }),
      Object.freeze({
        id: 'safety-net',
        number: 3,
        title: 'The Halfway-to-Hell Club',
        era: '1936 – 1937 · Construction Safety',
        summary: "Joseph Strauss's pioneering safety net suspended beneath the deck caught 19 ironworkers during construction.",
        detail:
          'In an era when major bridge projects expected roughly one fatality per million dollars spent, chief engineer Joseph Strauss insisted on hard hats, glare-free goggles, and an unprecedented $130,000 safety net suspended under the entire roadway floor. The woven manila-rope net extended ten feet wider than the steelwork on both sides and saved nineteen ironworkers who proudly nicknamed themselves the "Halfway-to-Hell Club." Their survival set a new benchmark for workplace safety on high-altitude American civil engineering projects.',
        pos: Object.freeze([2.0, 1.85, 0.9]),
        camPos: Object.freeze([4.6, 1.1, 4.8]),
        lookAt: Object.freeze([0, -1.0, 0.5])
      }),
      Object.freeze({
        id: 'wind-and-fog',
        number: 4,
        title: 'Suspension Flex & Dual-Tone Foghorns',
        era: '1937 – Present · Aerodynamics & Navigation',
        summary: 'Engineered to sway up to 27 feet laterally in Pacific gales while distinct foghorns guide ships through Karl the Fog.',
        detail:
          'Because the Golden Gate strait funnels fierce Pacific winds and dense marine fog directly from the ocean into San Francisco Bay, structural engineer Charles Ellis designed the 4,200-foot main span to flex gracefully—swaying up to twenty-seven feet laterally and rising or falling sixteen feet with temperature shifts. Beneath the deck and at the South Pier, twin air-powered foghorns sound contrasting low-frequency pitches on staggered intervals so captains can triangulate the exact centre of the shipping channel even when visibility drops to zero.',
        pos: Object.freeze([-2.0, 1.85, -0.9]),
        camPos: Object.freeze([-4.4, 3.4, 3.8]),
        lookAt: Object.freeze([-1.0, 2.0, -7.5])
      }),
      Object.freeze({
        id: 'opening-day',
        number: 5,
        title: 'Pedestrian Opening Day (May 27, 1937)',
        era: 'May 27, 1937 · Inauguration',
        summary: '200,000 San Franciscans crossed on foot, roller skates, and stilts the day before vehicles rolled onto the deck.',
        detail:
          'At 6:00 a.m. on May 27, 1937, foghorns blared and toll gates swung wide for Pedestrian Day, welcoming roughly 200,000 exuberant Bay Area residents onto the fresh asphalt deck. Crowd members dashed across on foot, glided on roller skates, strode on tall wooden stilts, and pushed baby carriages between San Francisco and Marin County for the first time in history. The very next noon, President Franklin D. Roosevelt tapped a telegraph key in Washington, D.C., opening the Golden Gate Bridge to motor traffic.',
        pos: Object.freeze([2.0, 1.85, -0.9]),
        camPos: Object.freeze([4.2, 2.0, -5.2]),
        lookAt: Object.freeze([0, -0.3, 1.2])
      })
    ])
  })
});

export const INTERIOR_LIST = Object.freeze(Object.values(INTERIORS));

export function getInteriorById(id) {
  if (typeof id !== 'string' || !id) return null;
  return Object.prototype.hasOwnProperty.call(INTERIORS, id) ? INTERIORS[id] : null;
}

export function getInteriorForMap(mapId) {
  if (typeof mapId !== 'string' || !mapId) return null;
  return INTERIOR_LIST.find(item => item.mapId === mapId) || null;
}

export function getPlaqueById(interiorId, plaqueId) {
  const interior = getInteriorById(interiorId);
  if (!interior || typeof plaqueId !== 'string') return null;
  return interior.plaques.find(p => p.id === plaqueId) || null;
}

export function getNextPlaque(interiorId, currentPlaqueId, dir = 1) {
  const interior = getInteriorById(interiorId);
  if (!interior || !interior.plaques.length) return null;
  const list = interior.plaques;
  const idx = list.findIndex(p => p.id === currentPlaqueId);
  const step = dir < 0 ? -1 : 1;
  if (idx === -1) return step < 0 ? list[list.length - 1] : list[0];
  return list[(idx + step + list.length) % list.length];
}

export function isValidMode(interiorId, modeId) {
  const interior = getInteriorById(interiorId);
  if (!interior || typeof modeId !== 'string') return false;
  return interior.modes.some(m => m.id === modeId);
}
