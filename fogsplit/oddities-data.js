// FOGSPLIT — Live Tappable City Oddities Catalog & Optional City Field Journal
// Pure data and deterministic state helpers. Zero THREE, zero DOM, unit-testable in Node.
import { CAT_SCALE, PERSON_SCALE, clampOutsideHero, stepOutsideHero } from './pune/people-data.js';

export const ODDITY_KINDS = Object.freeze(['police-chase', 'cat-rub', 'quirk']);
export const CHASE_MODES = Object.freeze(['foot', 'bike', 'car']);

const freezeOddity = entry => Object.freeze({
  ...entry,
  gridPos: Object.freeze({ ...entry.gridPos }),
  reactions: Object.freeze(entry.reactions.map(r => Object.freeze({ ...r })))
});

export const ODDITIES_BY_MAP = Object.freeze({
  sf: Object.freeze([
    freezeOddity({
      id: 'sf-chase-bike',
      mapId: 'sf',
      kind: 'police-chase',
      chaseMode: 'bike',
      icon: '🏍️',
      title: 'Embarcadero Sourdough Bandit',
      headline: 'Scooter chase weaving past the Ferry Building',
      story: 'A hooded baker vaulted onto an electric scooter with a still-warm sourdough boule tucked under one arm while a motor officer threads the Market Street trolley tracks right behind. Commuters along the Embarcadero are already rating the cornering form out of ten.',
      hint: 'A whirr of sirens and warm sourdough crust drifts near the Ferry Building waterfront.',
      gridPos: { gx: 795, gy: 275 },
      reactions: [
        { id: 'cheer-officer', label: '🚓 Clear the lane', reply: 'The motor officer gives a quick two-finger salute as the cruiser leans cleanly past the palm trees.' },
        { id: 'smell-bread', label: '🥖 Rate the crust', reply: 'Honestly, leaving a trail of blistered sourdough aroma down Market Street is peak San Francisco.' },
        { id: 'log-dispatch', label: '📡 Radio dispatch', reply: 'Dispatch logs it as Code 4-BREAD — zero delays to your Ferry Plaza pickups.' }
      ]
    }),
    freezeOddity({
      id: 'sf-chase-car',
      mapId: 'sf',
      kind: 'police-chase',
      chaseMode: 'car',
      icon: '🚓',
      title: 'Nob Hill Getaway Sedan',
      headline: 'Red coupe catching air over a steep hill crest',
      story: 'A cherry-red getaway coupe is taking Nob Hill like a 1968 cinema stunt reel, trailed closely by a black-and-white cruiser with strobing roof bars. Even the cable-car gripman paused at the crest to watch the suspension test.',
      hint: 'Tire squeals and flashing red-blue strobes bounce off the Nob Hill crests.',
      gridPos: { gx: 535, gy: 325 },
      reactions: [
        { id: 'cinema-score', label: '🎬 10/10 Bullitt energy', reply: 'Somewhere a jazz bassline kicks in as both cars crest the hill without spilling a single coffee.' },
        { id: 'hold-cabs', label: '🚕 Pause uphill cabs', reply: 'Nearby drivers yield gracefully at the intersection until the siren echoes fade toward Chinatown.' },
        { id: 'check-brakes', label: '🔧 Respect the brakes', reply: 'Running a pursuit on a 16% grade is mostly an advertisement for ceramic brake pads.' }
      ]
    }),
    freezeOddity({
      id: 'sf-chase-foot',
      mapId: 'sf',
      kind: 'police-chase',
      chaseMode: 'foot',
      icon: '🏃',
      title: 'North Beach Espresso Sprinter',
      headline: 'Double-shot foot pursuit down Columbus Ave',
      story: 'A sprinter in a dark beanie bolted from a North Beach counter clutching a gold tin of rare single-origin beans, with a beat officer closing the gap stride for stride. Every cafe patio along the block is quietly cheering the cardio.',
      hint: 'Footsteps and a pocket whistle echo down the North Beach espresso strip.',
      gridPos: { gx: 625, gy: 195 },
      reactions: [
        { id: 'offer-water', label: '☕ Offer a refill', reply: 'The officer waves you off mid-stride — already fueled by a double macchiato.' },
        { id: 'cut-alley', label: '🧭 Point to the shortcut', reply: 'One quick nod toward the alley trims two full blocks off the chase.' },
        { id: 'admire-pace', label: '⏱️ Clock the split', reply: 'Sub-five-minute pace uphill in dress boots — North Beach legs are built different.' }
      ]
    }),
    freezeOddity({
      id: 'sf-cat-bodega',
      mapId: 'sf',
      kind: 'cat-rub',
      icon: '🐈',
      title: 'North Beach Calico at Your Feet',
      headline: 'A warm figure-8 ambush around your ankles',
      story: 'The reigning calico supervisor of North Beach trots right up to your shoes and weaves deliberate, purring figure-8 circles around your ankles. You are now legally required to pause city dispatch for at least three seconds of ear scratches.',
      hint: 'A soft tricolor tail flicks near the sidewalks, waiting to brush past your shoes.',
      gridPos: { gx: 585, gy: 225 },
      reactions: [
        { id: 'scritch', label: '💛 Scratch behind ears', reply: '*Prrrrr…* The calico leans her whole weight into your shin and closes both eyes blissfully.' },
        { id: 'pspsps', label: '✨ Whisper pspsps', reply: 'Two velvet ears swivel immediately; she circles your left ankle once more for good measure.' },
        { id: 'promote-sre', label: '🪪 Appoint Chief Purr Officer', reply: 'She accepts the badge by gently sitting directly on your shoelace.' }
      ]
    }),
    freezeOddity({
      id: 'sf-sea-lion',
      mapId: 'sf',
      kind: 'quirk',
      quirkType: 'sea-lion',
      icon: '🦭',
      title: 'Stubborn Pier 3 Sea Lion',
      headline: 'Refusing to yield a prime waterfront bollard',
      story: 'An unusually diplomatic sea lion has claimed the sunniest timber piling off Pier 3 and barks politely whenever a ferry horn interrupts his nap. Harbor crews simply painted a reserved parking stripe around him.',
      hint: 'A cheerful bark floats over the Pier 3 pilings whenever the bay breeze settles.',
      gridPos: { gx: 825, gy: 215 },
      reactions: [
        { id: 'wave-hello', label: '👋 Wave from the pier', reply: 'He claps one flipper enthusiastically and rolls onto his sunnier side.' },
        { id: 'toss-fish', label: '🐟 Tip a sardine', reply: 'Instant five-star waterfront review — he barks in approval.' },
        { id: 'respect-nap', label: '☀️ Do not disturb', reply: 'Honestly, nobody on the Embarcadero has better work-life balance.' }
      ]
    }),
    freezeOddity({
      id: 'sf-suitcase',
      mapId: 'sf',
      kind: 'quirk',
      quirkType: 'suitcase',
      icon: '🧳',
      title: 'Runaway Rolling Suitcase on Nob Hill',
      headline: 'Four swivel wheels achieving hillside velocity',
      story: 'A glossy teal carry-on slipped free from a curbside trunk and is coasting briskly down the slope with its silver handle proudly extended. Its owner jogs ten paces behind, negotiating verbally with gravity.',
      hint: 'The rhythmic clatter of four tiny caster wheels is picking up speed near Nob Hill.',
      gridPos: { gx: 485, gy: 355 },
      reactions: [
        { id: 'catch-handle', label: '✋ Catch the handle', reply: 'Clean grab! The grateful traveler promises to name their next carry-on after you.' },
        { id: 'cheer-wheels', label: '🛞 Admire the bearings', reply: 'Honestly, those silent Japanese swivel casters deserve an engineering award.' }
      ]
    }),
    freezeOddity({
      id: 'sf-sax',
      mapId: 'sf',
      kind: 'quirk',
      quirkType: 'sax',
      icon: '🎷',
      title: 'North Beach Twilight Saxophonist',
      headline: 'Floating golden jazz riffs into the bay fog',
      story: 'Beneath a warm corner streetlamp, a fedora-clad saxophonist threads velvet twilight chords straight into the rolling Karl the Fog mist. Even hurrying commuters slow their stride for eight bars.',
      hint: 'Warm brass notes drift lazily out of a fog-lit North Beach street corner.',
      gridPos: { gx: 660, gy: 255 },
      reactions: [
        { id: 'drop-tip', label: '🪙 Drop a golden note', reply: 'He dips the brass bell in thanks and kicks into a silky double-time solo.' },
        { id: 'linger', label: '🌙 Listen in the fog', reply: 'City dispatch can wait four bars — the bay mist practically glows around the melody.' }
      ]
    })
  ]),

  pune: Object.freeze([
    freezeOddity({
      id: 'pune-chase-foot',
      mapId: 'pune',
      kind: 'police-chase',
      chaseMode: 'foot',
      icon: '🏃',
      title: 'Kasba Peth Vada-Pav Dash',
      headline: 'Sprint past the Delhi Darwaza with a hot paper bag',
      story: 'A mischievous lane-runner bolted from a buzzing Kasba Peth stall clutching a golden parcel of piping-hot vada-pav and fried green chillies, with a sharp-eyed khaki constable sprinting close behind. Old-city shopkeepers narrate every turn like a final-over run chase.',
      hint: 'A whistle and rapid footsteps wind through the historic lanes near Shaniwar Wada.',
      lon: 73.8572,
      lat: 18.5206,
      gridPos: { gx: 638, gy: 661 },
      reactions: [
        { id: 'cheer-constable', label: '🚨 Point down the gully', reply: 'The constable grins, cuts past the flower cart, and closes the gap in three strides.' },
        { id: 'save-chutney', label: '🌶️ Protect the garlic chutney', reply: 'Whatever happens, the dry red lasun chutney must remain unspilled.' },
        { id: 'commentate', label: '🏏 Call it like cricket', reply: '"Quick single past Shaniwar Wada — and the throw is right on the stumps!"' }
      ]
    }),
    freezeOddity({
      id: 'pune-chase-bike',
      mapId: 'pune',
      kind: 'police-chase',
      chaseMode: 'bike',
      icon: '🛵',
      title: 'Baner Scooter Getaway',
      headline: 'Zig-zagging down Balewadi High Street at dusk',
      story: 'A souped-up scooter darted past the cafe fairy lights of Balewadi High Street with a flashing police motorcycle sweeping smoothly into the apex behind it. Outdoor diners lift their iced coffees to admire the tight cornering radius.',
      hint: 'Flashing red-blue LEDs weave between the warm cafe lights of Balewadi and Baner.',
      lon: 73.7778,
      lat: 18.5678,
      gridPos: { gx: 187, gy: 379 },
      reactions: [
        { id: 'flash-green', label: '🟢 Sync the High Street signal', reply: 'The police bike glides cleanly through the bend with zero coffee tables disturbed.' },
        { id: 'rate-lean', label: '🏍️ Rate the corner lean', reply: 'Zero lane-splitting chaos — pure Baner evening choreography.' },
        { id: 'order-coffee', label: '☕ Keep the cold brew steady', reply: 'Balewadi regulars barely blink; cold brew levels remain undisturbed.' }
      ]
    }),
    freezeOddity({
      id: 'pune-chase-car',
      mapId: 'pune',
      kind: 'police-chase',
      chaseMode: 'car',
      icon: '🚓',
      title: 'Nagar Road Cruiser Chase',
      headline: 'Flashing lightbar sweeping between Yerawada and Sangam',
      story: 'A bright red getaway coupe tried to outrun evening traffic along the Nagar Road corridor, only to meet a brisk police interceptor strobing red and blue toward Sangam Bridge. Every commuter on the flyover suddenly knows the exact alternate route.',
      hint: 'A strobing roof lightbar flickers along the corridor between Yerawada and Sangam.',
      lon: 73.8765,
      lat: 18.5495,
      gridPos: { gx: 748, gy: 488 },
      reactions: [
        { id: 'clear-flyover', label: '🌉 Open the Sangam lane', reply: 'Traffic parts cleanly like monsoon clouds as the cruiser seals the loop.' },
        { id: 'shortcut-tip', label: '🗺️ Suggest a Yerawada bypass', reply: 'Every Pune driver within two kilometres immediately offers three better shortcuts.' }
      ]
    }),
    freezeOddity({
      id: 'pune-cat-toffee',
      mapId: 'pune',
      kind: 'cat-rub',
      icon: '🐈',
      title: 'Toffee Brushing Your Ankles',
      headline: 'Balewadi High Street’s least-qualified SRE demands chin scratches',
      story: 'Toffee spots you strolling down Balewadi High Street, trots right over with her calico tail held high, and begins weaving silky figure-8 circles around your ankles. A faint pager buzzes somewhere underneath her favorite sunny cafe curb.',
      hint: 'Warm golden *purr* motes trail a calico cat along Balewadi High Street — she follows curious walkers.',
      lon: 73.77431,
      lat: 18.57072,
      gridPos: { gx: 167, gy: 362 },
      talkPersonId: 'toffee',
      reactions: [
        { id: 'chin-scratch', label: '💛 Give chin scratches', reply: '*Mrrp!* Toffee arches her back against your ankles and purrs loud enough to trigger an audio alert.' },
        { id: 'check-pager', label: '📟 Check her pager', reply: 'Status: SEV-0 (Snack Bowl Below 80%). Mitigation: immediate treats.' },
        { id: 'walk-together', label: '🐾 Stroll the block together', reply: 'Toffee trots proudly beside your footsteps, supervising every intersection.' }
      ]
    }),
    freezeOddity({
      id: 'pune-chai-debate',
      mapId: 'pune',
      kind: 'quirk',
      quirkType: 'chai-rickshaw',
      icon: '🛺',
      title: 'Chai Tapri Rickshaw Horn-Off',
      headline: 'Steaming cutting chai meets an Aundh shortcut debate',
      story: 'Beside a brass kettle whistling with ginger-cardamom chai in Aundh, a yellow-black auto-rickshaw holds court over the eternal debate: Baner Link Road or University Circle at 6 PM. Two friendly horn chirps settle nothing, so everyone orders another cutting chai.',
      hint: 'Ginger chai steam and cheerful auto-rickshaw chirps rise near the Aundh lanes.',
      lon: 73.8092,
      lat: 18.5612,
      gridPos: { gx: 365, gy: 418 },
      reactions: [
        { id: 'order-cutting', label: '🍵 Order cutting chai', reply: 'Piping hot adrak chai arrives in a tiny glass — instant +100 city morale.' },
        { id: 'vote-link-road', label: '🛣️ Vote Aundh–Baner Link', reply: 'The rickshaw driver nods solemnly: "Meter se, boss, zero signal!"' },
        { id: 'honk-back', label: '📣 Friendly double-chirp', reply: '*Beep-beep!* The entire tapri grins and raises their glasses.' }
      ]
    }),
    freezeOddity({
      id: 'pune-dhol-tasha',
      mapId: 'pune',
      kind: 'quirk',
      quirkType: 'dhol-tasha',
      icon: '🥁',
      title: 'Dhol-Tasha Rehearsal Troupe',
      headline: 'Thunderous saffron-turban rhythm rolling out of Old Pune',
      story: 'A tight-knit pathak in crisp white kurtas and saffron phetas locks into a spine-tingling dhol-tasha cadence beside the old stone walls of Pune. Every synchronized beat sends a warm golden tremor right down the street.',
      hint: 'Synchronized dhol beats and flashes of saffron pulse near Old Pune and Shaniwar Wada.',
      lon: 73.8535,
      lat: 18.5180,
      gridPos: { gx: 617, gy: 676 },
      reactions: [
        { id: 'clap-beat', label: '👏 Clap on the sam', reply: 'The lead tasha player smiles and cranks the tempo up a notch in tight unison!' },
        { id: 'feel-bass', label: '🪘 Feel the rhythm', reply: 'You can practically feel the resonance in your ribs from three blocks away.' }
      ]
    }),
    freezeOddity({
      id: 'pune-peacock',
      mapId: 'pune',
      kind: 'quirk',
      quirkType: 'peacock',
      icon: '🦚',
      title: 'Monsoon Peacock on Vetal Tekdi',
      headline: 'Iridescent teal-gold fan unfurled above the treeline',
      story: 'Perched calmly on a breezy Vetal Tekdi clearing, a wild peacock unfurls a full emerald-and-gold tail fan as morning walkers pause mid-trail. For ten quiet seconds the entire city skyline feels like a nature reserve.',
      hint: 'An emerald-and-gold shimmer dances along the breezy crest of Vetal Tekdi.',
      lon: 73.8153,
      lat: 18.5256,
      gridPos: { gx: 400, gy: 631 },
      reactions: [
        { id: 'snap-photo', label: '📸 Quietly admire', reply: 'He holds the regal pose for three full seconds, shimmering like stained glass.' },
        { id: 'whisper-wow', label: '🌿 Keep the trail calm', reply: 'Morning joggers tip-toe past in hushed delight while the Sahyadri breeze rustles.' }
      ]
    })
  ]),

  nyc: Object.freeze([
    freezeOddity({
      id: 'nyc-chase-car',
      mapId: 'nyc',
      kind: 'police-chase',
      chaseMode: 'car',
      icon: '🚓',
      title: 'Midtown Express Pursuit',
      headline: 'Siren echo bouncing off rain-slick Midtown glass',
      story: 'A crimson coupe darts across a rain-glossed Midtown avenue with an NYPD cruiser glued to its bumper, painting the wet asphalt in strobing red and blue reflections. Not a single umbrella-carrying pedestrian breaks stride.',
      hint: 'Strobing red-blue reflections dance across the wet Midtown avenues.',
      gridPos: { gx: 265, gy: 285 },
      reactions: [
        { id: 'green-wave', label: '🚦 Trigger green wave', reply: 'Midtown avenues open up cleanly so the pursuit never tangles your yellow cabs.' },
        { id: 'nyc-shrug', label: '☔ Classic Tuesday', reply: 'Three New Yorkers walk past without even lowering their podcasts.' }
      ]
    }),
    freezeOddity({
      id: 'nyc-chase-foot',
      mapId: 'nyc',
      kind: 'police-chase',
      chaseMode: 'foot',
      icon: '🏃',
      title: 'SoHo Bagel Bandit',
      headline: 'Everything-bagel sprint past cast-iron loft stoops',
      story: 'A fleet-footed prankster in a dark hoodie dashed out of a SoHo corner deli with a golden sack of toasted everything bagels while a beat cop pursues briskly down the cobblestones. Sesame seeds mark the entire getaway vector.',
      hint: 'A whistle and the faint scent of toasted everything bagels dart through SoHo.',
      gridPos: { gx: 245, gy: 725 },
      reactions: [
        { id: 'follow-seeds', label: '🥯 Track the sesame trail', reply: 'The officer laughs — easiest forensic breadcrumb trail in Lower Manhattan.' },
        { id: 'check-schmear', label: '🧈 Ask about scallion cream cheese', reply: 'Confirmed: double scallion schmear, worth every sprint step.' }
      ]
    }),
    freezeOddity({
      id: 'nyc-cat-bodega',
      mapId: 'nyc',
      kind: 'cat-rub',
      icon: '🐈',
      title: 'SoHo Bodega Tabby',
      headline: 'Inspecting your shoelaces with corner-store authority',
      story: 'Stepping off a warm cardboard throne by the deli door, a striped bodega tabby trots over to weave brisk, purring figure-8 loops around your shoes. He pays zero rent and runs the entire block with benevolent paws.',
      hint: 'A confident striped tail weaves between SoHo sidewalks, greeting friendly walkers.',
      gridPos: { gx: 295, gy: 690 },
      reactions: [
        { id: 'pet-boss', label: '💛 Pet the store manager', reply: '*Prrrrr!* He approves your dispatch metrics and nudges your ankle politely.' },
        { id: 'buy-snack', label: '🐟 Offer a deli treat', reply: 'Instant VIP neighborhood status unlocked across all of Lower Manhattan.' }
      ]
    }),
    freezeOddity({
      id: 'nyc-pigeon',
      mapId: 'nyc',
      kind: 'quirk',
      quirkType: 'pigeon',
      icon: '🐦',
      title: 'DUMBO Pizza-Carrying Pigeon',
      headline: 'Hauling a full Brooklyn corner slice with zero remorse',
      story: 'Strutting proudly along the DUMBO cobblestones, one fearless Brooklyn pigeon is transporting an entire triangular pepperoni slice nearly twice its own wingspan. Tourists immediately stop photographing the bridge to document true urban ambition.',
      hint: 'A suspiciously triangular shadow struts boldly across the DUMBO waterfront.',
      gridPos: { gx: 765, gy: 735 },
      reactions: [
        { id: 'salute-hustle', label: '🍕 Salute the hustle', reply: 'He bobs his iridescent neck once and refuses to drop a single pepperoni.' },
        { id: 'fold-slice', label: '🤌 Suggest folding it', reply: 'True New Yorker technique — he tucks the crust and struts faster.' }
      ]
    }),
    freezeOddity({
      id: 'nyc-jazz',
      mapId: 'nyc',
      kind: 'quirk',
      quirkType: 'jazz-trio',
      icon: '🎺',
      title: 'Washington Square Brass Trio',
      headline: 'Warm upright brass groove under the park arch',
      story: 'Three street musicians lock into a joyful brass-and-snare pocket beneath the glow of Washington Square, floating golden syncopated notes over the rain-cooled air. Even the crosswalk signal seems to blink in 4/4 time.',
      hint: 'Warm brass harmony floats from a lively corner near Washington Square.',
      gridPos: { gx: 315, gy: 585 },
      reactions: [
        { id: 'encore', label: '🎶 Request an encore', reply: 'The trumpeter grins and launches straight into a jubilant New York brass chorus!' },
        { id: 'tap-foot', label: '🥁 Tap along', reply: 'Nearby commuters pick up the groove and the whole plaza lights up.' }
      ]
    })
  ]),

  stadium: Object.freeze([
    freezeOddity({
      id: 'stadium-chase-foot',
      mapId: 'stadium',
      kind: 'police-chase',
      chaseMode: 'foot',
      icon: '🏃',
      title: 'Mascot Hat Heist',
      headline: 'Post-game sprint around the outer arena concourse',
      story: 'A cheeky superfan bolted across the stadium plaza waving the giant golden team mascot hat while arena security sprints smoothly in pursuit. Half the exiting crowd treats it as bonus overtime entertainment.',
      hint: 'Cheers and a rapid foot chase circle the central stadium concourse.',
      gridPos: { gx: 410, gy: 580 },
      reactions: [
        { id: 'sound-horn', label: '📣 Cue stadium jumbotron', reply: 'A playful spotlight tracks the sprint as security tags the hat back cleanly.' },
        { id: 'wave-foam', label: '🖐️ Wave foam finger', reply: 'The exiting crowd bursts into a spontaneous stadium wave!' }
      ]
    }),
    freezeOddity({
      id: 'stadium-cat-gate',
      mapId: 'stadium',
      kind: 'cat-rub',
      icon: '🐈',
      title: 'Gate 4 Lucky Cat',
      headline: 'Weaving good-luck figure-8s around departing fans',
      story: 'Known by every usher as the undefeated charm of Gate 4, a sleek golden-tabby cat trots out to brush softly around your ankles and purr through the post-game hum. Fans swear the home team never loses when she greets them.',
      hint: 'A gentle purring silhouette curls near Gate 4, looking for friendly ankles.',
      gridPos: { gx: 635, gy: 435 },
      reactions: [
        { id: 'pet-lucky', label: '🍀 Pet for good luck', reply: '*Prrr!* Gate 4 Lucky Cat leans against your shoe — guaranteed smooth exit surge.' },
        { id: 'share-popcorn', label: '🍿 Offer a tiny crumb', reply: 'She sniffs politely, prefers ear scratches, and does one extra victory circle.' }
      ]
    }),
    freezeOddity({
      id: 'stadium-drumline',
      mapId: 'stadium',
      kind: 'quirk',
      quirkType: 'jazz-trio',
      icon: '🥁',
      title: 'Victory Concourse Brass',
      headline: 'Post-game horn trio serenading the cab queue',
      story: 'Three jubilant brass and snare players set up right beside the East plaza pickup loop, turning the post-game cab wait into a mini street parade. Riders dance in line while golden rhythm motes float skyward.',
      hint: 'Celebratory brass riffs echo from the stadium exit plaza.',
      gridPos: { gx: 615, gy: 605 },
      reactions: [
        { id: 'join-clap', label: '👏 Join the beat', reply: 'The snare drummer spins a stick and drops a crisp victory cadence!' },
        { id: 'thank-band', label: '🎺 Toast the trio', reply: 'Wait happiness jumps — nobody minds waiting two extra seconds with live brass.' }
      ]
    })
  ])
});

export function getOdditiesForMap(mapId) {
  return ODDITIES_BY_MAP[mapId] || [];
}

export function getOddityById(oddityId) {
  if (!oddityId) return null;
  for (const list of Object.values(ODDITIES_BY_MAP)) {
    const match = list.find(item => item.id === oddityId);
    if (match) return match;
  }
  return null;
}

// True when an oddity's physical 3D actor is already rendered by the map's live roster/people system
// (e.g. Pune's Toffee cat in people.js), so oddities.js drives that single roster actor instead of
// spawning a second independent cat mesh.
export function isRosterBackedOddity(oddity) {
  return Boolean(oddity && oddity.kind === 'cat-rub' && oddity.talkPersonId);
}

// Pure follow-and-figure-eight ankle-rub movement stepper shared by standalone cat oddities (SF/NYC/Stadium)
// and roster-backed Pune Toffee. Roster-backed cats scale their follow range, trot speed, weave radius, and
// release threshold directly from CAT_SCALE/PERSON_SCALE while standalone SF/NYC/Stadium cats stay unchanged.
export function stepCatRubEncounter({
  x,
  z,
  baseX,
  baseZ,
  catAngle = 0,
  catHeading = 0,
  dt = 0.016,
  focusTarget = null,
  mapId = 'sf',
  getHeightAt = null,
  reducedMotion = false,
  patrolTarget = null,
  avoidZones = null,
  rosterBacked = false,
  drivingRoster = false
}) {
  const stepDt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0.016));
  const isPune = mapId === 'pune';
  const followRadius = rosterBacked ? 22 * PERSON_SCALE : (isPune ? 4.4 : 5.4);
  const stopDist = rosterBacked ? 3.2 * CAT_SCALE : (isPune ? 0.22 : 0.42);
  const minStepOffset = rosterBacked ? 2.0 * CAT_SCALE : (isPune ? 0.12 : 0.24);
  const trotSpeed = rosterBacked
    ? (reducedMotion ? 1.3 : 3.2) * CAT_SCALE
    : (isPune ? 0.55 : 0.95) * (reducedMotion ? 0.37 : 1);
  const rx = rosterBacked ? 2.4 * CAT_SCALE : (isPune ? 0.13 : 0.28);
  const rz = rosterBacked ? 1.5 * CAT_SCALE : (isPune ? 0.08 : 0.17);
  const weaveOmega = rosterBacked
    ? (reducedMotion ? 0.45 : 1.35)
    : (reducedMotion ? 0.45 : 1.75);
  const safeH = (wx, wz) => {
    if (typeof getHeightAt === 'function') {
      const y = getHeightAt(mapId, wx, wz);
      if (Number.isFinite(y)) return y;
    }
    return 0.18;
  };

  const homeX = rosterBacked && Number.isFinite(patrolTarget?.x) ? patrolTarget.x : baseX;
  const homeZ = rosterBacked && Number.isFinite(patrolTarget?.z) ? patrolTarget.z : baseZ;

  let anchorX = homeX;
  let anchorZ = homeZ;
  let inRange = false;
  if (focusTarget && Number.isFinite(focusTarget.x) && Number.isFinite(focusTarget.z)) {
    const fx = focusTarget.x;
    const fz = focusTarget.z;
    if (safeH(fx, fz) >= 0.02 && Math.hypot(fx - homeX, fz - homeZ) <= followRadius) {
      anchorX = fx;
      anchorZ = fz;
      inRange = true;
    }
  }

  if (rosterBacked && !inRange) {
    if (!drivingRoster) {
      return {
        x,
        y: safeH(x, z),
        z,
        catAngle,
        catHeading,
        roll: 0,
        stepDist: 0,
        mode: 'patrol',
        inRange: false,
        drivingRoster: false,
        released: false
      };
    }
    const maxStep = trotSpeed * stepDt;
    const moved = stepOutsideHero(avoidZones, x, z, homeX, homeZ, maxStep);
    const heading = moved.stepDist > 1e-7 ? Math.atan2(moved.x - x, moved.z - z) : catHeading;
    if (moved.reached) {
      return {
        x: moved.x,
        y: safeH(moved.x, moved.z),
        z: moved.z,
        catAngle,
        catHeading: heading,
        roll: 0,
        stepDist: moved.stepDist,
        mode: 'patrol',
        inRange: false,
        drivingRoster: false,
        released: true
      };
    }
    return {
      x: moved.x,
      y: safeH(moved.x, moved.z),
      z: moved.z,
      catAngle,
      catHeading: heading,
      roll: 0,
      stepDist: moved.stepDist,
      mode: 'return',
      inRange: false,
      drivingRoster: true,
      released: false
    };
  }

  const safeAnchor = avoidZones ? clampOutsideHero(avoidZones, anchorX, anchorZ) : { x: anchorX, z: anchorZ };
  const dx = safeAnchor.x - x;
  const dz = safeAnchor.z - z;
  const distToAnchor = Math.hypot(dx, dz);
  let nextX = x;
  let nextZ = z;
  let nextAngle = catAngle;
  let nextHeading = catHeading;
  let mode = 'weave';
  let stepDist = 0;

  if (distToAnchor > stopDist) {
    // Smooth trot toward player's ground focus (closed-loop, zero teleport, steering around any landmark plate)
    const stepBudget = Math.max(0, Math.min(distToAnchor - minStepOffset, trotSpeed * stepDt));
    const moved = stepOutsideHero(avoidZones, x, z, safeAnchor.x, safeAnchor.z, stepBudget);
    nextX = moved.x;
    nextZ = moved.z;
    stepDist = moved.stepDist;
    if (stepDist > 1e-7) {
      nextHeading = Math.atan2(nextX - x, nextZ - z);
    }
    mode = 'follow';
  } else {
    // Gentle figure-8 ankle-rub weave around the focus point
    nextAngle += stepDt * weaveOmega;
    const targetX = safeAnchor.x + Math.sin(nextAngle) * rx;
    const targetZ = safeAnchor.z + Math.sin(nextAngle * 2) * rz;
    const mx = targetX - x;
    const mz = targetZ - z;
    const blend = Math.min(1, stepDt * 6.5);
    const rawX = x + mx * blend;
    const rawZ = z + mz * blend;
    const clamped = rosterBacked
      ? stepOutsideHero(avoidZones, x, z, rawX, rawZ, trotSpeed * stepDt)
      : (avoidZones ? clampOutsideHero(avoidZones, rawX, rawZ) : { x: rawX, z: rawZ });
    nextX = clamped.x;
    nextZ = clamped.z;
    stepDist = Math.hypot(nextX - x, nextZ - z);
    if (stepDist > 1e-7) {
      nextHeading = Math.atan2(nextX - x, nextZ - z);
    }
  }

  const roll = reducedMotion ? 0 : Math.sin(nextAngle * 2) * 0.11;
  return {
    x: nextX,
    y: safeH(nextX, nextZ),
    z: nextZ,
    catAngle: nextAngle,
    catHeading: nextHeading,
    roll,
    stepDist,
    mode,
    inRange,
    drivingRoster: Boolean(rosterBacked),
    released: false
  };
}

// --- Optional City Field Journal (pure, deterministic, serializable) ---

export function createJournalState() {
  return {
    discovered: {},
    interiors: {},
    reactions: {}
  };
}

export function recordDiscovery(journal, mapId, oddityId) {
  const list = getOdditiesForMap(mapId);
  const total = list.length;
  if (!journal || !mapId || !oddityId) {
    return { isNew: false, found: 0, total };
  }
  if (!journal.discovered || typeof journal.discovered !== 'object') {
    journal.discovered = {};
  }
  const existing = Array.isArray(journal.discovered[mapId]) ? journal.discovered[mapId] : [];
  const valid = list.some(o => o.id === oddityId);
  if (!valid) {
    return { isNew: false, found: existing.length, total };
  }
  if (!Array.isArray(journal.discovered[mapId])) {
    journal.discovered[mapId] = [];
  }
  const bucket = journal.discovered[mapId];
  if (bucket.includes(oddityId)) {
    return { isNew: false, found: bucket.length, total };
  }
  bucket.push(oddityId);
  return { isNew: true, found: bucket.length, total };
}

export function recordInteriorVisit(journal, mapId, interiorId) {
  if (!journal || !mapId || !interiorId) {
    return { isNew: false };
  }
  if (!journal.interiors || typeof journal.interiors !== 'object') {
    journal.interiors = {};
  }
  if (!Array.isArray(journal.interiors[mapId])) {
    journal.interiors[mapId] = [];
  }
  const bucket = journal.interiors[mapId];
  if (bucket.includes(interiorId)) {
    return { isNew: false };
  }
  bucket.push(interiorId);
  return { isNew: true };
}

export function recordReaction(journal, oddityId, reactionId) {
  if (!journal || !oddityId || !reactionId) {
    return { oddityId: oddityId || null, reactionId: reactionId || null, reply: null };
  }
  if (!journal.reactions || typeof journal.reactions !== 'object') {
    journal.reactions = {};
  }
  journal.reactions[oddityId] = reactionId;
  const oddity = getOddityById(oddityId);
  const reaction = oddity?.reactions?.find(r => r.id === reactionId) || null;
  return {
    oddityId,
    reactionId,
    reply: reaction ? reaction.reply : null
  };
}

export function getMapJournalSummary(journal, mapId) {
  const list = getOdditiesForMap(mapId);
  const discArr = Array.isArray(journal?.discovered?.[mapId]) ? journal.discovered[mapId] : [];
  const discSet = new Set(discArr);
  const intArr = Array.isArray(journal?.interiors?.[mapId]) ? journal.interiors[mapId] : [];
  const items = list.map(o => ({
    id: o.id,
    icon: o.icon,
    title: o.title,
    hint: o.hint,
    kind: o.kind,
    discovered: discSet.has(o.id)
  }));
  const found = items.filter(i => i.discovered).length;
  return {
    found,
    total: list.length,
    interiorsFound: intArr.length,
    items
  };
}

export function pickNextNudge(journal, mapId, cursor = 0) {
  const list = getOdditiesForMap(mapId);
  if (!list.length) return null;
  const discArr = Array.isArray(journal?.discovered?.[mapId]) ? journal.discovered[mapId] : [];
  const discSet = new Set(discArr);
  const undiscovered = list.filter(o => !discSet.has(o.id));
  const pool = undiscovered.length ? undiscovered : list;
  const rawIndex = Number.isFinite(cursor) ? Math.trunc(cursor) : 0;
  const idx = ((rawIndex % pool.length) + pool.length) % pool.length;
  return pool[idx];
}
