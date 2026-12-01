// Soundcheck at Monsoon Lake · pure, dependency-free script, missions and grading data.
//
// Shape notes for renderers:
//  - CAST (alias SPECIALISTS) carries an explicit `appearance` profile so the world can render
//    six distinct, realistic humans: skinTone / hairColor / hairStyle / outfit colours / props.
//  - Interactions reference the notebook (NOTEBOOK_ENTRIES) and codex (CODEX_CARDS) by id:
//      requiresNotebookId -> the entry that must already be in the notebook,
//      unlocksNotebookId / unlocksCodexId -> what the interaction adds.
//  - Station `inspectActions[].simCommands` are the exact calls to make on the mission's simulator
//    (see sim.js); `missionId` says which simulator they belong to.

export const GAME_META = {
  title: 'Soundcheck at Monsoon Lake',
  subtitle: 'A Playable Systems Mystery at Dusk',
  route: '/sev1/',
  defaultWorkersAiEndpoint: 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/chat'
};

export const ZONES = {
  bazaar: {
    id: 'bazaar',
    name: 'Chai & Kokum Bazaar Lane',
    shortName: 'Bazaar Lane',
    color: '#fbbf24',
    position: { x: 0, z: 4 },
    radius: 13,
    description: 'Handmade paper lanterns swaying above woven rugs, banyan trees, and Leela’s chai & kokum-cocktail lane.'
  },
  pontoon: {
    id: 'pontoon',
    name: 'Monsoon Lake Pontoon',
    shortName: 'Lake Pontoon',
    color: '#38bdf8',
    position: { x: -20, z: -8 },
    radius: 10,
    description: 'Weathered timber jetty extending over the rain-cooled lake where Ira reconciles receipts.'
  },
  north_gate: {
    id: 'north_gate',
    name: 'North Gate & Ridge Trail',
    shortName: 'North Gate',
    color: '#fb7185',
    position: { x: 20, z: -8 },
    radius: 10,
    description: 'Festival admission lanes and jungle ridge uplink tower where Dev manages the encore crowd.'
  },
  control_tent: {
    id: 'control_tent',
    name: 'Control Tent & Lakeside Stage',
    shortName: 'Control Tent',
    color: '#a78bfa',
    position: { x: 0, z: -22 },
    radius: 11,
    description: 'Glowing server stacks and field consoles beside Mira’s hillside stage overlooking the lake.'
  }
};

export const CODEX_CARDS = [
  {
    id: 'same_name_same_charge',
    number: '01',
    title: 'Same Name, Same Charge',
    technicalName: 'Idempotency keys',
    domain: 'Payments',
    level: 'Core',
    mentalModel: 'A retry is the same purchase asked again, so it carries the same name (the key). The processor sees the name, finds its earlier answer, and returns it instead of charging again.',
    productionTrap: 'Making up a fresh name for every attempt. Each “scan again” then looks like a brand-new purchase, and the customer pays twice.',
    interviewSoundbite: 'The key names the purchase, not the attempt. If a retry changes the key, it is not a retry; it is a second charge.'
  },
  {
    id: 'ask_the_ledger',
    number: '02',
    title: 'Ask the Ledger, Not the Screen',
    technicalName: 'Reconciliation and source of truth',
    domain: 'Payments',
    level: 'Core',
    mentalModel: 'A lost reply means “I don’t know”, not “it failed”. The processor’s ledger is the source of truth; screens are made to agree with it, never the other way round.',
    productionTrap: 'Treating silence as failure and trying again, or painting a screen green to calm everyone down.',
    interviewSoundbite: 'When the reply is lost, query the source of truth before retrying. If you cannot reach it, say “unresolved” and give a follow-up deadline.'
  },
  {
    id: 'once_is_enough',
    number: '03',
    title: 'Once Is Enough',
    technicalName: 'Duplicate and out-of-order events',
    domain: 'Messaging',
    level: 'Core',
    mentalModel: 'Messages can arrive twice, late, or in the wrong order. Remember which event ids you have already applied, and never let an older fact undo a newer one.',
    productionTrap: 'Applying every webhook as if it were fresh news, so a late “pending” turns a paid order back into an unpaid one.',
    interviewSoundbite: 'Deduplicate by event id and make state changes one-directional.'
  },
  {
    id: 'broken_road_then_math',
    number: '04',
    title: 'Find the Broken Road, Then Do the Math',
    technicalName: 'Fault isolation and capacity',
    domain: 'Reliability',
    level: 'Senior',
    mentalModel: 'When everything looks down, ask which road is closed. Here the venue uplink was down while the room and the cloud were fine. Then size the fix with arithmetic: drain rate = capacity − arrivals.',
    productionTrap: 'Scaling the healthy side (more cloud replicas) while the road is closed, or guessing a clearing time instead of computing it.',
    interviewSoundbite: 'Separate uplink, local network and service health first; then queue time is backlog ÷ (capacity − arrivals).'
  },
  {
    id: 'one_door_one_check',
    number: '05',
    title: 'One Door, One Check',
    technicalName: 'Atomic uniqueness and partitions',
    domain: 'Data Integrity',
    level: 'Senior',
    mentalModel: 'A ticket can be used once only if one place decides, atomically. Two scanners that each “check, then write” will both say yes. A uniqueness rule inside the store makes the second one fail.',
    productionTrap: 'Assuming two disconnected lanes can still promise global uniqueness. They cannot; hand ambiguous cases to a person.',
    interviewSoundbite: 'Enforce uniqueness in one authority with an atomic insert; when partitioned, hold and escalate rather than guess.'
  },
  {
    id: 'offline_by_design',
    number: '06',
    title: 'Offline by Design',
    technicalName: 'Air-gapped operation',
    domain: 'Resilience',
    level: 'Staff',
    mentalModel: 'No cloud is a design constraint, not an outage. Bring your own names and time, trusted keys, signed bundles, a durable journal with receipts, a disk budget, and an honest money boundary.',
    productionTrap: 'Quietly depending on the cloud for names, logins, images, backups or card approval, and finding out at boot.',
    interviewSoundbite: 'List everything the rig reaches for on the way up, and replace each reach with something on the bench.'
  }
];

export const NOTEBOOK_ENTRIES = {
  m1_pending_screens: {
    id: 'm1_pending_screens',
    missionId: 'm1_chai_100',
    title: 'Two Screens, One Shrug',
    claim: 'Phone and till disagree with reality, not with each other: both only know the request left, not whether it landed.',
    evidence: 'Phone: Pending. Till: Awaiting confirmation. Processor: HIDDEN until someone looks.',
    remainingDoubt: 'Did the payment actually happen?',
    codexId: 'ask_the_ledger'
  },
  m1_reply_lost: {
    id: 'm1_reply_lost',
    missionId: 'm1_chai_100',
    title: 'A1 Went Out; Nothing Came Back',
    claim: 'The first request may have succeeded even though the phone never heard back.',
    evidence: 'Request journal: A1 with key K17 for ₹100 at tick 3, reply LOST.',
    remainingDoubt: 'What did the processor record for K17?',
    codexId: 'ask_the_ledger'
  },
  m1_processor_has_c9: {
    id: 'm1_processor_has_c9',
    missionId: 'm1_chai_100',
    title: 'The Processor Already Has C9',
    claim: 'The money moved; only the news got lost.',
    evidence: 'Pontoon ledger: capture C9, ₹100, key K17, recorded at tick 3.',
    remainingDoubt: 'How do we make the phone and till agree without charging again?',
    codexId: 'ask_the_ledger'
  },
  m1_scan_again_double: {
    id: 'm1_scan_again_double',
    missionId: 'm1_chai_100',
    title: '“Scan Again” Charges Twice',
    claim: 'A fresh key is a fresh purchase: scanning again creates a second capture.',
    evidence: 'Replay desk: key K17_NEW_2 created capture C10. ₹200 captured for a ₹100 order, and the screen still turned green.',
    remainingDoubt: 'Can the experiment be undone safely?',
    codexId: 'same_name_same_charge'
  },
  m1_rewind_restores: {
    id: 'm1_rewind_restores',
    missionId: 'm1_chai_100',
    title: 'Rewind Restores the Whole Timeline',
    claim: 'Rewinding to a checkpoint restores orders, captures, deliveries and the clock; what you saw afterwards is labelled as a discarded timeline.',
    evidence: 'After rewind: one capture (C9), clock back at the checkpoint, C10 listed as discarded evidence.',
    remainingDoubt: 'What is the safe retry?',
    codexId: null
  },
  m1_same_key_converges: {
    id: 'm1_same_key_converges',
    missionId: 'm1_chai_100',
    title: 'Same Key, Same Answer',
    claim: 'Retrying with K17 returns the existing capture C9 and converges phone and till with zero duplicate capture.',
    evidence: 'Replay desk: same-key retry returned C9; phone and till both say Paid (C9); captures for O17 = 1.',
    remainingDoubt: 'What if the amount changes, or the webhook arrives twice?',
    codexId: 'same_name_same_charge'
  },
  m1_conflict_409: {
    id: 'm1_conflict_409',
    missionId: 'm1_chai_100',
    title: 'Same Key, Different Amount: 409',
    claim: 'Reusing K17 with a changed amount is refused with a conflict instead of silently charging or overwriting.',
    evidence: 'Replay desk: K17 with ₹120 returned 409 IDEMPOTENCY_CONFLICT; captures unchanged.',
    remainingDoubt: 'Who should be told when a conflict happens?',
    codexId: 'same_name_same_charge'
  },
  m1_dupes_and_stale: {
    id: 'm1_dupes_and_stale',
    missionId: 'm1_chai_100',
    title: 'Knocks Twice, Knocks Late',
    claim: 'A duplicate webhook is applied once, and an old “pending” event never moves a CAPTURED order backwards.',
    evidence: 'Webhook lab: W1 DELIVERED then DEDUPLICATED; stale PENDING IGNORED_STALE; order stayed CAPTURED.',
    remainingDoubt: 'Would the same hold if the webhook arrived before the retry?',
    codexId: 'once_is_enough'
  },
  m1_no_fake_green: {
    id: 'm1_no_fake_green',
    missionId: 'm1_chai_100',
    title: 'Green Is a Claim',
    claim: 'Repainting the screen green without provider evidence fabricates payment truth, so the desk refuses to do it.',
    evidence: 'Replay desk: “paint it green” rejected; screens untouched.',
    remainingDoubt: 'What do we say if the processor cannot be reached at all?',
    codexId: 'ask_the_ledger'
  },
  m2_wan_down_lan_up: {
    id: 'm2_wan_down_lan_up',
    missionId: 'm2_frozen_gates',
    title: 'The Road Is Closed, the Room Is Fine',
    claim: 'The venue uplink (WAN) is down but the gate network (LAN) is up, so every scan waits 10 seconds for a cloud answer that cannot arrive.',
    evidence: 'Gate link check: wanUp false, lanUp true, cloud timeout 10 s, 120 queued and 30 arriving each minute.',
    remainingDoubt: 'Is the cloud itself unhealthy?',
    codexId: 'broken_road_then_math'
  },
  m2_cloud_healthy: {
    id: 'm2_cloud_healthy',
    missionId: 'm2_frozen_gates',
    title: 'The Cloud Is Fine',
    claim: 'The cloud service is healthy; the problem is the road to it.',
    evidence: 'Pontoon cellular terminal reaches the cloud instantly, independent of the venue uplink.',
    remainingDoubt: 'Can the gates verify tickets without the cloud at all?',
    codexId: 'broken_road_then_math'
  },
  m2_manifest_cached: {
    id: 'm2_manifest_cached',
    missionId: 'm2_frozen_gates',
    title: 'Tickets Can Be Checked Locally',
    claim: 'The signed manifest and cached verification keys let each scanner verify tickets with no cloud call.',
    evidence: 'Manifest signed 14 minutes ago, keys cached on every scanner, warm standby local store on the gate LAN.',
    remainingDoubt: 'Who stops a copied ticket from being used twice?',
    codexId: 'offline_by_design'
  },
  m2_replicas_dont_help: {
    id: 'm2_replicas_dont_help',
    missionId: 'm2_frozen_gates',
    title: 'More Replicas, Same Closed Road',
    claim: 'Adding cloud replicas cannot help while the WAN is down.',
    evidence: 'Replicas went from 2 to 4; the timeout stayed 10 s and the queue grew from 120 to 150.',
    remainingDoubt: 'What does waving everyone through cost?',
    codexId: 'broken_road_then_math'
  },
  m2_wave_duplicates: {
    id: 'm2_wave_duplicates',
    missionId: 'm2_frozen_gates',
    title: 'Waving Through Admits Copies',
    claim: 'Skipping validation empties the queue but admits copied ticket T-408 twice.',
    evidence: 'Replay of the wave-through: T-408 turned green at two scanners.',
    remainingDoubt: 'Can validation happen locally and still be exact?',
    codexId: 'one_door_one_check'
  },
  m2_atomic_local: {
    id: 'm2_atomic_local',
    missionId: 'm2_frozen_gates',
    title: 'The Store Decides, Atomically',
    claim: 'With an atomic local store (UNIQUE ticketId), simultaneous scans of T-408 admit once and reject the twin.',
    evidence: 'Concurrent scan lab: scanner A admitted, scanner B rejected (admitted 1, rejected 1).',
    remainingDoubt: 'What if a lane loses contact with the shared store?',
    codexId: 'one_door_one_check'
  },
  m2_isolated_exception: {
    id: 'm2_isolated_exception',
    missionId: 'm2_frozen_gates',
    title: 'A Cut-Off Lane Cannot Promise Uniqueness',
    claim: 'An isolated lane without pre-partitioned rights must hold ambiguous scans for a human exception, not silently claim global uniqueness.',
    evidence: 'Isolated lane scan of T-419: EXCEPTION_HELD, nothing admitted, steward queue entry created.',
    remainingDoubt: 'How many lanes do we need, and how long will it take?',
    codexId: 'one_door_one_check'
  },
  m2_lane_math: {
    id: 'm2_lane_math',
    missionId: 'm2_frozen_gates',
    title: 'Drain = Capacity − Arrivals',
    claim: 'Two lanes drain the queue at 10 per minute and clear 120 in 12 minutes; three lanes drain at 30 per minute and clear it in 4.',
    evidence: '2 × 20 = 40/min minus 30/min arrivals = 10/min net; 3 × 20 = 60/min minus 30/min = 30/min net.',
    remainingDoubt: 'What happens tomorrow, when there is no uplink at all?',
    codexId: 'broken_road_then_math'
  },
  m3_air_gap_hard: {
    id: 'm3_air_gap_hard',
    missionId: 'm3_offline_stage',
    title: 'The Cable Stays Unplugged',
    claim: 'Tomorrow the lake has no cloud, and in hard mode wishing the uplink back does not work.',
    evidence: 'Workbench: every attempt to plug in the WAN or phone home is refused; wanUp stays false.',
    remainingDoubt: 'What does the rig quietly reach for when it boots?',
    codexId: 'offline_by_design'
  },
  m3_boot_dns: {
    id: 'm3_boot_dns',
    missionId: 'm3_offline_stage',
    title: 'Names and Time Are Dependencies',
    claim: 'A cold boot with no cloud needs its own battery, local DNS and local time.',
    evidence: 'Boot trial: cloud DNS left 0 of 7 services running; battery-only left 3 of 7 with “not yet valid” certificates.',
    remainingDoubt: 'What if a tablet re-sends the same batch?',
    codexId: 'offline_by_design'
  },
  m3_import_dedupe: {
    id: 'm3_import_dedupe',
    missionId: 'm3_offline_stage',
    title: 'Receipts for Re-Sent Batches',
    claim: 'A durable outbox plus an importer that remembers (site, sequence, digest) applies a re-sent batch once.',
    evidence: 'Import trial: 3 entries sent twice; without receipts 6 were applied, with receipts 3.',
    remainingDoubt: 'What if the disk fills or the backup is stale?',
    codexId: 'offline_by_design'
  },
  m3_disk_budget: {
    id: 'm3_disk_budget',
    missionId: 'm3_offline_stage',
    title: 'Budget the Disk, Replay the Journal',
    claim: 'A disk budget plus a journal written after the last backup lets a restore replay and reconcile instead of losing events.',
    evidence: 'Restore trial: a stale backup lost 60 events and an unbounded log filled the disk mid-set; the journaled design lost 0.',
    remainingDoubt: 'How do we take money with no bank?',
    codexId: 'offline_by_design'
  },
  m3_money_boundary: {
    id: 'm3_money_boundary',
    missionId: 'm3_offline_stage',
    title: 'Never Fake a Settlement',
    claim: 'Offline sales are cash or capped prefunded credit; a till must never print “card approved” for money no bank confirmed.',
    evidence: 'Money trial: fake settlement claimed a bank result that never happened; the capped design bounded exposure.',
    remainingDoubt: 'Who is allowed backstage when nothing can be looked up?',
    codexId: 'offline_by_design'
  },
  m3_local_identity: {
    id: 'm3_local_identity',
    missionId: 'm3_offline_stage',
    title: 'Trust Roots on the Bench',
    claim: 'Badges and tickets verify against local trust roots, and a signed revocation list travels with the bundle.',
    evidence: 'Identity trial: cloud login locked staff out; a shared password worked but nobody could be revoked.',
    remainingDoubt: 'What if a machine dies and has to be rebuilt?',
    codexId: 'offline_by_design'
  },
  m3_signed_bundles: {
    id: 'm3_signed_bundles',
    missionId: 'm3_offline_stage',
    title: 'Rebuild From the Packing Table',
    claim: 'Preloaded signed bundles let a dead machine be rebuilt and verified with no registry.',
    evidence: 'Rebuild trial: pulling images on boot failed; preloaded signed bundles rebuilt in 18 minutes.',
    remainingDoubt: 'Does the whole rig survive all six trials together?',
    codexId: 'offline_by_design'
  }
};

const ASK_ANYTHING = {
  leela: 'Ask me what any word means. I would rather explain it twice than watch you nod once.',
  kabir: 'Any word, any time. I will explain it as many times as it takes, and I will never make you feel slow for asking.',
  ira: 'If a term sounds like jargon, stop me. Good finance people explain things; bad ones hide behind them.',
  dev: 'Ask what anything means. Over the radio I have to explain things in ten words anyway, so I have practice.',
  mira: 'Ask me anything, and I will ask you things back. Questions are how a band finds the key.',
  maya_ridge: 'Ask me what any acronym stands for. Everybody starts out not knowing, and I wrote the cheat sheet.'
};

export const CAST = [
  {
    id: 'leela',
    name: 'Leela',
    role: 'Chai & Bazaar Vendor',
    badge: 'CHAI',
    zoneId: 'bazaar',
    position: { x: -4.8, z: 6.2 },
    facingYaw: 0.6,
    accentColor: '#fbbf24',
    outfitColor: '#e07a2f',
    hairColor: '#120d0b',
    skinTone: '#8d5524',
    appearance: {
      presentation: 'woman',
      heritage: 'Indian',
      skinTone: '#8d5524',
      hairColor: '#120d0b',
      hairStyle: 'black braid over one shoulder',
      outfit: { description: 'saffron and terracotta kurta with a teal shawl', primaryColor: '#e07a2f', secondaryColor: '#0f766e' },
      accessories: ['brass chai kettle', 'glass bangles'],
      prop: 'chai_kettle',
      heightM: 1.6,
      build: 'sturdy'
    },
    greeting: 'Welcome to the lane! Chai is hot, kokum is cold, and the till is having a small existential moment. Cash, cards, and complicated feelings accepted.',
    askAnything: ASK_ANYTHING.leela,
    specialtySummary: 'Runs the chai & kokum stall. Knows what the customer sees, what the till says, and how an honest sentence sounds at the counter.',
    blindSpotHint: 'Leela can read both screens but cannot see the processor, so she cannot tell whether money actually moved.',
    topics: [
      {
        id: 'whats_on_the_screens',
        label: 'What are the screens saying about the ₹100 order?',
        response: 'The phone says Pending. The till says Awaiting confirmation. Between them they have said “maybe” for a whole minute, which is a long time to hold two hot glasses and a smile.',
        unlocksNotebookId: 'm1_pending_screens'
      },
      {
        id: 'cash_instead',
        label: 'Could you just take cash and move on?',
        response: 'I could. But if the card did go through, I have then taken ₹100 twice from someone who only meant to pay once. I would rather know what happened than guess in my own favour.'
      },
      {
        id: 'what_to_tell_customers',
        label: 'What do you tell a customer while this is stuck?',
        requiresNotebookId: 'm1_processor_has_c9',
        response: '“Your payment went through; our screen just has not heard yet” is a sentence I can say with a straight face. “Please try again” is not, because that is how a regular becomes an ex-regular.'
      },
      {
        id: 'when_the_phone_stays_silent',
        label: 'What if the processor stayed silent for good?',
        requiresNotebookId: 'm1_reply_lost',
        response: 'Then I would say “I do not know yet, and here is exactly when I will”, and write the time on the cup. An honest maybe with a deadline beats a confident wrong answer.'
      }
    ],
    evidenceReactions: {
      m1_scan_again_double: { response: 'Two hundred rupees for two chai is a fine day. Two hundred for one chai is how a stall loses a regular.' },
      m1_same_key_converges: { response: 'That is the first time today both screens have agreed with each other. I may cry into the kokum.' }
    }
  },
  {
    id: 'kabir',
    name: 'Kabir',
    role: 'Best Friend & SRE Radio Companion',
    badge: 'RADIO',
    zoneId: 'bazaar',
    position: { x: 4.2, z: 9.2 },
    facingYaw: -2.4,
    accentColor: '#34d399',
    outfitColor: '#556b2f',
    hairColor: '#1f1713',
    skinTone: '#a56942',
    appearance: {
      presentation: 'man',
      heritage: 'Indian',
      skinTone: '#a56942',
      hairColor: '#1f1713',
      hairStyle: 'short wavy dark hair',
      outfit: { description: 'olive utility jacket over a light tee', primaryColor: '#556b2f', secondaryColor: '#e5e7eb' },
      accessories: ['handheld radio', 'canvas tool pouch'],
      prop: 'radio',
      heightM: 1.76,
      build: 'lanky'
    },
    greeting: 'Kabir. I keep the radio alive and Mira’s soundcheck honest. Bro, just scan again, honestly, it usually works out. Then again I have been wrong about it before.',
    askAnything: ASK_ANYTHING.kabir,
    specialtySummary: 'Your best friend and the site’s SRE on the radio. Knows retries and keys in general, and brings the confident opinions.',
    blindSpotHint: 'Kabir assumes that trying the same action again is harmless. He has not checked what this till does with a second scan.',
    topics: [
      {
        id: 'why_scan_again',
        label: 'Why do you say “just scan again”?',
        response: 'Because on most apps the worst case is a polite “already paid”. That is how it felt on the apps I use, so I assumed it here. I have not actually checked what this till does with a second scan.'
      },
      {
        id: 'replay_desk_tip',
        label: 'How do we test that without hurting anyone?',
        response: 'Replay desk, Control Tent. Save a checkpoint first, like saving a game before the boss. Then you can try my terrible idea and rewind if it goes sideways.'
      },
      {
        id: 'the_key_idea',
        label: 'What is a key, in this retry story?',
        requiresNotebookId: 'm1_scan_again_double',
        response: 'Right, so a key is the name of the purchase, not of the attempt. Same name, same purchase: the processor looks up its earlier answer and returns that. A new name is a new purchase, and I walked us into it. I owe you a chai.',
        unlocksCodexId: 'same_name_same_charge'
      },
      {
        id: 'webhooks_are_news',
        label: 'What is a webhook, really?',
        requiresNotebookId: 'm1_same_key_converges',
        response: 'It is the processor knocking on our door to say what happened. Doors get knocked twice, and old knocks sometimes arrive late. So we remember which knocks we answered, and a late “pending” knock never undoes a “paid”.',
        unlocksCodexId: 'once_is_enough'
      }
    ],
    evidenceReactions: {
      m1_processor_has_c9: { response: 'Wait, it already charged? And I told you to scan again. Okay, that is two chai I owe you now.' },
      m1_rewind_restores: { response: 'Rewind is my favourite button in the building. Better than the one that dispenses chai, and I take chai seriously.' }
    }
  },
  {
    id: 'ira',
    name: 'Ira',
    role: 'Finance & Reconciliation Lead',
    badge: 'LEDGER',
    zoneId: 'pontoon',
    position: { x: -18.5, z: -7.0 },
    facingYaw: 0.8,
    accentColor: '#38bdf8',
    outfitColor: '#64748b',
    hairColor: '#6b3f2a',
    skinTone: '#eac0a4',
    appearance: {
      presentation: 'woman',
      heritage: 'European',
      skinTone: '#eac0a4',
      hairColor: '#6b3f2a',
      hairStyle: 'chestnut hair at shoulder length',
      outfit: { description: 'slate linen blazer over a white shirt', primaryColor: '#64748b', secondaryColor: '#f8fafc' },
      accessories: ['cellular terminal', 'tortoiseshell glasses'],
      prop: 'ledger_terminal',
      heightM: 1.7,
      build: 'average'
    },
    greeting: 'Ira, finance, pontoon. I reconcile receipts over a lake, which is as peaceful as accounting gets. My terminal has its own cellular line, so it sees the world independently of the venue.',
    askAnything: ASK_ANYTHING.ira,
    specialtySummary: 'Owns the processor ledger and reconciliation. Sees what the money did, not what the screens believe.',
    blindSpotHint: 'Ira sees captures and settlements but not the till or the scanners, so she cannot tell you what customers were shown.',
    topics: [
      {
        id: 'ledger_vs_phone',
        label: 'Why trust the ledger over the phone?',
        response: 'The phone knows what it was told. The ledger knows what happened. When they disagree, the ledger wins, and the job is to make the phone agree. Never the reverse.'
      },
      {
        id: 'refund_is_not_undo',
        label: 'If a second charge happens, can we just refund it?',
        requiresNotebookId: 'm1_scan_again_double',
        response: 'A refund is a second movement of money with its own delay and its own paperwork. It is not an undo button. That is why we prefer never creating the duplicate to cleaning it up afterwards.'
      },
      {
        id: 'reconcile_ritual',
        label: 'What does reconciling actually involve?',
        requiresNotebookId: 'm1_processor_has_c9',
        response: 'You ask the source of truth what is real, by key, and you make everything else match it. No new charge, no guessing. It is quiet, boring and beautiful.',
        unlocksCodexId: 'ask_the_ledger'
      },
      {
        id: 'cellular_check',
        label: 'Can your terminal check the cloud from here?',
        requiresNotebookId: 'm2_wan_down_lan_up',
        response: 'It rides cellular, so it reaches the cloud without the venue uplink. It answers instantly: the cloud is healthy. I did try turning it off and on out of habit, if that helps your confidence in me.',
        unlocksNotebookId: 'm2_cloud_healthy'
      }
    ],
    evidenceReactions: {
      m1_conflict_409: { response: 'A 409 is the processor saying “that is not the purchase I know under that name”. It is protecting the customer, and me.' },
      m1_no_fake_green: { response: 'Painting it green is how accountants acquire hobbies like “forensics”. I would rather read the ledger.' }
    }
  },
  {
    id: 'dev',
    name: 'Dev',
    role: 'North Gate Lead',
    badge: 'GATES',
    zoneId: 'north_gate',
    position: { x: 18.2, z: -6.5 },
    facingYaw: -0.8,
    accentColor: '#fb7185',
    outfitColor: '#374151',
    hairColor: '#0b0b0e',
    skinTone: '#dfb48c',
    appearance: {
      presentation: 'man',
      heritage: 'East Asian',
      skinTone: '#dfb48c',
      hairColor: '#0b0b0e',
      hairStyle: 'sleek black swept-back hair',
      outfit: { description: 'charcoal bomber jacket with a festival lanyard', primaryColor: '#374151', secondaryColor: '#f43f5e' },
      accessories: ['festival lanyard', 'headset'],
      prop: 'lanyard_clipboard',
      heightM: 1.74,
      build: 'athletic'
    },
    greeting: 'Dev, North Gate. Four lanes, one ridge uplink, and 120 people who have been told “verifying…” for ten minutes. The encore waits for no queue.',
    askAnything: ASK_ANYTHING.dev,
    specialtySummary: 'Runs the admission lanes. Knows throughput, queues and what a frozen scanner feels like from the rope.',
    blindSpotHint: 'Dev knows the scanners hang but not why, and the headset is making “just wave them through” sound reasonable.',
    topics: [
      {
        id: 'whats_frozen',
        label: 'What exactly is frozen?',
        response: 'Every scan waits ten seconds for the cloud and then gives up. Nobody gets in. Thirty more people arrive every minute, and the rope is not made of rubber.',
        unlocksNotebookId: 'm2_wan_down_lan_up'
      },
      {
        id: 'just_wave_them_in',
        label: 'Can we just wave everyone through?',
        response: 'I am one nod away from doing exactly that, so please talk me out of it or sign off. Fast is great. Fast and wrong is a different headline.'
      },
      {
        id: 'copied_tickets',
        label: 'Do copied tickets really happen?',
        requiresNotebookId: 'm2_wave_duplicates',
        response: 'Screenshots of a QR code are free, and T-408 showed up in two photos from two phones. If both scanners say yes, one of those people is not who we think.'
      },
      {
        id: 'exception_desk',
        label: 'What if a lane loses contact with the others?',
        requiresNotebookId: 'm2_atomic_local',
        response: 'Then it cannot know what the other lanes did, so it must not guess. It holds the person and sends them to the exception desk, where a human checks. It feels slower and it is much safer.',
        unlocksNotebookId: 'm2_isolated_exception'
      },
      {
        id: 'lane_arithmetic',
        label: 'How many lanes do we need?',
        requiresNotebookId: 'm2_isolated_exception',
        response: 'Each lane clears twenty people a minute and thirty arrive every minute. You do the subtraction; I just hold the rope.',
        unlocksCodexId: 'broken_road_then_math'
      }
    ],
    evidenceReactions: {
      m2_cloud_healthy: { response: 'So the cloud is fine and we are locked out of the house. Cheerful news with a terrible vibe.' },
      m2_lane_math: { response: 'Four minutes instead of twelve for one more lane. I know a steward who owes me a samosa. Opening lane three.' }
    }
  },
  {
    id: 'mira',
    name: 'Mira',
    role: 'Lead Guitarist',
    badge: 'STAGE',
    zoneId: 'control_tent',
    position: { x: -6.2, z: -20.5 },
    facingYaw: 0.9,
    accentColor: '#a78bfa',
    outfitColor: '#3730a3',
    hairColor: '#1a1216',
    skinTone: '#9c6238',
    appearance: {
      presentation: 'woman',
      heritage: 'Indian',
      skinTone: '#9c6238',
      hairColor: '#1a1216',
      hairStyle: 'long dark wavy hair',
      outfit: { description: 'indigo denim jacket over a black tee', primaryColor: '#3730a3', secondaryColor: '#111827' },
      accessories: ['guitar strap', 'silver rings'],
      prop: 'guitar',
      heightM: 1.65,
      build: 'slim'
    },
    greeting: 'I am Mira. I play the guitar, and I am the reason four engineers are standing in a field at dusk. First set is for you. Second set depends on your uptime.',
    askAnything: ASK_ANYTHING.mira,
    specialtySummary: 'The headliner. Cares about what the audience feels, which means she is the stakeholder who needs honest answers more than clever ones.',
    blindSpotHint: 'Mira does not know the machinery, but she knows exactly what the show cannot survive.',
    topics: [
      {
        id: 'what_the_stage_needs',
        label: 'What does the stage actually need to run?',
        response: 'Backing tracks, lighting cues, a merch till and a wristband gate. If any of them waits on “the cloud”, the song waits too, and the song is not good at waiting.'
      },
      {
        id: 'four_note_phrase',
        label: 'What was that four-note phrase on the radio?',
        response: 'Four notes, a bend on the third. I wrote it in a car park and it does not have a name yet. If you hear it again, it means the second set is going well.'
      },
      {
        id: 'tomorrow_no_cloud',
        label: 'What is different about tomorrow?',
        requiresNotebookId: 'm2_lane_math',
        response: 'Tomorrow there is no uplink at all. The lake has opinions. Can my stage run a whole day without asking a server farm for permission? Maya has a workbench for exactly that.'
      },
      {
        id: 'honest_not_perfect',
        label: 'How perfect does it have to be?',
        requiresNotebookId: 'm3_air_gap_hard',
        response: 'Not perfect. Honest. If the till cannot take cards, say “cash only”. Do not print a receipt for money that does not exist. I can play through almost anything except a lie.'
      }
    ],
    evidenceReactions: {
      m1_same_key_converges: { response: 'I heard a ding from the bazaar. Is that the sound of a system agreeing with itself?' },
      m3_money_boundary: { response: '“Cash or capped credit.” A sentence a guitarist can understand and a sentence an accountant can defend.' }
    }
  },
  {
    id: 'maya_ridge',
    name: 'Maya',
    role: 'Network & Field Ops Engineer',
    badge: 'FIELD OPS',
    zoneId: 'control_tent',
    position: { x: 5.5, z: -20.5 },
    facingYaw: -0.9,
    accentColor: '#2dd4bf',
    outfitColor: '#0d9488',
    hairColor: '#14100e',
    skinTone: '#5c3824',
    appearance: {
      presentation: 'woman',
      heritage: 'Black American',
      skinTone: '#5c3824',
      hairColor: '#14100e',
      hairStyle: 'natural curls pinned in a bun',
      outfit: { description: 'teal rain shell over a grey base layer', primaryColor: '#0d9488', secondaryColor: '#475569' },
      accessories: ['field tablet', 'headlamp'],
      prop: 'field_tablet',
      heightM: 1.68,
      build: 'strong'
    },
    greeting: 'Maya, field ops. I carry a tablet, a rain shell and strong opinions about clocks. Ask me what any acronym means. NTP is just “who has the time”, and I am weirdly proud of that.',
    askAnything: ASK_ANYTHING.maya_ridge,
    specialtySummary: 'Keeps the venue network and the air-gap workbench. Thinks in names, time, trust and disk space.',
    blindSpotHint: 'Maya assumes everything on her bench is truly offline-ready, and does not know what the till or gates will do with it.',
    topics: [
      {
        id: 'three_ways_to_fail',
        label: 'How do offline rigs usually fail?',
        response: 'Three ways. They cannot find things, because names are gone. They cannot trust things, because time and keys are gone. Or they cannot remember things, because the disk is full. Ask me about any of the three.'
      },
      {
        id: 'dns_and_time',
        label: 'Why do names and time matter at boot?',
        requiresNotebookId: 'm3_air_gap_hard',
        response: 'DNS is the phone book; NTP is the wall clock. Both usually live in the cloud. Put a copy on the bench, or your services wake up in 1970 with no idea who anybody is.',
        unlocksNotebookId: 'm3_boot_dns'
      },
      {
        id: 'journals_and_receipts',
        label: 'What happens when a tablet re-sends a batch?',
        requiresNotebookId: 'm3_boot_dns',
        response: 'The importer needs a receipt book: site, sequence, a fingerprint. Seen it before? Skip it. Without that, every cable swap quietly doubles your sales.'
      },
      {
        id: 'bundles_not_downloads',
        label: 'Why signed bundles instead of downloads?',
        requiresNotebookId: 'm3_import_dedupe',
        response: 'A signed bundle says who built it and that nobody changed it, and it is on the packing table before you need it. A download on someone’s laptop says nothing and does not exist when you need it.',
        unlocksCodexId: 'offline_by_design'
      }
    ],
    evidenceReactions: {
      m3_disk_budget: { response: 'A disk budget is just deciding how many pages are in the notebook. Nobody likes the last page, but it is better to know where it is.' },
      m2_manifest_cached: { response: 'Cached keys and a signed manifest. That is the offline-first dream, and it was sitting there all along.' }
    }
  }
];

export const SPECIALISTS = CAST;

export const STATIONS = [
  {
    id: 'chai_stall',
    name: 'Leela’s Chai & Kokum Stall',
    kind: 'checkout_terminal',
    zoneId: 'bazaar',
    position: { x: -2.0, z: 5.0 },
    markerColor: '#fbbf24',
    promptLabel: 'Check the ₹100 checkout',
    summary: 'Order O17: ₹100 of chai. A phone screen, a till screen, and a hand-painted sign: “Cash, cards, and complicated feelings accepted.”',
    telemetryLines: [
      'order O17 ........ ₹100.00 INR',
      'phone ............ Pending',
      'till ............. Awaiting confirmation',
      'processor ........ HIDDEN until investigated'
    ],
    inspectActions: [
      {
        id: 'read_phone_and_till',
        label: 'Read the phone and the till',
        missionId: 'm1_chai_100',
        simCommands: [{ method: 'investigate', args: ['screens'] }],
        unlocksNotebookId: 'm1_pending_screens',
        resultTitle: 'Two Screens, One Shrug',
        resultBody: 'The phone says Pending and the till says Awaiting confirmation. Neither can tell you whether the money moved; they are waiting for an answer that has not arrived.'
      }
    ]
  },
  {
    id: 'replay_desk',
    name: 'Control Tent Journal & Replay Desk',
    kind: 'replay_console',
    zoneId: 'control_tent',
    position: { x: -2.8, z: -23.5 },
    markerColor: '#a78bfa',
    promptLabel: 'Open the replay desk',
    summary: 'Request A1 / K17 journal, safe retry and rewind experiments, and a webhook replay lab.',
    telemetryLines: [
      'request A1 ....... key K17, ₹100, reply LOST at tick 3',
      'checkpoints ...... save one before any experiment',
      'webhook W1 ....... due tick 15, duplicate W1 due tick 21'
    ],
    inspectActions: [
      {
        id: 'read_request_journal',
        label: 'Read the request journal',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_pending_screens',
        simCommands: [{ method: 'investigate', args: ['journal'] }],
        unlocksNotebookId: 'm1_reply_lost',
        resultTitle: 'A1 Went Out; Nothing Came Back',
        resultBody: 'The phone sent A1 with key K17 for ₹100 at tick 3. The reply was lost, and a lost reply is not the same thing as a refusal.',
        codeSnippet: 'A1  PURCHASE_REQUEST  O17  key=K17  amount=10000  reply=LOST'
      },
      {
        id: 'save_checkpoint',
        label: 'Save a checkpoint',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_processor_has_c9',
        simCommands: [{ method: 'saveCheckpoint', args: ['before_retry'] }],
        resultTitle: 'Checkpoint Saved',
        resultBody: 'Everything after this point can be rewound, like saving a game before the boss.'
      },
      {
        id: 'try_scan_again',
        label: 'Try Kabir’s “scan again” (new key)',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_processor_has_c9',
        simCommands: [{ method: 'retryPurchase', args: [{ mode: 'new_key' }] }],
        unlocksNotebookId: 'm1_scan_again_double',
        resultTitle: '₹200 for a ₹100 Order',
        resultBody: 'The new key K17_NEW_2 created a second capture, C10. The screen turned green and the customer was charged twice. This is why the desk keeps a rewind button.'
      },
      {
        id: 'rewind_the_experiment',
        label: 'Rewind to the checkpoint',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_scan_again_double',
        simCommands: [{ method: 'rewind', args: ['before_retry'] }],
        unlocksNotebookId: 'm1_rewind_restores',
        resultTitle: 'Timeline Restored',
        resultBody: 'One capture again, the clock back where you saved it, and C10 listed as evidence from a discarded timeline.'
      },
      {
        id: 'try_changed_amount',
        label: 'Retry K17 with a changed amount',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_rewind_restores',
        simCommands: [{ method: 'retryPurchase', args: [{ mode: 'same_key', amountPaise: 12000 }] }],
        unlocksNotebookId: 'm1_conflict_409',
        resultTitle: '409: That Is Not the Purchase I Know',
        resultBody: 'K17 is bound to ₹100. Asking for ₹120 under the same key is refused rather than silently charged or overwritten.'
      },
      {
        id: 'retry_same_key',
        label: 'Retry with the same key K17',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_rewind_restores',
        simCommands: [{ method: 'retryPurchase', args: [{ mode: 'same_key' }] }],
        unlocksNotebookId: 'm1_same_key_converges',
        unlocksCodexId: 'same_name_same_charge',
        resultTitle: 'Same Key, Same Answer',
        resultBody: 'The processor recognised K17 and returned C9. Phone and till both say Paid (C9), and there is still exactly one capture.'
      },
      {
        id: 'replay_webhooks',
        label: 'Replay W1 twice, then an old Pending',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_same_key_converges',
        simCommands: [
          { method: 'deliverWebhook', args: [{ eventId: 'W1' }] },
          { method: 'deliverWebhook', args: [{ eventId: 'W1' }] },
          { method: 'deliverWebhook', args: [{ stalePending: true }] }
        ],
        unlocksNotebookId: 'm1_dupes_and_stale',
        unlocksCodexId: 'once_is_enough',
        resultTitle: 'Knocks Twice, Knocks Late',
        resultBody: 'The first W1 is applied, the second is recognised as a duplicate, and the stale Pending is ignored because a paid order never moves backwards.'
      },
      {
        id: 'try_painting_green',
        label: 'Try repainting the screen green',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_same_key_converges',
        simCommands: [{ method: 'paintScreenGreenOnly', args: [] }],
        unlocksNotebookId: 'm1_no_fake_green',
        resultTitle: 'Refused',
        resultBody: 'Repainting UI green without provider evidence fabricates payment truth, so the desk will not do it.'
      }
    ]
  },
  {
    id: 'pontoon_ledger',
    name: 'Ira’s Pontoon Ledger & Cellular Terminal',
    kind: 'ledger_terminal',
    zoneId: 'pontoon',
    position: { x: -22.2, z: -9.8 },
    markerColor: '#38bdf8',
    promptLabel: 'Read the processor receipts',
    summary: 'Processor receipt C9, plus an independent cellular check of the cloud’s health.',
    telemetryLines: [
      'capture C9 ........ O17, ₹100, key K17, tick 3',
      'terminal link ..... cellular (independent of the venue uplink)'
    ],
    inspectActions: [
      {
        id: 'read_processor_receipt',
        label: 'Look up key K17 at the processor',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_reply_lost',
        simCommands: [{ method: 'investigate', args: ['processor'] }],
        unlocksNotebookId: 'm1_processor_has_c9',
        unlocksCodexId: 'ask_the_ledger',
        resultTitle: 'The Processor Already Has C9',
        resultBody: 'Capture C9, ₹100, key K17, recorded at tick 3. The money moved; only the news got lost.',
        codeSnippet: 'C9  O17  key=K17  amount=10000 INR  tick=3'
      },
      {
        id: 'cellular_cloud_check',
        label: 'Check the cloud over cellular',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_wan_down_lan_up',
        simCommands: [{ method: 'investigate', args: ['cloud_health'] }],
        unlocksNotebookId: 'm2_cloud_healthy',
        resultTitle: 'The Cloud Is Fine',
        resultBody: 'Over cellular, the cloud answers instantly. The service is healthy; the venue’s road to it is the thing that is closed.'
      }
    ]
  },
  {
    id: 'gate_scanners',
    name: 'North Gate Scanner Lanes & Ridge Relay',
    kind: 'scanner_lanes',
    zoneId: 'north_gate',
    position: { x: 22.0, z: -10.0 },
    markerColor: '#fb7185',
    promptLabel: 'Inspect the scanner lanes',
    summary: 'WAN down, LAN up. Concurrent ticket race lab and lane capacity calculator.',
    telemetryLines: [
      'queue ............ 120 waiting, 30 arriving per minute',
      'wan .............. DOWN   lan ............ UP',
      'cloud timeout .... 10 s',
      'lane capacity .... 20 per lane per minute (4 lanes available)'
    ],
    inspectActions: [
      {
        id: 'read_gate_link',
        label: 'Check the gate link',
        missionId: 'm2_frozen_gates',
        simCommands: [{ method: 'investigate', args: ['network'] }],
        unlocksNotebookId: 'm2_wan_down_lan_up',
        resultTitle: 'The Road Is Closed, the Room Is Fine',
        resultBody: 'The uplink is down but the gate network is up. Every scan waits ten seconds for a cloud answer that cannot arrive.'
      },
      {
        id: 'read_signed_manifest',
        label: 'Read the signed manifest and key cache',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_cloud_healthy',
        simCommands: [{ method: 'investigate', args: ['manifest'] }, { method: 'investigate', args: ['standby_store'] }],
        unlocksNotebookId: 'm2_manifest_cached',
        resultTitle: 'Tickets Can Be Checked Locally',
        resultBody: 'The manifest is 14 minutes old, the verification keys are cached on every scanner, and a warm standby store is on the gate LAN.'
      },
      {
        id: 'save_gate_checkpoint',
        label: 'Save a checkpoint before live tests',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_cloud_healthy',
        simCommands: [{ method: 'saveCheckpoint', args: ['before_live_tests'] }],
        resultTitle: 'Checkpoint Saved',
        resultBody: 'The gate replay can be rewound, so bad ideas can be tested without opening the real gate.'
      },
      {
        id: 'add_cloud_replicas',
        label: 'Add more cloud replicas',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_cloud_healthy',
        simCommands: [{ method: 'tryAction', args: ['add_cloud_replicas'] }],
        unlocksNotebookId: 'm2_replicas_dont_help',
        unlocksCodexId: 'broken_road_then_math',
        resultTitle: 'More Replicas, Same Closed Road',
        resultBody: 'The timeout is still ten seconds, the WAN is still down, and the queue grew from 120 to 150 while you tried.'
      },
      {
        id: 'wave_everyone_through',
        label: 'Wave everyone through',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_replicas_dont_help',
        simCommands: [{ method: 'tryAction', args: ['wave_everyone_through'] }],
        unlocksNotebookId: 'm2_wave_duplicates',
        resultTitle: 'The Copy Walks In Twice',
        resultBody: 'The queue empties, but copied ticket T-408 turns green at two scanners. Nobody actually checked the tickets.'
      },
      {
        id: 'race_without_lock',
        label: 'Race two scanners without an atomic store',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_wave_duplicates',
        simCommands: [{ method: 'simulateConcurrentScan', args: ['T-401', { useAtomicLocalStore: false }] }],
        resultTitle: 'Check, Then Write, Then Oops',
        resultBody: 'Both scanners read “unused” before either wrote, so both admitted the ticket.'
      },
      {
        id: 'rewind_gate_tests',
        label: 'Rewind the gate tests',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_wave_duplicates',
        simCommands: [{ method: 'rewind', args: ['before_live_tests'] }],
        resultTitle: 'Clean Gate Again',
        resultBody: 'The queue and the redemption table are back to how they were at the checkpoint.'
      },
      {
        id: 'race_with_atomic_store',
        label: 'Race two scanners with an atomic local store',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_wave_duplicates',
        simCommands: [{ method: 'simulateConcurrentScan', args: ['T-408', { useAtomicLocalStore: true }] }],
        unlocksNotebookId: 'm2_atomic_local',
        unlocksCodexId: 'one_door_one_check',
        resultTitle: 'The Store Decides',
        resultBody: 'Scanner A admits T-408. Scanner B hits UNIQUE(ticketId) and is rejected.'
      },
      {
        id: 'race_isolated_lane',
        label: 'Scan on a lane cut off from the store',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_atomic_local',
        simCommands: [{ method: 'simulateConcurrentScan', args: ['T-419', { isolatedLane: true, useAtomicLocalStore: true }] }],
        unlocksNotebookId: 'm2_isolated_exception',
        resultTitle: 'Held for a Human',
        resultBody: 'The isolated lane cannot know whether T-419 was used elsewhere, so it holds the scan for the exception desk instead of promising uniqueness.'
      },
      {
        id: 'configure_two_lanes',
        label: 'Open two lanes on the manifest policy',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_isolated_exception',
        simCommands: [{
          method: 'configureGatePolicy',
          args: [{ cutoffPolicy: 'manifest_plus_exception_queue', useAtomicLocalStore: true, activeLanes: 2, clearingEstimateMinutes: 12 }]
        }],
        unlocksNotebookId: 'm2_lane_math',
        resultTitle: 'Drain = Capacity − Arrivals',
        resultBody: 'Two lanes give 40 per minute against 30 arriving: 10 per minute net, so 120 people clear in 12 minutes. Three lanes would take 4.'
      },
      {
        id: 'drain_the_queue',
        label: 'Run the gate for twelve minutes',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_lane_math',
        simCommands: [{ method: 'wait', args: [{ minutes: 12 }] }],
        resultTitle: 'Queue Cleared',
        resultBody: 'Everyone was checked locally against the signed manifest. Music never stopped.'
      }
    ]
  },
  {
    id: 'packing_table',
    name: 'Air-Gap Stage Workbench & Packing Table',
    kind: 'workbench',
    zoneId: 'control_tent',
    position: { x: 3.8, z: -23.5 },
    markerColor: '#2dd4bf',
    promptLabel: 'Open the air-gap workbench',
    summary: 'Tomorrow’s stage has no cloud. Lay out the packing-table architecture and run three seeded offline fault trials plus three design-boundary checks.',
    telemetryLines: [
      'uplink ........... PHYSICALLY UNPLUGGED (hard mode)',
      'seeded faults .... boot without DNS, duplicate batch import, stale backup / full disk',
      'design checks .... money boundary, offline identity, offline rebuild'
    ],
    inspectActions: [
      {
        id: 'try_plug_in_wan',
        label: 'Try plugging the uplink back in',
        missionId: 'm3_offline_stage',
        simCommands: [{ method: 'tryAction', args: ['plug_in_wan'] }],
        unlocksNotebookId: 'm3_air_gap_hard',
        resultTitle: 'The Cable Stays Unplugged',
        resultBody: 'Hard mode: tomorrow there is no cloud, and wishing for one is not a plan.'
      },
      {
        id: 'lay_out_cloud_habit_stage',
        label: 'Lay out the stage the way cloud habits would',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_air_gap_hard',
        simCommands: [{
          method: 'configureArchitecture',
          args: [{
            powerAndDns: 'cloud_dns_only',
            offlineRegistry: 'pull_images_on_boot',
            localAuth: 'cloud_oidc_login',
            durableStore: 'in_memory_queue',
            opsAndBackup: 'nightly_cloud_backup',
            moneyBoundary: 'fake_card_settlement'
          }]
        }],
        resultTitle: 'A Familiar Design',
        resultBody: 'Every choice here is something that quietly reaches for the cloud. Run the trials to see which ones break.'
      },
      {
        id: 'trial_boot_without_dns',
        label: 'Trial: cold boot with no DNS or time',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_air_gap_hard',
        simCommands: [{ method: 'runFaultTrial', args: ['boot_without_dns'] }],
        unlocksNotebookId: 'm3_boot_dns',
        resultTitle: 'Names and Time Are Dependencies',
        resultBody: 'With cloud DNS no service finds its peers; with a battery only, certificates look not yet valid. Bring a local resolver and a local time source.'
      },
      {
        id: 'trial_duplicate_batch_import',
        label: 'Trial: the same batch arrives twice',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_boot_dns',
        simCommands: [{ method: 'runFaultTrial', args: ['duplicate_batch_import'] }],
        unlocksNotebookId: 'm3_import_dedupe',
        resultTitle: 'Receipts for Re-Sent Batches',
        resultBody: 'Three entries sent twice were applied six times. A durable outbox with an importer that remembers (site, sequence, digest) applies them three.'
      },
      {
        id: 'trial_stale_backup_or_full_disk',
        label: 'Trial: stale backup or full disk',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_import_dedupe',
        simCommands: [{ method: 'runFaultTrial', args: ['stale_backup_or_full_disk'] }],
        unlocksNotebookId: 'm3_disk_budget',
        resultTitle: 'Budget the Disk, Replay the Journal',
        resultBody: 'A stale restore lost 60 events. Budget the disk and replay the journal written after the last backup, then reconcile.'
      },
      {
        id: 'trial_offline_money_boundary',
        label: 'Trial: taking money with no bank',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_disk_budget',
        simCommands: [{ method: 'runFaultTrial', args: ['offline_money_boundary'] }],
        unlocksNotebookId: 'm3_money_boundary',
        resultTitle: 'Never Fake a Settlement',
        resultBody: 'Offline you can take cash or capped prefunded credit. A till that prints “card approved” with no bank behind it is lying.'
      },
      {
        id: 'trial_offline_identity',
        label: 'Trial: who is allowed backstage?',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_money_boundary',
        simCommands: [{ method: 'runFaultTrial', args: ['offline_identity'] }],
        unlocksNotebookId: 'm3_local_identity',
        resultTitle: 'Trust Roots on the Bench',
        resultBody: 'Verify badges against local trust roots and carry a signed revocation list with the bundle.'
      },
      {
        id: 'trial_offline_rebuild',
        label: 'Trial: rebuild a dead machine',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_local_identity',
        simCommands: [{ method: 'runFaultTrial', args: ['offline_rebuild'] }],
        unlocksNotebookId: 'm3_signed_bundles',
        resultTitle: 'Rebuild From the Packing Table',
        resultBody: 'Pulling images on boot cannot work without an uplink. Preloaded signed bundles rebuild a machine from the table.'
      },
      {
        id: 'final_rehearsal',
        label: 'Final rehearsal with the offline stage design',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_signed_bundles',
        simCommands: [
          {
            method: 'configureArchitecture',
            args: [{
              powerAndDns: 'ups_local_dns_ntp',
              offlineRegistry: 'preloaded_signed_bundles',
              localAuth: 'local_trust_roots_revocation',
              durableStore: 'durable_outbox_idempotent_import',
              opsAndBackup: 'disk_budget_journal_reconcile',
              moneyBoundary: 'cash_or_bounded_prefunded_credit'
            }]
          },
          { method: 'runAllTrials', args: [] }
        ],
        resultTitle: 'The Stage Runs Without a Cloud',
        resultBody: 'All six trials pass with the uplink unplugged. Tomorrow’s stage depends on the lake, the battery and the bench.'
      }
    ]
  }
];

export const CUTSCENES = {
  opening_drive: {
    id: 'opening_drive',
    title: 'The Drive In',
    trigger: { type: 'new_game' },
    skippable: true,
    beats: [
      {
        id: 'rain_stops',
        time: '00:00',
        location: 'Inside a borrowed hatchback on the lake road',
        lines: [
          { speaker: 'narrator', text: 'The rain stops all at once, the way it does here. Wipers squeak across dry glass. The borrowed hatchback smells of wet banyan leaves and someone else’s cardamom.' },
          { speaker: 'narrator', text: 'The radio crackles, and then a guitar leaks through: four notes, the third one bending and hanging in the air before it lets go. It is not a song you know. It is a phrase somebody is still working out.' },
          { speaker: 'kabir', text: 'If you say Pink Floyd, you owe me a chai.' }
        ],
        choices: [
          { id: 'guess_the_band', label: 'Pink Floyd?', reply: { speaker: 'kabir', text: 'Bold. Wrong, but bold. That is one chai, and the receipt is on the honour system.' } },
          { id: 'admit_unknown', label: 'No idea. What is it?', reply: { speaker: 'kabir', text: 'Good answer. Asking is how anyone gets good at anything. It is not a cover; it is an original, and she is still finishing it.' } },
          { id: 'ringtone', label: 'It sounds like a ringtone.', reply: { speaker: 'kabir', text: 'I am going to pretend I did not hear that, for the sake of the car’s morale. One chai, discounted for honesty.' } }
        ]
      },
      {
        id: 'crest_reveal',
        time: '00:04',
        location: 'The crest above Monsoon Lake',
        lines: [
          { speaker: 'narrator', text: 'The road tips over the crest and the valley opens like a lid. Stage lights wake up across Monsoon Lake one by one, gold and violet, doubled in the wet dark water. Lanterns sway over a bazaar lane. A ridge tower blinks at the far gate.' },
          { speaker: 'kabir', text: 'That is the festival. Four engineers, one stage, and a very large amount of other people’s weekend.' }
        ]
      },
      {
        id: 'mira_greets',
        time: '00:07',
        location: 'The Control Tent, lakeside',
        lines: [
          { speaker: 'mira', text: 'First set is for you. Second set depends on your uptime.' },
          { speaker: 'narrator', text: 'Mira lifts the guitar and plays the four-note phrase once more, as if checking it still fits. Somewhere in the bazaar a till starts to beep.' }
        ]
      }
    ]
  },
  chai_cliffhanger: {
    id: 'chai_cliffhanger',
    title: 'Pending',
    trigger: { type: 'station', stationId: 'chai_stall', missionId: 'm1_chai_100', when: 'O17 shows Pending on the phone and Awaiting confirmation on the till' },
    skippable: true,
    beats: [
      {
        id: 'screens_stuck',
        time: '00:00',
        location: 'Leela’s chai stall',
        lines: [
          { speaker: 'leela', text: 'Hundred rupees, two glasses, and a customer holding a phone that says Pending. The till says Awaiting confirmation. Between them they are both politely waiting for the other to speak.' },
          { speaker: 'narrator', text: 'A hand-painted sign above the stall reads: Cash, cards, and complicated feelings accepted.' }
        ]
      },
      {
        id: 'scan_again',
        time: '00:01',
        location: 'Leela’s chai stall',
        lines: [
          { speaker: 'kabir', text: 'Bro, just scan again.' }
        ],
        choices: [
          { id: 'hold_on', label: 'Hold on. Let us look before we touch anything.', reply: { speaker: 'leela', text: 'Thank you. My stall has had enough excitement for one monsoon.' } },
          { id: 'scan_in_sandbox', label: 'Good idea, but at the replay desk, on a checkpoint.', reply: { speaker: 'kabir', text: 'Fair. Test the terrible idea somewhere it cannot hurt anyone. Control Tent, replay desk. I will bring the chai.' } }
        ]
      }
    ]
  },
  mission1_victory: {
    id: 'mission1_victory',
    title: 'Exactly One Hundred Rupees',
    trigger: { type: 'mission_complete', missionId: 'm1_chai_100' },
    skippable: true,
    beats: [
      {
        id: 'two_glasses',
        time: '00:00',
        location: 'Leela’s chai stall',
        lines: [
          { speaker: 'leela', text: 'One hundred rupees. Four engineers. Still good margins.' },
          { speaker: 'narrator', text: 'She hands over two hot glasses. The phone says Paid (C9). So does the till. For the first time all evening, the screens and the world agree.' }
        ]
      },
      {
        id: 'next_song',
        time: '00:03',
        location: 'The lakeside stage',
        lines: [
          { speaker: 'narrator', text: 'Across the water, Mira starts the next song. The four-note phrase has found a bassline and a drummer, and it is starting to sound like it belongs to something.' },
          { speaker: 'dev', text: 'North Gate to anyone with a laptop. The scanners just froze and a hundred and twenty people are staring at me. Is anyone listening?' }
        ]
      }
    ]
  },
  mission2_victory: {
    id: 'mission2_victory',
    title: 'The Queue Clears',
    trigger: { type: 'mission_complete', missionId: 'm2_frozen_gates' },
    skippable: true,
    beats: [
      {
        id: 'music_never_stopped',
        time: '00:00',
        location: 'North Gate, after the encore',
        lines: [
          { speaker: 'dev', text: 'Music never stopped. For a while, only the queue was buffering.' },
          { speaker: 'narrator', text: 'The last people file through lane three with the lanterns lighting their way, every ticket checked on the spot, one copied ticket sent to a very polite steward.' }
        ]
      },
      {
        id: 'sunrise_handoff',
        time: '00:05',
        location: 'The Control Tent, sunrise',
        lines: [
          { speaker: 'narrator', text: 'Sunrise turns the lake pink and then silver. The ridge uplink is still dark, and nobody minds.' },
          { speaker: 'mira', text: 'Tomorrow there is no cloud at all. Maya has set up a workbench. Come and see if my stage can run on what fits on a packing table.' }
        ]
      }
    ]
  },
  closing_lake: {
    id: 'closing_lake',
    title: 'Closing Set',
    trigger: { type: 'mission_complete', missionId: 'm3_offline_stage' },
    skippable: true,
    beats: [
      {
        id: 'four_chais',
        time: '00:00',
        location: 'Leela’s chai stall, a quiet hour later',
        lines: [
          { speaker: 'mira', text: 'Four chais, please. Cash.' },
          { speaker: 'narrator', text: 'The little receipt printer on the stall’s local network hums and prints: four chai, ₹200, paid in cash. No bank involved, nothing pretending to be anything else.' }
        ]
      },
      {
        id: 'lakeside_epilogue',
        time: '00:03',
        location: 'The pontoon at the end of the night',
        lines: [
          { speaker: 'narrator', text: 'Four glasses, four friends, one lake. Mira plays the four-note phrase one last time, and this time it resolves. The cloud is somewhere far away, and the stage did not need it.' }
        ],
        reflectionPrompt: {
          seconds: 60,
          question: 'In sixty seconds, write one guarantee you would never promise without evidence, and the first piece of evidence you would ask for.',
          nudges: [
            'Which screen in your own system says “done” before the ledger does?',
            'What would your system do if its network vanished for a day?',
            'Who would you tell, and what would you say, if you could not be sure?'
          ]
        }
      }
    ]
  }
};

const m1Steps = [
  { id: 'see_the_pending', doneWhenNotebookId: 'm1_pending_screens', whisper: 'Start at Leela’s chai stall: the ₹100 order O17 is stuck on Pending.', targetEntityId: 'chai_stall', targetZoneId: 'bazaar' },
  { id: 'read_the_journal', doneWhenNotebookId: 'm1_reply_lost', whisper: 'Read the request journal at the Control Tent replay desk.', targetEntityId: 'replay_desk', targetZoneId: 'control_tent' },
  { id: 'ask_the_processor', doneWhenNotebookId: 'm1_processor_has_c9', whisper: 'Ira’s pontoon ledger can see what the processor really recorded.', targetEntityId: 'pontoon_ledger', targetZoneId: 'pontoon' },
  { id: 'try_the_trap', doneWhenNotebookId: 'm1_scan_again_double', whisper: 'Back at the replay desk, save a checkpoint, then try Kabir’s “scan again” safely.', targetEntityId: 'replay_desk', targetZoneId: 'control_tent' },
  { id: 'rewind_it', doneWhenNotebookId: 'm1_rewind_restores', whisper: 'Rewind to your checkpoint and see what the timeline keeps.', targetEntityId: 'replay_desk', targetZoneId: 'control_tent' },
  { id: 'retry_same_key', doneWhenNotebookId: 'm1_same_key_converges', whisper: 'Retry with the same key K17 and watch both screens converge.', targetEntityId: 'replay_desk', targetZoneId: 'control_tent' }
];

const m2Steps = [
  { id: 'read_the_gate_link', doneWhenNotebookId: 'm2_wan_down_lan_up', whisper: 'Head to the North Gate and check which road is closed.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'check_the_cloud', doneWhenNotebookId: 'm2_cloud_healthy', whisper: 'Ira’s cellular terminal can check the cloud independently.', targetEntityId: 'pontoon_ledger', targetZoneId: 'pontoon' },
  { id: 'read_the_manifest', doneWhenNotebookId: 'm2_manifest_cached', whisper: 'Back at the gate, read the signed manifest and key cache.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'try_bigger_cloud', doneWhenNotebookId: 'm2_replicas_dont_help', whisper: 'Save a gate checkpoint, then try adding cloud replicas.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'see_the_copy', doneWhenNotebookId: 'm2_wave_duplicates', whisper: 'See what waving everyone through admits.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'lock_the_door', doneWhenNotebookId: 'm2_atomic_local', whisper: 'Rewind, then race two scanners against an atomic local store.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'cut_off_lane', doneWhenNotebookId: 'm2_isolated_exception', whisper: 'Try a scan on a lane that has lost contact with the store.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'do_the_math', doneWhenNotebookId: 'm2_lane_math', whisper: 'Choose a lane count, estimate the clearing time, then open the gate.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' }
];

const m3Steps = [
  { id: 'unplug', doneWhenNotebookId: 'm3_air_gap_hard', whisper: 'Go to the workbench in the Control Tent and try plugging the uplink in.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'boot_trial', doneWhenNotebookId: 'm3_boot_dns', whisper: 'Lay out a stage design and run the cold-boot trial.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'import_trial', doneWhenNotebookId: 'm3_import_dedupe', whisper: 'Run the duplicate-batch trial.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'disk_trial', doneWhenNotebookId: 'm3_disk_budget', whisper: 'Run the stale-backup and full-disk trial.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'money_trial', doneWhenNotebookId: 'm3_money_boundary', whisper: 'Run the offline money trial.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'identity_trial', doneWhenNotebookId: 'm3_local_identity', whisper: 'Run the offline identity trial.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'rebuild_trial', doneWhenNotebookId: 'm3_signed_bundles', whisper: 'Run the rebuild trial, then do the final rehearsal with a design that works.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' }
];

export const MISSIONS = [
  {
    id: 'm1_chai_100',
    number: 1,
    title: 'The ₹100 Chai Mystery',
    zoneId: 'bazaar',
    prerequisiteMissionId: null,
    simulator: 'createMission1Simulator',
    castIds: ['leela', 'kabir', 'ira'],
    stationIds: ['chai_stall', 'replay_desk', 'pontoon_ledger'],
    objective: 'Make the phone and the till agree on a ₹100 order without charging the customer twice.',
    briefing: 'A ₹100 chai order is stuck on Pending. Kabir says to scan again. The reply to the first request went missing at tick 3, and nobody knows whether the money moved.',
    winCondition: 'Exactly one capture for O17, order CAPTURED, and phone and till both showing Paid (C9). If the processor cannot be reached, an honest “unresolved” with a follow-up deadline is also a valid ending.',
    honestEndings: ['HONEST_UNRESOLVED'],
    requiredNotebookIds: ['m1_pending_screens', 'm1_reply_lost', 'm1_processor_has_c9', 'm1_scan_again_double', 'm1_rewind_restores', 'm1_same_key_converges'],
    bonusNotebookIds: ['m1_conflict_409', 'm1_dupes_and_stale', 'm1_no_fake_green'],
    codexIds: ['same_name_same_charge', 'ask_the_ledger', 'once_is_enough'],
    steps: m1Steps,
    concludeWhisper: 'The screens should agree now. Tell Leela before the chai goes cold.',
    concludeEntityId: 'leela',
    victoryCutsceneId: 'mission1_victory'
  },
  {
    id: 'm2_frozen_gates',
    number: 2,
    title: 'The Gates Freeze at the Encore',
    zoneId: 'north_gate',
    prerequisiteMissionId: 'm1_chai_100',
    simulator: 'createMission2Simulator',
    castIds: ['dev', 'ira'],
    stationIds: ['gate_scanners', 'pontoon_ledger'],
    objective: 'Clear the encore queue of 120 people without letting a copied ticket in twice.',
    briefing: 'The venue uplink is down and the gate scanners wait ten seconds for a cloud that cannot answer. A hundred and twenty people are queued and thirty more arrive every minute.',
    winCondition: 'Apply the manifest-plus-exception-queue policy with an atomic local store and at least two lanes, then run the gate until the queue is empty.',
    honestEndings: [],
    requiredNotebookIds: ['m2_wan_down_lan_up', 'm2_cloud_healthy', 'm2_manifest_cached', 'm2_replicas_dont_help', 'm2_wave_duplicates', 'm2_atomic_local', 'm2_isolated_exception', 'm2_lane_math'],
    bonusNotebookIds: [],
    codexIds: ['broken_road_then_math', 'one_door_one_check'],
    steps: m2Steps,
    concludeWhisper: 'The policy is in place. Run the gate and watch the queue drain.',
    concludeEntityId: 'dev',
    victoryCutsceneId: 'mission2_victory'
  },
  {
    id: 'm3_offline_stage',
    number: 3,
    title: 'Tomorrow’s Stage Has No Cloud',
    zoneId: 'control_tent',
    prerequisiteMissionId: 'm2_frozen_gates',
    simulator: 'createMission3Simulator',
    castIds: ['mira', 'maya_ridge'],
    stationIds: ['packing_table'],
    objective: 'Design a packing-table stage that survives a whole day with the uplink physically unplugged.',
    briefing: 'Tomorrow there is no uplink at all. Lay out the stage design and test it against six faults: a boot with no DNS, a duplicate batch, a stale backup or full disk, taking money with no bank, who is allowed backstage, and rebuilding a dead machine.',
    winCondition: 'All six trials pass with the uplink still unplugged. Never pretend a bank settled something offline.',
    honestEndings: [],
    requiredNotebookIds: ['m3_air_gap_hard', 'm3_boot_dns', 'm3_import_dedupe', 'm3_disk_budget', 'm3_money_boundary', 'm3_local_identity', 'm3_signed_bundles'],
    bonusNotebookIds: [],
    codexIds: ['offline_by_design'],
    steps: m3Steps,
    concludeWhisper: 'Run the final rehearsal with a design that passes every trial.',
    concludeEntityId: 'packing_table',
    victoryCutsceneId: 'closing_lake'
  }
];

export const WILDLIFE = {
  dogs: [
    {
      id: 'biscuit',
      species: 'dog',
      name: 'Biscuit',
      bio: 'Golden Retriever who patrols the lakeside path and believes every engineer is a friend.',
      home: { x: -9.0, z: 3.0 },
      roamRadius: 5,
      coatColor: '#e0a84a',
      petMessage: 'Biscuit leans into your hand and wags so hard his whole back half wiggles. Calm +1.'
    },
    {
      id: 'mochi',
      species: 'dog',
      name: 'Mochi',
      bio: 'Shiba Inu who guards the trail to the North Gate and accepts bribes only in ear scratches.',
      home: { x: 12.0, z: -2.0 },
      roamRadius: 4,
      coatColor: '#d9822b',
      petMessage: 'Mochi gives a dignified sneeze, then flops over for belly rubs. Calm +1.'
    }
  ],
  cats: [
    {
      id: 'pixel',
      species: 'cat',
      name: 'Pixel',
      bio: 'Calico bazaar cat who sunbathes on the woven rugs and judges everyone’s queue discipline.',
      position: { x: 2.6, z: 6.4 },
      coatColor: '#d6a36a',
      petMessage: 'Pixel opens one eye, purrs like a tiny generator, and approves. Calm +1.'
    },
    {
      id: 'nimbus',
      species: 'cat',
      name: 'Nimbus',
      bio: 'Tuxedo bazaar cat who sleeps beside Leela’s warm kettle and has never paid for a chai.',
      position: { x: -6.5, z: 2.0 },
      coatColor: '#1f2937',
      petMessage: 'Nimbus stretches, blinks slowly, and presses a paw against your sleeve. Calm +1.'
    }
  ],
  birds: [
    { id: 'kite_1', color: '#92400e', orbitCenter: { x: -6, y: 9.0, z: 2 }, radius: 6.0, speed: 0.42, phase: 0 },
    { id: 'egret_1', color: '#f8fafc', orbitCenter: { x: -20, y: 6.5, z: -8 }, radius: 5.0, speed: 0.5, phase: 1.1 },
    { id: 'egret_2', color: '#f1f5f9', orbitCenter: { x: -14, y: 7.0, z: -14 }, radius: 4.4, speed: 0.55, phase: 2.2 },
    { id: 'kingfisher_1', color: '#0ea5e9', orbitCenter: { x: -24, y: 5.2, z: -4 }, radius: 3.6, speed: 0.75, phase: 3.1 },
    { id: 'swallow_1', color: '#1e293b', orbitCenter: { x: 0, y: 8.0, z: -18 }, radius: 5.5, speed: 0.8, phase: 4.0 },
    { id: 'swallow_2', color: '#334155', orbitCenter: { x: 18, y: 7.6, z: -6 }, radius: 4.6, speed: 0.78, phase: 4.8 },
    { id: 'kite_2', color: '#78350f', orbitCenter: { x: 8, y: 10.0, z: 6 }, radius: 6.5, speed: 0.38, phase: 5.6 }
  ]
};

export const SQUAD_BOTS = [
  {
    id: 'kabir_radio',
    name: 'Kabir (radio)',
    role: 'Radio Companion',
    kind: 'radio',
    color: '#34d399',
    startPos: { x: 4.2, z: 9.2 },
    radioTips: {
      m1_chai_100: [
        'Kabir (radio): Before you touch anything, ask where the truth lives. Phone and till are only reporting.',
        'Kabir (radio): Save a checkpoint before you test my “scan again” idea. I would like to be wrong somewhere reversible.'
      ],
      m2_frozen_gates: [
        'Kabir (radio): Two different questions: is the cloud down, or is the road to it down? Ira’s terminal can answer the first.',
        'Kabir (radio): Count lanes, not hopes. Twenty per lane per minute, thirty arriving.'
      ],
      m3_offline_stage: [
        'Kabir (radio): Make a list of everything the stage reaches for while booting. Then cross each one out.',
        'Kabir (radio): If the till cannot reach a bank, it must not sound like it did.'
      ]
    },
    waypoints: [
      { x: 4.2, z: 9.2, zoneId: 'bazaar', dwellSeconds: 3600, activityLabel: 'Holding the radio', commsLine: 'Kabir (radio): Ask anything, any time. I will explain it twice.', isPartialLead: false }
    ],
    talkLines: [
      'Kabir (radio): Ask what any word means. That is not slow, that is how engineers get good.',
      'Kabir (radio): My advice is only as good as the evidence behind it. Go and find the evidence.'
    ]
  },
  {
    id: 'rani',
    name: 'Rani',
    role: 'Lantern Volunteer',
    color: '#fbbf24',
    startPos: { x: -2, z: 8 },
    waypoints: [
      { x: 3.0, z: 6.0, zoneId: 'bazaar', dwellSeconds: 8, activityLabel: 'Re-hanging a lantern', commsLine: 'Rani: A lantern just went out. Maybe the till only needs turning off and on?', isPartialLead: true },
      { x: -8.0, z: 1.0, zoneId: 'bazaar', dwellSeconds: 9, activityLabel: 'Petting Nimbus', commsLine: 'Rani: Nimbus has been asleep through the whole payment mystery. I envy him.', isPartialLead: false },
      { x: 6.0, z: 2.0, zoneId: 'bazaar', dwellSeconds: 8, activityLabel: 'Chatting with Leela', commsLine: 'Rani: Leela says the customer is still waiting politely. Maybe pressing Pay a second time would unstick it?', isPartialLead: true }
    ],
    talkLines: [
      'Rani: I only see the lanterns and the customers. I cannot see behind the till.',
      'Rani: Is a second tap really harmless? It feels harmless. That is what worries me.'
    ]
  },
  {
    id: 'ollie',
    name: 'Ollie',
    role: 'Stage-Crew Runner',
    color: '#60a5fa',
    startPos: { x: -4, z: -18 },
    waypoints: [
      { x: -4.0, z: -20.0, zoneId: 'control_tent', dwellSeconds: 9, activityLabel: 'Checking the cue sheet', commsLine: 'Ollie: The cue sheet does not mention a cloud anywhere. Good sign for tomorrow.', isPartialLead: false },
      { x: 20.0, z: -6.0, zoneId: 'north_gate', dwellSeconds: 10, activityLabel: 'Watching the gate', commsLine: 'Ollie: The gate looks frozen. Perhaps a bigger server would help?', isPartialLead: true },
      { x: -18.0, z: -6.0, zoneId: 'pontoon', dwellSeconds: 7, activityLabel: 'Skimming stones', commsLine: 'Ollie: Ira says her terminal can see the cloud from here. So the cloud is up. Interesting.', isPartialLead: true }
    ],
    talkLines: [
      'Ollie: Bigger is not always better. Sometimes the problem is the road, not the destination.',
      'Ollie: I only carry the cables. I trust whoever labels them.'
    ]
  },
  {
    id: 'zuri',
    name: 'Zuri',
    role: 'Festival Photographer',
    color: '#c084fc',
    startPos: { x: 14, z: -4 },
    waypoints: [
      { x: 18.0, z: -9.0, zoneId: 'north_gate', dwellSeconds: 8, activityLabel: 'Photographing the queue', commsLine: 'Zuri: I took two photos of the same ticket from two different phones. T-408 has been busy.', isPartialLead: true },
      { x: 2.0, z: 2.0, zoneId: 'bazaar', dwellSeconds: 8, activityLabel: 'Photographing the lanterns', commsLine: 'Zuri: The lanterns look wonderful. The lighting does not need a cloud, for the record.', isPartialLead: false },
      { x: -2.0, z: -20.0, zoneId: 'control_tent', dwellSeconds: 8, activityLabel: 'Shooting the stage', commsLine: 'Zuri: Mira says her second set is “conditional on uptime”. Her smile says she is joking.', isPartialLead: false }
    ],
    talkLines: [
      'Zuri: A picture of a ticket is a copy of a ticket. The scanner cannot tell the difference without help.',
      'Zuri: I only see what the lens sees. Ask the people who touch the machines.'
    ]
  }
];

export const POINTS_RULES = {
  topicInsight: 100,
  crossExamAha: 175,
  stationProbe: 110,
  liveAiIntuition: 135,
  codexMastery: 125,
  petCalm: 25,
  notebookClaim: 60,
  rewindRecovery: 80,
  honestDegradation: 250,
  missionComplete: 500
};

export const POWER_UPS = [
  {
    id: 'chai_sprint',
    name: 'Cutting Chai Boost',
    icon: '☕',
    cost: 150,
    summary: 'Permanent +40% walking speed around the lake.',
    effectTag: 'speed'
  },
  {
    id: 'trace_lens',
    name: 'Signal Lens',
    icon: '🔭',
    cost: 200,
    summary: 'Highlights the exact station or person holding your next missing piece of evidence.',
    effectTag: 'beacon'
  },
  {
    id: 'kabir_ping',
    name: 'Kabir’s Field Hint',
    icon: '📻',
    cost: 250,
    summary: 'Kabir radios a gentle follow-up question inside every conversation.',
    effectTag: 'hint'
  }
];

// Patterns describe a line of engineering reasoning, never the answer itself.
const AI_INTUITION_PATTERNS = {
  leela: [
    { tag: 'customer_truth_intuition', pattern: /pending|awaiting|customer|receipt|cash|refund|charged twice|double/i, focus: 'what the customer is told while the answer is unknown' },
    { tag: 'honest_message_intuition', pattern: /honest|unresolved|follow.?up|deadline|apolog|tell (them|the customer)/i, focus: 'honest communication under uncertainty' }
  ],
  kabir: [
    { tag: 'retry_intuition', pattern: /retry|retries|scan again|same key|new key|idempoten|dedup/i, focus: 'what makes a retry safe' },
    { tag: 'checkpoint_intuition', pattern: /checkpoint|rewind|rollback|replay|sandbox|safe(ly)? test/i, focus: 'safe experimentation and rollback' }
  ],
  ira: [
    { tag: 'ledger_intuition', pattern: /ledger|reconcil|source of truth|processor|capture|settle/i, focus: 'trusting the ledger over the screen' },
    { tag: 'duplicate_event_intuition', pattern: /webhook|duplicate|stale|out of order|event id|conflict|409/i, focus: 'duplicate and out-of-order events' }
  ],
  dev: [
    { tag: 'fault_isolation_intuition', pattern: /\bwan\b|\blan\b|uplink|timeout|healthy|isolate|which (road|link)/i, focus: 'isolating which link is broken' },
    { tag: 'capacity_intuition', pattern: /lane|queue|capacity|throughput|drain|arrival|per minute|clear(ing)?/i, focus: 'queue and capacity arithmetic' },
    { tag: 'uniqueness_intuition', pattern: /unique|atomic|race|concurrent|copied ticket|exception|partition|manifest|signature/i, focus: 'enforcing a ticket is used once' }
  ],
  mira: [
    { tag: 'show_must_go_on_intuition', pattern: /graceful|degrade|fallback|show must|stage|set ?list|rehearsal|backing track/i, focus: 'what the show can and cannot survive' },
    { tag: 'honesty_intuition', pattern: /honest|cash only|never (lie|pretend)|fake|truthful/i, focus: 'never pretending to the audience' }
  ],
  maya_ridge: [
    { tag: 'boot_dependency_intuition', pattern: /\bdns\b|\bntp\b|clock|time source|ups|battery|boot|air.?gap|offline/i, focus: 'what a cold boot reaches for' },
    { tag: 'durability_intuition', pattern: /journal|receipt|import|outbox|disk|backup|restore|bundle|registry|trust root|revocation/i, focus: 'durability, restore and rebuild' }
  ]
};

export function evaluateAiIntuition(specialistId, question, awardedTagsSet = new Set()) {
  const none = { matched: false, tag: null, points: 0, reason: '' };
  const patterns = Object.hasOwn(AI_INTUITION_PATTERNS, specialistId) ? AI_INTUITION_PATTERNS[specialistId] : null;
  if (!patterns || typeof question !== 'string' || !question.trim()) return none;
  const awarded = new Set(awardedTagsSet || []);
  const hit = patterns.find(({ tag, pattern }) => !awarded.has(tag) && pattern.test(question));
  if (!hit) return none;
  return { matched: true, tag: hit.tag, points: POINTS_RULES.liveAiIntuition, reason: `Sharp thinking on ${hit.focus}.` };
}

const asIdSet = value => new Set(Array.isArray(value) || value instanceof Set ? value : []);

export function getMissionGuidance({ missionId, notebookIds, completedMissionIds } = {}) {
  const notes = asIdSet(notebookIds);
  const done = asIdSet(completedMissionIds);
  const ordered = missionId
    ? [...MISSIONS.filter(m => m.id === missionId), ...MISSIONS.filter(m => m.id !== missionId)]
    : MISSIONS;
  for (const mission of ordered) {
    if (done.has(mission.id) && !missionId) continue;
    if (done.has(mission.id) && mission.id === missionId) {
      return {
        stage: 'complete',
        missionId: mission.id,
        whisper: `${mission.title} is complete! Open ≡ Menu to jump to the next chapter or explore Monsoon Lake.`,
        targetEntityId: 'mira',
        targetZoneId: 'control_tent'
      };
    }
    const step = mission.steps.find(item => !notes.has(item.doneWhenNotebookId));
    if (step) {
      return { stage: step.id, missionId: mission.id, whisper: step.whisper, targetEntityId: step.targetEntityId, targetZoneId: step.targetZoneId };
    }
    const target = STATIONS.find(station => station.id === mission.concludeEntityId) || CAST.find(person => person.id === mission.concludeEntityId);
    return {
      stage: 'conclude',
      missionId: mission.id,
      whisper: mission.concludeWhisper,
      targetEntityId: mission.concludeEntityId,
      targetZoneId: target ? target.zoneId : mission.zoneId
    };
  }
  return {
    stage: 'complete',
    missionId: null,
    whisper: 'All three chapters are done. Find Mira by the stage for the closing set, or pet Biscuit.',
    targetEntityId: 'mira',
    targetZoneId: 'control_tent'
  };
}

const RUBRIC_DIMENSIONS = [
  { id: 'evidence_tracing', label: 'Evidence Tracing' },
  { id: 'precise_guarantees', label: 'Precise Guarantees' },
  { id: 'failure_recovery', label: 'Failure Recovery' },
  { id: 'offline_design', label: 'Offline Design' },
  { id: 'capacity_reasoning', label: 'Capacity Reasoning' },
  { id: 'stakeholder_communication', label: 'Stakeholder Communication' }
];

/**
 * Scores six dimensions 0 / 1 / 2 from the simulators' summary() objects
 * (m1, m2, m3) plus a small communication record: { notebookEntries }.
 */
export function evaluateBehaviouralRubric({ m1, m2, m3, communication } = {}) {
  const one = m1 && typeof m1 === 'object' ? m1 : {};
  const two = m2 && typeof m2 === 'object' ? m2 : {};
  const three = m3 && typeof m3 === 'object' ? m3 : {};
  const talk = communication && typeof communication === 'object' ? communication : {};
  const passedFaults = Array.isArray(three.passedFaults) ? three.passedFaults : [];
  const investigated = Array.isArray(one.investigated) ? one.investigated : [];
  const fabricated = Number(one.fabricationAttempts) > 0;

  const traced = investigated.some(item => item === 'processor' || item === 'journal');
  const tracedFirst = traced && (one.firstRetryTick === null || one.firstRetryTick === undefined || one.investigatedBeforeFirstRetry === true);
  const evidence = !traced
    ? [0, 'Retried without looking at the journal or the processor first.']
    : tracedFirst && !fabricated
      ? [2, 'Read the journal or processor ledger before acting, and never painted a screen green.']
      : [1, 'Found the evidence, but only after acting or after trying to fabricate a result.'];

  const keyedRetry = one.won === true && ['same_key', 'reconcile_status'].includes(one.convergedBy) && !one.doubleCharged;
  const atomicPart = two.policyApplied === true && two.atomicStore === true && two.isolatedExceptionSeen === true;
  const guarantees = keyedRetry && atomicPart
    ? [2, 'Used the key (or a ledger lookup) for the retry, and relied on an atomic store with an exception path instead of claiming global uniqueness.']
    : keyedRetry || atomicPart
      ? [1, keyedRetry ? 'Retried with the same key, but the gate uniqueness story is incomplete.' : 'Enforced uniqueness atomically, but the payment retry was not settled by key or ledger.']
      : [0, 'Neither the retry nor the gate relied on a precise guarantee.'];

  const m1Recovered = one.outcome === 'WON' || one.outcome === 'HONEST_UNRESOLVED';
  const m3Recovered = passedFaults.includes('stale_backup_or_full_disk');
  const recovery = m1Recovered && m3Recovered
    ? [2, 'Recovered the order honestly and designed a restore that loses nothing.']
    : m1Recovered || m3Recovered
      ? [1, m1Recovered ? 'Recovered the order, but the restore design was not proven.' : 'The restore design holds, but the lost-reply order was not recovered.']
      : [0, 'No failure was recovered cleanly.'];

  const offline = passedFaults.length >= 6
    ? [2, 'All six offline faults pass with the uplink unplugged.']
    : passedFaults.length >= 3
      ? [1, `${passedFaults.length} of 6 offline faults pass.`]
      : [0, 'Most of the offline design still reaches for the cloud.'];

  const capacity = two.won === true && two.estimateAccurate === true
    ? [2, 'Estimated the clearing time correctly and cleared the queue.']
    : two.policyApplied === true || two.estimateAccurate === true
      ? [1, 'Applied a lane policy or estimated correctly, but not both.']
      : [0, 'No capacity arithmetic was done.'];

  const entries = Number(talk.notebookEntries) || 0;
  const communicationScore = fabricated
    ? [0, 'Tried to fabricate a green screen, which is the opposite of honest communication.']
    : entries >= 12
      ? [2, 'Kept a thorough notebook of claims, evidence and doubts.']
      : entries >= 5
        ? [1, 'Kept some notes, but many claims lack recorded evidence.']
        : [0, 'Few claims were written down with evidence.'];

  const results = [evidence, guarantees, recovery, offline, capacity, communicationScore];
  const dimensions = RUBRIC_DIMENSIONS.map((dimension, index) => ({ ...dimension, score: results[index][0], max: 2, rationale: results[index][1] }));
  const total = dimensions.reduce((sum, item) => sum + item.score, 0);
  const band = total >= 10 ? 'Headliner' : total >= 6 ? 'Second Set' : 'Soundcheck';
  const weakest = dimensions.filter(item => item.score < 2).map(item => item.label);
  return {
    dimensions,
    total,
    max: dimensions.length * 2,
    band,
    summary: weakest.length
      ? `${band}: ${total} of ${dimensions.length * 2}. Next, strengthen ${weakest.join(', ')}.`
      : `${band}: ${total} of ${dimensions.length * 2}. Every dimension is solid.`
  };
}

export const PLAYER_PERSONAS = [
  {
    id: 'engineer',
    label: 'Software Engineer',
    shortLabel: 'SWE',
    icon: '💻',
    tagline: 'Peer-to-peer distributed systems depth: idempotency keys, retries, atomic stores, and raw traces.'
  },
  {
    id: 'designer',
    label: 'Product / UX Designer',
    shortLabel: 'Designer',
    icon: '🎨',
    tagline: 'Explains backend failures through UI state honesty, user trust, edge cases, and service blueprints.'
  },
  {
    id: 'finance',
    label: 'Finance / Ops Pro',
    shortLabel: 'Finance',
    icon: '📊',
    tagline: 'Translates distributed systems into ledgers, double-entry truth, reconciliation, and risk controls.'
  },
  {
    id: 'musician',
    label: 'Musician / Creative',
    shortLabel: 'Musician',
    icon: '🎸',
    tagline: 'Explains queues, networks, and offline systems via soundchecks, tape loops, signal chains, and stage rigs.'
  },
  {
    id: 'pm',
    label: 'PM / Curious Explorer',
    shortLabel: 'Explorer',
    icon: '🧭',
    tagline: 'Zero unexplained jargon — every backend component is defined warmly in plain everyday English.'
  }
];

const PERSONA_CONCEPT_TRANSLATIONS = [
  {
    match: /idempoten|key\s*k17|same key|new key|scan again|conflict|409/i,
    designer: 'In UX terms: an idempotency key is a unique ticket stub attached to one checkout click so retrying after a loading spinner never books the user twice.',
    finance: 'In Finance terms: an idempotency key is a unique voucher reference on a bank transfer — re-sending the exact voucher lets the bank return the existing receipt instead of posting a second debit.',
    musician: 'In Studio terms: think of an idempotency key like a take stamp on a multitrack loop — if a signal replays by accident, the desk recognises the stamp instead of overdubbing a second loud track on top.',
    pm: 'Plain English: an “idempotency key” is just a stable order stamp. Sending the same stamp twice tells the payment system “this is the same purchase, don’t charge again.”'
  },
  {
    match: /timeout|reply.*lost|pending|awaiting|webhook/i,
    designer: 'In UX terms: “Pending” is an honest loading state — hiding uncertainty behind a fake green checkmark breaks trust if the real bank ledger says otherwise.',
    finance: 'In Finance terms: a lost confirmation is like a wire sent before the statement arrives — silence never proves cancellation; you check the settlement ledger before issuing another payment.',
    musician: 'In Soundcheck terms: a timeout is like your in-ear monitor cutting out mid-chord — the amp onstage may still be playing loud and clear; check the stage before hitting the chord again.',
    pm: 'Plain English: a “webhook” is a callback notification the bank sends later, and a “timeout” just means the confirmation got lost on the way back — not that the payment failed.'
  },
  {
    match: /\bwan\b|\blan\b|uplink|manifest|atomic|scanner|copied ticket|lane/i,
    designer: 'In UX terms: the festival Wi-Fi inside the park still works (LAN), only the road to the outside internet (WAN) broke — so gates need an honest local check and a friendly human exception lane.',
    finance: 'In Risk terms: a signed manifest proves a ticket was issued legitimately, while one shared local register prevents double-redemption — and any disconnected lane goes to manual exception review.',
    musician: 'In Live-Show terms: your local stage mixer (LAN) is fine, only the livestream upload cable (WAN) snapped — run the show from the local soundboard and keep one shared setlist so nobody plays the same cue twice.',
    pm: 'Plain English: LAN is the local festival Wi-Fi inside camp; WAN is the cable to the outside internet. An “atomic local store” is one shared camp checklist that only lets a ticket be stamped once.'
  },
  {
    match: /air.?gap|offline|dns|ntp|outbox|journal|bundle|cash|prefunded|kafka|queue/i,
    designer: 'In Product terms: offline-first means designing for the moment the internet vanishes — local login, preloaded assets, and honest cash/wristband receipts instead of pretending a card cleared.',
    finance: 'In Accounting terms: an event log (like Kafka) or durable outbox is an append-only journal. Offline, you accept cash or a pre-funded cap and reconcile numbered batches once the link returns.',
    musician: 'In Touring terms: an event stream (like Kafka) is the backstage tape bus passing cues between crews. Running air-gapped is like packing spare strings, printed charts, and battery amps so the gig works with zero Wi-Fi.',
    pm: 'Plain English: an event stream/journal records every action in order; going “air-gapped” means preloading all software, clocks, logins, and backups locally so the whole site runs with the internet unplugged.'
  }
];

export function getPersonaCompanionNote(personaId, text) {
  if (!personaId || personaId === 'engineer' || typeof text !== 'string' || !text.trim()) return '';
  const hit = PERSONA_CONCEPT_TRANSLATIONS.find(entry => entry.match.test(text));
  return hit && hit[personaId] ? hit[personaId] : '';
}
