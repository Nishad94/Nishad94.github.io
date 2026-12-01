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
    description: 'A weathered timber jetty over the rain-cooled lake, where Ira checks every receipt against the bank’s own records.'
  },
  north_gate: {
    id: 'north_gate',
    name: 'North Gate & Ridge Trail',
    shortName: 'North Gate',
    color: '#fb7185',
    position: { x: 20, z: -8 },
    radius: 10,
    description: 'The festival entry lanes, plus the ridge tower that carries the venue’s internet, where Dev keeps the encore crowd moving.'
  },
  control_tent: {
    id: 'control_tent',
    name: 'Control Tent & Lakeside Stage',
    shortName: 'Control Tent',
    color: '#a78bfa',
    position: { x: 0, z: -22 },
    radius: 11,
    description: 'Glowing server racks and field consoles beside Mira’s hillside stage, with the whole lake spread out below.'
  }
};

export const CODEX_CARDS = [
  {
    id: 'same_name_same_charge',
    number: '01',
    title: 'One Stamp, One Charge',
    technicalName: 'Idempotency keys',
    domain: 'Payments',
    level: 'Core',
    mentalModel: 'Give every purchase a unique order stamp (the technical name is an “idempotency key”). Retry with the same stamp and the bank says “I know this one”, then hands back its earlier answer instead of charging again.',
    productionTrap: 'Printing a fresh stamp for every attempt. Each “scan again” then looks like a brand-new purchase, and the customer pays twice.',
    interviewSoundbite: 'The key names the purchase, not the attempt. A retry that changes the key is not a retry; it is a second charge.'
  },
  {
    id: 'ask_the_ledger',
    number: '02',
    title: 'Ask the Bank, Not the Screen',
    technicalName: 'Reconciliation and source of truth',
    domain: 'Payments',
    level: 'Core',
    mentalModel: 'A lost reply means “I don’t know yet”, not “it failed”. The bank’s official payment record (the ledger) is the source of truth. Screens get fixed to match it, never the other way round.',
    productionTrap: 'Treating silence as failure and trying again, or painting a screen green just to calm everyone down.',
    interviewSoundbite: 'When a reply is lost, check the source of truth before retrying. If you cannot reach it, say “unresolved” and promise a time you will follow up.'
  },
  {
    id: 'once_is_enough',
    number: '03',
    title: 'Once Is Enough',
    technicalName: 'Duplicate and out-of-order events (webhooks)',
    domain: 'Messaging',
    level: 'Core',
    mentalModel: 'The bank’s automatic payment callbacks (“webhooks”) can arrive twice, late, or in the wrong order. Remember which message ids you have already handled, and never let an older fact undo a newer one.',
    productionTrap: 'Treating every callback as fresh news, so a late “pending” flips a paid order back to unpaid.',
    interviewSoundbite: 'Deduplicate by event id, and make state changes one-way: paid never goes back to pending.'
  },
  {
    id: 'broken_road_then_math',
    number: '04',
    title: 'Find the Broken Road, Then Do the Math',
    technicalName: 'Fault isolation and capacity',
    domain: 'Reliability',
    level: 'Senior',
    mentalModel: 'When everything looks down, ask which road is closed. Here the main cable to the outside internet (the WAN) was cut, while the local camp Wi-Fi (the LAN) and the cloud were both fine. Then size the fix with arithmetic: drain rate = capacity − arrivals.',
    productionTrap: 'Beefing up the healthy side (more cloud servers) while the road is closed, or guessing a clearing time instead of computing it.',
    interviewSoundbite: 'Separate the outside link (the uplink), the local network and the service first; then queue time is backlog ÷ (capacity − arrivals).'
  },
  {
    id: 'one_door_one_check',
    number: '05',
    title: 'One Door, One Check',
    technicalName: 'Atomic uniqueness and partitions',
    domain: 'Data Integrity',
    level: 'Senior',
    mentalModel: 'A ticket can only be used once if one shared place decides, in a single step (“atomic”). Two scanners that each “look, then write” will both say yes. A one-ticket-one-entry rule inside a shared check-in database makes the second scan fail, even for screenshots of the same QR code.',
    productionTrap: 'Assuming two cut-off lanes can still promise a ticket is used only once. They cannot; hand unclear cases to a person.',
    interviewSoundbite: 'Enforce uniqueness in one authority with an atomic insert; when partitioned, hold and escalate rather than guess.'
  },
  {
    id: 'offline_by_design',
    number: '06',
    title: 'Offline by Design',
    technicalName: 'Air-gapped operation',
    domain: 'Resilience',
    level: 'Staff',
    mentalModel: 'No cloud is a design choice, not an outage. Bring your own phone book (DNS) and clock, trusted keys, pre-signed software bundles, a durable journal with receipts, a disk budget, and an honest rule for taking money.',
    productionTrap: 'Quietly leaning on the cloud for names, logins, software, backups or card approval, and finding out at boot.',
    interviewSoundbite: 'List everything the rig reaches for on the way up, then replace each reach with something on the bench.'
  }
];

export const NOTEBOOK_ENTRIES = {
  m1_pending_screens: {
    id: 'm1_pending_screens',
    missionId: 'm1_chai_100',
    title: 'Two Screens, One Shrug',
    claim: 'Neither screen is arguing with the bank. Both are just waiting, because each only knows the request went out, not whether it landed.',
    evidence: 'Customer phone: Pending. Leela’s checkout screen: Awaiting confirmation. The bank’s record: hidden until someone goes and looks.',
    remainingDoubt: 'So did the money actually leave the customer’s account?',
    codexId: 'ask_the_ledger'
  },
  m1_reply_lost: {
    id: 'm1_reply_lost',
    missionId: 'm1_chai_100',
    title: 'A1 Went Out; Nothing Came Back',
    claim: 'The first payment request may have worked even though the phone never heard back. A missing reply is not a “no”.',
    evidence: 'Request log: attempt A1 carried order stamp K17 (a unique code that tells the bank “same purchase, don’t charge twice”; the technical name is an “idempotency key”) for ₹100 at tick 3. Reply: LOST.',
    remainingDoubt: 'What did the bank actually record under stamp K17?',
    codexId: 'ask_the_ledger'
  },
  m1_processor_has_c9: {
    id: 'm1_processor_has_c9',
    missionId: 'm1_chai_100',
    title: 'The Bank Already Has C9',
    claim: 'The money did move. Only the news got lost on the way back.',
    evidence: 'The bank’s official payment record (the “ledger”) lists charge C9 (the bank’s word is “capture”): ₹100, order stamp K17, recorded at tick 3.',
    remainingDoubt: 'How do we make the phone and the checkout screen agree without charging again?',
    codexId: 'ask_the_ledger'
  },
  m1_scan_again_double: {
    id: 'm1_scan_again_double',
    missionId: 'm1_chai_100',
    title: '“Scan Again” Charges Twice',
    claim: 'A fresh order stamp looks like a brand-new purchase, so scanning again makes a second charge.',
    evidence: 'Replay desk: new stamp K17_NEW_2 created charge C10. ₹200 taken for a ₹100 order, and the screen still turned green as if nothing was wrong.',
    remainingDoubt: 'Can we undo that experiment safely?',
    codexId: 'same_name_same_charge'
  },
  m1_rewind_restores: {
    id: 'm1_rewind_restores',
    missionId: 'm1_chai_100',
    title: 'Rewind Restores the Whole Timeline',
    claim: 'Rewinding to a checkpoint puts back the orders, charges, callbacks and the clock. What you saw afterwards is kept, but labelled as a discarded timeline.',
    evidence: 'After the rewind: one charge (C9), the clock back at the checkpoint, and C10 filed as evidence from a timeline that never happened.',
    remainingDoubt: 'So what is the safe way to retry?',
    codexId: null
  },
  m1_same_key_converges: {
    id: 'm1_same_key_converges',
    missionId: 'm1_chai_100',
    title: 'Same Stamp, Same Answer',
    claim: 'Retrying with stamp K17 returns the existing charge C9 instead of making a new one, so both screens catch up with zero duplicate charges.',
    evidence: 'Replay desk: the same-stamp retry returned C9. Phone and checkout screen both say Paid (C9). Charges for O17: 1.',
    remainingDoubt: 'What if the amount changes, or the bank’s automatic payment callback (a “webhook”) arrives twice?',
    codexId: 'same_name_same_charge'
  },
  m1_conflict_409: {
    id: 'm1_conflict_409',
    missionId: 'm1_chai_100',
    title: 'Same Stamp, Different Amount: 409',
    claim: 'Reusing K17 with a different amount gets refused. The bank will not quietly charge more or rewrite the order.',
    evidence: 'Replay desk: K17 with ₹120 returned 409 IDEMPOTENCY_CONFLICT (“that is not the purchase I know”). Charges unchanged.',
    remainingDoubt: 'Who should hear about a conflict like that?',
    codexId: 'same_name_same_charge'
  },
  m1_dupes_and_stale: {
    id: 'm1_dupes_and_stale',
    missionId: 'm1_chai_100',
    title: 'Knocks Twice, Knocks Late',
    claim: 'When the bank’s automatic payment callback (a “webhook”) shows up twice, it is applied once. An old “pending” message never drags a paid order backwards.',
    evidence: 'Callback lab: W1 DELIVERED, then DEDUPLICATED. A stale PENDING was IGNORED_STALE. The order stayed CAPTURED (paid).',
    remainingDoubt: 'Would that still hold if a callback arrived before the retry?',
    codexId: 'once_is_enough'
  },
  m1_no_fake_green: {
    id: 'm1_no_fake_green',
    missionId: 'm1_chai_100',
    title: 'Green Is a Claim',
    claim: 'Painting a screen green without proof from the bank would be inventing payment truth, so the replay desk refuses.',
    evidence: 'Replay desk: “paint it green” rejected. Screens untouched.',
    remainingDoubt: 'And what do we say if the bank cannot be reached at all?',
    codexId: 'ask_the_ledger'
  },
  m2_wan_down_lan_up: {
    id: 'm2_wan_down_lan_up',
    missionId: 'm2_frozen_gates',
    title: 'The Road Is Closed, the Room Is Fine',
    claim: 'The main cable to the outside internet (the WAN) is cut, but the local camp Wi-Fi (the LAN) works fine. So every scan waits 10 seconds for a cloud answer that can never arrive.',
    evidence: 'Gate link check: WAN down, LAN up, cloud timeout 10 s. 120 people queued, and 30 more arriving every minute.',
    remainingDoubt: 'Is the cloud itself broken, or just out of reach from here?',
    codexId: 'broken_road_then_math'
  },
  m2_cloud_healthy: {
    id: 'm2_cloud_healthy',
    missionId: 'm2_frozen_gates',
    title: 'The Cloud Is Fine',
    claim: 'The cloud is healthy. It is the road from the venue to the cloud that is closed.',
    evidence: 'Ira’s pontoon terminal has its own cellular line. It reaches the cloud instantly, whatever the venue cable is doing.',
    remainingDoubt: 'Could the gates check tickets without the cloud at all?',
    codexId: 'broken_road_then_math'
  },
  m2_manifest_cached: {
    id: 'm2_manifest_cached',
    missionId: 'm2_frozen_gates',
    title: 'Tickets Can Be Checked Locally',
    claim: 'The “manifest” is a signed copy of every valid ticket, saved before the cable was cut. Any ticket on it can be verified offline, but tickets bought in the last 14 minutes are not on it yet.',
    evidence: 'Manifest downloaded and signed 14 minutes ago. Verification keys saved on every scanner, so a forged ticket fails on the spot. A shared check-in database is ready on the camp Wi-Fi (LAN).',
    remainingDoubt: 'What happens when two people scan screenshots of the same QR code?',
    codexId: 'offline_by_design'
  },
  m2_replicas_dont_help: {
    id: 'm2_replicas_dont_help',
    missionId: 'm2_frozen_gates',
    title: 'More Replicas, Same Closed Road',
    claim: 'Adding more cloud servers (“replicas”) cannot help while the road to the cloud is cut.',
    evidence: 'Cloud replicas went from 2 to 4. The timeout stayed at 10 s, and the queue crept from 120 to 150.',
    remainingDoubt: 'And what does waving everyone through cost us?',
    codexId: 'broken_road_then_math'
  },
  m2_wave_duplicates: {
    id: 'm2_wave_duplicates',
    missionId: 'm2_frozen_gates',
    title: 'Waving Through Admits Copies',
    claim: 'Skipping the check empties the queue, but it also lets a copied ticket, T-408, in twice.',
    evidence: 'Replay of the wave-through: T-408 turned green at two scanners.',
    remainingDoubt: 'Can we check tickets locally and still get every one exactly right?',
    codexId: 'one_door_one_check'
  },
  m2_atomic_local: {
    id: 'm2_atomic_local',
    missionId: 'm2_frozen_gates',
    title: 'The Store Decides, Atomically',
    claim: 'When every scanner uses one shared check-in database that records a ticket in a single step (“atomic”, with a UNIQUE ticketId rule), two scans of T-408 at once admit one person and turn the twin away.',
    evidence: 'Simultaneous-scan lab: scanner A admitted, scanner B rejected (admitted 1, rejected 1).',
    remainingDoubt: 'What if one lane loses contact with the shared database?',
    codexId: 'one_door_one_check'
  },
  m2_isolated_exception: {
    id: 'm2_isolated_exception',
    missionId: 'm2_frozen_gates',
    title: 'A Cut-Off Lane Cannot Promise Uniqueness',
    claim: 'A lane that cannot reach the shared database cannot know whether a ticket was used elsewhere, so it holds the person for a human check instead of guessing.',
    evidence: 'Cut-off lane scan of T-419: EXCEPTION_HELD. Nobody admitted, and a steward’s exception-desk entry was created.',
    remainingDoubt: 'How many lanes do we need, and how long will the queue take to clear?',
    codexId: 'one_door_one_check'
  },
  m2_lane_math: {
    id: 'm2_lane_math',
    missionId: 'm2_frozen_gates',
    title: 'Drain = Capacity − Arrivals',
    claim: 'Two lanes shrink the queue by 10 a minute and clear 120 people in 12 minutes. A third lane shrinks it by 30 a minute and does it in 4.',
    evidence: '2 lanes × 20 = 40 a minute, minus 30 arriving = 10 net. 3 lanes × 20 = 60, minus 30 = 30 net.',
    remainingDoubt: 'What happens tomorrow, when there is no internet cable at all?',
    codexId: 'broken_road_then_math'
  },
  m3_air_gap_hard: {
    id: 'm3_air_gap_hard',
    missionId: 'm3_offline_stage',
    title: 'The Cable Stays Unplugged',
    claim: 'Tomorrow the lake has no cloud, and in hard mode wishing the cable back in does nothing.',
    evidence: 'Workbench: every attempt to plug in the outside-internet cable (the WAN) or phone home was refused. It stays down.',
    remainingDoubt: 'What does the rig quietly reach for when it boots?',
    codexId: 'offline_by_design'
  },
  m3_boot_dns: {
    id: 'm3_boot_dns',
    missionId: 'm3_offline_stage',
    title: 'Names and Time Are Dependencies',
    claim: 'A cold start with no cloud needs its own battery, its own phone book for names (DNS) and its own clock.',
    evidence: 'Boot trial: cloud DNS left 0 of 7 services running. Battery-only left 3 of 7, with certificates reading “not yet valid”.',
    remainingDoubt: 'What if a tablet sends the same batch twice?',
    codexId: 'offline_by_design'
  },
  m3_import_dedupe: {
    id: 'm3_import_dedupe',
    missionId: 'm3_offline_stage',
    title: 'Receipts for Re-Sent Batches',
    claim: 'A durable outbox plus an importer that keeps a receipt book (site, sequence, fingerprint) applies a re-sent batch only once.',
    evidence: 'Import trial: 3 entries sent twice. Without receipts, 6 were applied. With receipts, 3.',
    remainingDoubt: 'What if the disk fills up, or the backup is stale?',
    codexId: 'offline_by_design'
  },
  m3_disk_budget: {
    id: 'm3_disk_budget',
    missionId: 'm3_offline_stage',
    title: 'Budget the Disk, Replay the Journal',
    claim: 'A disk budget plus a journal kept since the last backup lets a restore replay what happened and match things up, instead of losing events.',
    evidence: 'Restore trial: a stale backup lost 60 events, and an unbounded log filled the disk mid-set. The journaled design lost 0.',
    remainingDoubt: 'How do we take money when there is no bank?',
    codexId: 'offline_by_design'
  },
  m3_money_boundary: {
    id: 'm3_money_boundary',
    missionId: 'm3_offline_stage',
    title: 'Never Fake a Settlement',
    claim: 'Offline sales should be cash or capped prefunded credit. A checkout screen must never print “card approved” for money no bank confirmed.',
    evidence: 'Money trial: the fake approval claimed a bank result that never happened. The capped design kept the risk small and honest.',
    remainingDoubt: 'Who is allowed backstage when nothing can be looked up online?',
    codexId: 'offline_by_design'
  },
  m3_local_identity: {
    id: 'm3_local_identity',
    missionId: 'm3_offline_stage',
    title: 'Trust Roots on the Bench',
    claim: 'Badges and tickets can be checked against trusted keys kept on the bench, with a signed list of cancelled badges (a “revocation list”) travelling in the bundle.',
    evidence: 'Identity trial: cloud login locked the staff out. A shared password worked, but nobody could be revoked.',
    remainingDoubt: 'What if a machine dies and has to be rebuilt?',
    codexId: 'offline_by_design'
  },
  m3_signed_bundles: {
    id: 'm3_signed_bundles',
    missionId: 'm3_offline_stage',
    title: 'Rebuild From the Packing Table',
    claim: 'Preloaded, signed software bundles let a dead machine be rebuilt and verified with no online registry.',
    evidence: 'Rebuild trial: pulling images on boot failed. Preloaded signed bundles rebuilt the machine in 18 minutes.',
    remainingDoubt: 'Does the whole rig survive all six trials together?',
    codexId: 'offline_by_design'
  }
};

const ASK_ANYTHING = {
  leela: 'Ask me what any word means. I would rather explain it twice than watch you nod politely once.',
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
    position: { x: -3.2, z: 6.8 },
    facingYaw: 0.55,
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
    greeting: 'Welcome to the lane! Chai is hot, kokum is cold, and my checkout screen is having a small existential moment. Cash, cards, and complicated feelings accepted.',
    askAnything: ASK_ANYTHING.leela,
    specialtySummary: 'Runs the chai & kokum stall. She sees what the customer’s phone says, what her checkout screen says, and what an honest sentence sounds like at the counter.',
    blindSpotHint: 'Leela can read both screens, but she cannot see the bank’s records, so she cannot tell whether the money actually moved.',
    topics: [
      {
        id: 'whats_on_the_screens',
        label: 'Wait, if the phone says Pending, did the money actually leave?',
        response: 'Honestly? Nobody knows yet. “Pending” only means “I sent the request and nobody has answered”. It is not a yes and not a no. The phone says Pending, my checkout screen says Awaiting confirmation, and I am holding two hot glasses and a smile.',
        unlocksNotebookId: 'm1_pending_screens'
      },
      {
        id: 'cash_instead',
        label: 'Why not just take cash and move on?',
        response: 'Because if the card payment did go through, I would be charging someone twice for one pair of chai. A guess in my own favour is still a guess. I would rather find out what really happened than be wrong with a smile.'
      },
      {
        id: 'what_to_tell_customers',
        label: 'What do you actually say to a customer while this is stuck?',
        requiresNotebookId: 'm1_processor_has_c9',
        response: '“Your payment went through; our screen just has not heard yet.” That I can say with a straight face. “Please try again” I cannot, because that is how a regular becomes an ex-regular. Say what you know, and only that.'
      },
      {
        id: 'when_the_phone_stays_silent',
        label: 'What if the bank never answers at all?',
        requiresNotebookId: 'm1_reply_lost',
        response: 'Then I say, “I do not know yet, and I will know by five o’clock”, and I write that time on the cup. An honest maybe with a deadline beats a confident wrong answer every single time.'
      }
    ],
    evidenceReactions: {
      m1_scan_again_double: { response: 'Two hundred rupees for two chai is a fine day. Two hundred for one chai is how a stall loses a regular. Good thing you tried it on a copy of the world and not on my customer.' },
      m1_same_key_converges: { response: 'That is the first time all day both screens agree with each other. I may cry into the kokum.' }
    }
  },
  {
    id: 'kabir',
    name: 'Kabir',
    role: 'Best Friend & On-Call Engineer',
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
    greeting: 'Kabir. I keep the radio alive and Mira’s soundcheck honest. Bro, just scan again, honestly, it usually works out. Then again, I have been wrong about that before.',
    askAnything: ASK_ANYTHING.kabir,
    specialtySummary: 'Your best friend, and the site’s on-call engineer (an “SRE”: the person who gets the 2 a.m. call when things break). Great with retries in general, and he brings the confident opinions.',
    blindSpotHint: 'Kabir assumes that trying the same thing again is harmless. He has not checked what this checkout does with a second scan.',
    topics: [
      {
        id: 'why_scan_again',
        label: 'Why is scanning again so risky? You sounded so sure.',
        response: 'The checkout cannot tell “the customer tapped twice by accident” from “two separate purchases”. If the first try quietly worked, the second one is a second charge. I assumed it would politely say “already paid”. I have not actually checked.'
      },
      {
        id: 'replay_desk_tip',
        label: 'How can we test your idea without hurting anyone?',
        response: 'The replay desk in the Control Tent. Save a checkpoint first, like saving a game before the boss fight. Then we can try my terrible idea for real, and rewind if it goes sideways.'
      },
      {
        id: 'the_key_idea',
        label: 'So what stops a second charge? What is this “key” thing?',
        requiresNotebookId: 'm1_scan_again_double',
        response: 'It is a unique order stamp. The long name is “idempotency key”, but all it tells the bank is “same purchase, don’t charge twice”. Same stamp, and the bank recognises it and hands back its earlier answer. New stamp, brand-new purchase. I made us a new one, so I owe you a chai.',
        unlocksCodexId: 'same_name_same_charge'
      },
      {
        id: 'webhooks_are_news',
        label: 'How does the bank tell us what happened, without us asking?',
        requiresNotebookId: 'm1_same_key_converges',
        response: 'It sends an automatic payment callback, techy name “webhook”. Picture the bank knocking on our door with news. Doors get knocked twice, and old knocks sometimes arrive late. So we remember which knocks we answered, and a late “pending” never undoes a “paid”.',
        unlocksCodexId: 'once_is_enough'
      }
    ],
    evidenceReactions: {
      m1_processor_has_c9: { response: 'Wait, it already charged?! And I told you to scan again. Okay. That is two chai I owe you now.' },
      m1_rewind_restores: { response: 'Rewind is my favourite button in the building. Better than the one that dispenses chai, and I take chai seriously.' }
    }
  },
  {
    id: 'ira',
    name: 'Ira',
    role: 'Finance & Payments Lead',
    badge: 'PAYMENTS',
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
    greeting: 'Ira, finance, pontoon. I match receipts against the bank’s own records over a lake, which is as peaceful as accounting gets. My terminal has its own cellular line, so it can see the outside world even when the venue cannot.',
    askAnything: ASK_ANYTHING.ira,
    specialtySummary: 'Owns payments and the bank’s official payment record, called the “ledger”. Sees what the money actually did, not what the screens believe.',
    blindSpotHint: 'Ira sees the bank’s charges and payouts, but not the checkout screen or the scanners, so she cannot tell you what customers were shown.',
    topics: [
      {
        id: 'ledger_vs_phone',
        label: 'Why trust the bank’s record over the phone?',
        response: 'The phone knows what it was told. The bank’s official payment record, the “ledger”, knows what actually happened. When they disagree, the ledger wins, and the job is to make the phone catch up. Never the other way round.'
      },
      {
        id: 'refund_is_not_undo',
        label: 'If someone gets charged twice, can’t we just refund it?',
        requiresNotebookId: 'm1_scan_again_double',
        response: 'A refund is not an undo button. It is a second movement of money, with its own delay and its own paperwork. Cleaning up a duplicate is always messier than never making one, which is why we love order stamps.'
      },
      {
        id: 'reconcile_ritual',
        label: 'What does it actually mean to “reconcile”?',
        requiresNotebookId: 'm1_processor_has_c9',
        response: 'Fancy word, simple job. You ask the source of truth what really happened, using the order stamp as your lookup, and then you make everything else match it. No new charge, no guessing. Quiet, boring, beautiful.',
        unlocksCodexId: 'ask_the_ledger'
      },
      {
        id: 'cellular_check',
        label: 'If the venue internet is down, how is your terminal still showing green?',
        requiresNotebookId: 'm2_wan_down_lan_up',
        response: 'Different road. The venue’s internet runs through the cable on the ridge, which is cut. My terminal has its own cellular line, a separate way out, and it reaches the cloud instantly. So the cloud is fine; the road is broken. Yes, I tried turning it off and on first. Habit.',
        unlocksNotebookId: 'm2_cloud_healthy'
      }
    ],
    evidenceReactions: {
      m1_conflict_409: { response: 'A 409 is the bank saying “that is not the purchase I know under that stamp”. It is protecting the customer, and me.' },
      m1_no_fake_green: { response: 'Painting it green is how accountants end up with hobbies like “forensics”. I would much rather read the bank’s record.' }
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
    greeting: 'Dev, North Gate. Four lanes, one internet cable over the ridge, and 120 people who have been told “verifying…” for ten minutes. The encore waits for no queue.',
    askAnything: ASK_ANYTHING.dev,
    specialtySummary: 'Runs the entry lanes. Knows throughput, queues, and what a frozen scanner feels like from behind the rope.',
    blindSpotHint: 'Dev knows the scanners hang but not why, and the pressure is making “just wave them through” sound reasonable.',
    topics: [
      {
        id: 'whats_frozen',
        label: 'Why are the scanners frozen? What exactly is stuck?',
        response: 'Every scan phones the cloud and waits ten seconds for an answer. The main cable to the outside internet, the WAN, is cut. Our local camp Wi-Fi, the LAN, is fine, so the room works but the road is closed. Meanwhile thirty more people join the queue every minute.',
        unlocksNotebookId: 'm2_wan_down_lan_up'
      },
      {
        id: 'just_wave_them_in',
        label: 'Can’t we just wave everyone through? What’s the harm?',
        response: 'I am one nod away from doing exactly that, so please talk me out of it or sign off. Fast is great. But a “yes” that nobody checked is not an entry system, it is an open door. Fast and wrong is a different headline.'
      },
      {
        id: 'copied_tickets',
        label: 'Do people really copy tickets?',
        requiresNotebookId: 'm2_wave_duplicates',
        response: 'A screenshot of a QR code costs nothing, and T-408 showed up in two photos on two phones. The fix is one shared check-in database on the camp Wi-Fi. The first scan marks the ticket used, and the second person gets turned away.'
      },
      {
        id: 'exception_desk',
        label: 'What happens if a lane gets cut off from that shared database?',
        requiresNotebookId: 'm2_atomic_local',
        response: 'Then it cannot know what the other lanes just did, so it must not guess. It holds the person politely and sends them to the exception desk, where a human checks. Slower, yes. But two minutes of waiting beats a copied ticket walking in.',
        unlocksNotebookId: 'm2_isolated_exception'
      },
      {
        id: 'lane_arithmetic',
        label: 'How many lanes do we actually need? Can we do the math?',
        requiresNotebookId: 'm2_isolated_exception',
        response: 'Each lane clears twenty people a minute, and thirty new ones arrive every minute. The line only shrinks by whatever is left after the arrivals. You do the subtraction. I just hold the rope.',
        unlocksCodexId: 'broken_road_then_math'
      }
    ],
    evidenceReactions: {
      m2_cloud_healthy: { response: 'So the cloud is fine and we are locked out of our own house. Cheerful news with a terrible vibe.' },
      m2_manifest_cached: { response: 'So every scanner carries a signed copy of every ticket sold up to fourteen minutes ago. Anyone who bought in the last fourteen minutes is not on it yet, so a steward checks them by hand. I can live with that.' },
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
    specialtySummary: 'The headliner. She cares what the audience feels, which makes her the one stakeholder who needs honest answers more than clever ones.',
    blindSpotHint: 'Mira does not know the machinery, but she knows exactly what the show cannot survive.',
    topics: [
      {
        id: 'what_the_stage_needs',
        label: 'What does a concert actually need from the internet?',
        response: 'Backing tracks, lighting cues, a merch checkout and the wristband gate. If any one of them waits on “the cloud”, the song waits too, and my songs are terrible at waiting.'
      },
      {
        id: 'four_note_phrase',
        label: 'What was that four-note phrase on the radio?',
        response: 'Four notes, with a bend on the third. I wrote it in a car park and it has no name yet. If you hear it again, it means the second set is going well.'
      },
      {
        id: 'tomorrow_no_cloud',
        label: 'Can a whole concert really run with zero cloud?',
        requiresNotebookId: 'm2_lane_math',
        response: 'That is tomorrow’s problem. There will be no internet at all, because the lake has opinions. Can my stage run a whole day without asking a server farm for permission? Maya’s workbench is where you find out.'
      },
      {
        id: 'honest_not_perfect',
        label: 'How perfect does tomorrow’s show have to be?',
        requiresNotebookId: 'm3_air_gap_hard',
        response: 'Not perfect. Honest. If the checkout cannot take cards, say “cash only”. Never print a receipt for money that does not exist. I can play through almost anything, except a lie.'
      }
    ],
    evidenceReactions: {
      m1_same_key_converges: { response: 'I heard a ding from the bazaar. Is that the sound of a system finally agreeing with itself?' },
      m3_money_boundary: { response: '“Cash or capped credit.” A sentence a guitarist can understand and an accountant can defend.' }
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
    specialtySummary: 'Keeps the venue network and the no-cloud workbench running. Thinks in names, time, trust and disk space.',
    blindSpotHint: 'Maya assumes everything on her bench is truly offline-ready, and does not know how the checkout or the gates will treat it.',
    topics: [
      {
        id: 'three_ways_to_fail',
        label: 'Why do offline setups break so easily?',
        response: 'Three ways, usually. They cannot find things, because the names are gone. They cannot trust things, because the clock and the keys are gone. Or they cannot remember things, because the disk is full. Ask me about any of the three.'
      },
      {
        id: 'dns_and_time',
        label: 'Why would names and the clock matter just to boot up?',
        requiresNotebookId: 'm3_air_gap_hard',
        response: 'DNS is the phone book that turns names into addresses. NTP is the wall clock everybody agrees on. Both normally live in the cloud. Keep a copy on the bench, or your services wake up in 1970 with no idea who anybody is.',
        unlocksNotebookId: 'm3_boot_dns'
      },
      {
        id: 'journals_and_receipts',
        label: 'What happens if a tablet sends the same batch twice?',
        requiresNotebookId: 'm3_boot_dns',
        response: 'Every cable swap would quietly double your sales. So the importer keeps a receipt book: which site, which sequence number, plus a fingerprint of the batch. Seen it before? Skip it.'
      },
      {
        id: 'bundles_not_downloads',
        label: 'Why bring signed bundles instead of just downloading things?',
        requiresNotebookId: 'm3_import_dedupe',
        response: 'A signed bundle says who built it and proves nobody changed it, and it is already on the packing table before you need it. A download only works when the internet does, which is exactly what we will not have.',
        unlocksCodexId: 'offline_by_design'
      }
    ],
    evidenceReactions: {
      m3_disk_budget: { response: 'A disk budget is just deciding how many pages are in the notebook. Nobody likes the last page, but it is better to know where it is.' },
      m2_manifest_cached: { response: 'A signed copy of every valid ticket, plus the keys to check it saved on each scanner. That is the offline-first dream, and it was sitting there all along.' }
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
    summary: 'Order O17: ₹100 of chai. The customer’s phone says one thing, Leela’s checkout screen says another, and a hand-painted sign reads: “Cash, cards, and complicated feelings accepted.” So did the money actually move?',
    telemetryLines: [
      'order O17 ............ ₹100.00 INR',
      'customer phone ....... Pending',
      'checkout screen ...... Awaiting confirmation',
      'bank record .......... HIDDEN until someone looks'
    ],
    inspectActions: [
      {
        id: 'read_phone_and_till',
        label: 'Read the phone and the checkout screen',
        missionId: 'm1_chai_100',
        simCommands: [{ method: 'investigate', args: ['screens'] }],
        unlocksNotebookId: 'm1_pending_screens',
        resultTitle: 'Two Screens, One Shrug',
        resultBody: 'The phone says Pending and the checkout screen says Awaiting confirmation. Neither knows whether the money moved. Both are still waiting for an answer that has not arrived.'
      }
    ]
  },
  {
    id: 'replay_desk',
    name: 'Control Tent Request Log & Replay Desk',
    kind: 'replay_console',
    zoneId: 'control_tent',
    position: { x: -2.8, z: -23.5 },
    markerColor: '#a78bfa',
    promptLabel: 'Open the replay desk',
    summary: 'Here is what the phone actually sent: request A1, stamped with order code K17. Test risky ideas on a safe copy of the world, rewind when they go wrong, and replay the bank’s automatic payment callbacks (“webhooks”).',
    telemetryLines: [
      'request A1 ........... order stamp K17, ₹100, reply LOST at tick 3',
      'checkpoints .......... save one before any experiment',
      'callback W1 .......... due tick 15 (a duplicate W1 is due tick 21)'
    ],
    inspectActions: [
      {
        id: 'read_request_journal',
        label: 'Check what the phone sent vs. what the server got back',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_pending_screens',
        simCommands: [{ method: 'investigate', args: ['journal'] }],
        unlocksNotebookId: 'm1_reply_lost',
        resultTitle: 'Payment Request Went Out — Confirmation Dropped!',
        resultBody: 'The customer’s phone sent ₹100 with unique Order ID K17, and then the network dropped the reply before it reached the phone or checkout screen. We haven’t received the confirmation yet — so we still need to check the bank directly!',
        codeSnippet: 'A1  PAY_REQUEST  order=O17  orderId=K17  ₹100  reply=DROPPED'
      },
      {
        id: 'retry_same_key',
        label: 'Refetch payment status using the same Order ID (K17)',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_processor_has_c9',
        simCommands: [{ method: 'retryPurchase', args: [{ mode: 'same_key' }] }],
        unlocksNotebookId: 'm1_same_key_converges',
        unlocksCodexId: 'same_name_same_charge',
        resultTitle: 'Both Screens Synced — Charged Only Once!',
        resultBody: 'Our service re-checked Order ID K17 with the bank. Because K17 matches the earlier payment (C9), the bank returned the existing receipt instead of charging again! Both screens now show Paid (C9) for ₹100.',
        codeSnippet: 'REFETCH  orderId=K17  →  200 OK (already paid: C9, ₹100 · NO second charge!)'
      },
      {
        id: 'save_checkpoint',
        label: 'Save a checkpoint before experimenting',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_processor_has_c9',
        simCommands: [{ method: 'saveCheckpoint', args: ['before_retry'] }],
        resultTitle: 'Checkpoint Saved',
        resultBody: 'Anything you experiment with from here can be rewound cleanly, like saving your game before testing a risky idea.'
      },
      {
        id: 'try_scan_again',
        label: 'What if we just ask the customer to pay again? (New Order ID)',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_processor_has_c9',
        simCommands: [{ method: 'retryPurchase', args: [{ mode: 'new_key' }] }],
        unlocksNotebookId: 'm1_scan_again_double',
        resultTitle: 'Ouch — ₹200 Charged for ₹100 of Chai!',
        resultBody: 'Without reusing Order ID K17, the bank treated the retry as a brand-new order and charged a second ₹100 (C10)! Hit Rewind below to undo this timeline and use the same Order ID instead.'
      },
      {
        id: 'rewind_the_experiment',
        label: 'Rewind timeline to undo the double charge',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_scan_again_double',
        simCommands: [{ method: 'rewind', args: ['before_retry'] }],
        unlocksNotebookId: 'm1_rewind_restores',
        resultTitle: 'Timeline Restored',
        resultBody: 'Back to one single ₹100 charge! Now refetch using the same Order ID (K17) so both screens update cleanly.'
      },
      {
        id: 'try_changed_amount',
        label: 'Deep Dive: What if someone reuses Order ID K17 for ₹120?',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_same_key_converges',
        simCommands: [{ method: 'retryPurchase', args: [{ mode: 'same_key', amountPaise: 12000 }] }],
        unlocksNotebookId: 'm1_conflict_409',
        resultTitle: '409 Conflict: Order ID Guards Against Mismatches',
        resultBody: 'Order ID K17 is locked to ₹100. Asking for ₹120 under the same ID gets cleanly rejected (HTTP 409) instead of silently changing the charge.'
      },
      {
        id: 'replay_webhooks',
        label: 'Replay callback W1 twice, then an old “Pending”',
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
        resultBody: 'The first W1 is applied, the second is spotted as a duplicate, and the stale Pending is ignored, because a paid order never moves backwards.'
      },
      {
        id: 'try_painting_green',
        label: 'Try painting the screen green anyway',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_same_key_converges',
        simCommands: [{ method: 'paintScreenGreenOnly', args: [] }],
        unlocksNotebookId: 'm1_no_fake_green',
        resultTitle: 'Refused',
        resultBody: 'Painting a screen green without proof from the bank would be inventing payment truth, so the desk will not do it.'
      }
    ]
  },
  {
    id: 'pontoon_ledger',
    name: 'Ira’s Pontoon Payment Records & Cellular Terminal',
    kind: 'ledger_terminal',
    zoneId: 'pontoon',
    position: { x: -22.2, z: -9.8 },
    markerColor: '#38bdf8',
    promptLabel: 'Read the bank’s payment record',
    summary: 'The bank’s official payment record (the “ledger”) shows what really happened to the money. This terminal also has its own cellular line, so it can check the cloud even when the venue internet is down.',
    telemetryLines: [
      'charge C9 ............ O17, ₹100, order stamp K17, tick 3',
      'terminal link ........ cellular (separate from the venue internet)'
    ],
    inspectActions: [
      {
        id: 'read_processor_receipt',
        label: 'Look up order stamp K17 at the bank',
        missionId: 'm1_chai_100',
        requiresNotebookId: 'm1_reply_lost',
        simCommands: [{ method: 'investigate', args: ['processor'] }],
        unlocksNotebookId: 'm1_processor_has_c9',
        unlocksCodexId: 'ask_the_ledger',
        resultTitle: 'The Bank Already Has C9',
        resultBody: 'Charge C9 (the bank’s word is “capture”): ₹100, order stamp K17, recorded at tick 3. The money moved. Only the news got lost.',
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
        resultBody: 'Over cellular, the cloud answers instantly. The service is healthy. It is the venue’s road to it that is closed.'
      }
    ]
  },
  {
    id: 'gate_scanners',
    name: 'North Gate Scanner Lanes & Ridge Internet Tower',
    kind: 'scanner_lanes',
    zoneId: 'north_gate',
    position: { x: 22.0, z: -10.0 },
    markerColor: '#fb7185',
    promptLabel: 'Inspect the scanner lanes',
    summary: 'The main cable to the outside internet (WAN) is cut, but the local camp Wi-Fi (LAN) still works. Can the gates check tickets without the cloud, stop screenshots of one QR code getting two people in, and clear 120 people fast enough?',
    telemetryLines: [
      'queue ................ 120 waiting, 30 arriving per minute',
      'internet (WAN) ....... DOWN',
      'camp Wi-Fi (LAN) ..... UP',
      'cloud timeout ........ 10 s',
      'lane speed ........... 20 people per lane per minute (4 lanes available)'
    ],
    inspectActions: [
      {
        id: 'read_gate_link',
        label: 'Check the gate’s connections',
        missionId: 'm2_frozen_gates',
        simCommands: [{ method: 'investigate', args: ['network'] }],
        unlocksNotebookId: 'm2_wan_down_lan_up',
        resultTitle: 'The Road Is Closed, the Room Is Fine',
        resultBody: 'The main cable to the outside internet (WAN) is down, but the local camp Wi-Fi (LAN) is fine. Every scan waits ten seconds for a cloud answer that cannot arrive.'
      },
      {
        id: 'read_signed_manifest',
        label: 'Read the signed ticket list (manifest) the scanners carry',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_cloud_healthy',
        simCommands: [{ method: 'investigate', args: ['manifest'] }, { method: 'investigate', args: ['standby_store'] }],
        unlocksNotebookId: 'm2_manifest_cached',
        resultTitle: 'Tickets Can Be Checked Locally',
        resultBody: 'The scanners carry a “manifest”: a signed copy of every valid ticket, downloaded 14 minutes ago, with saved keys on each scanner to prove it is genuine. Tickets sold before the cable was cut can be checked offline. Tickets bought in the last 14 minutes are not on it yet, so a steward double-checks those. A shared check-in database on the camp Wi-Fi stops two people using screenshots of the same QR code.'
      },
      {
        id: 'save_gate_checkpoint',
        label: 'Optional: save a checkpoint so you can undo experiments',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{ method: 'saveCheckpoint', args: ['before_live_tests'] }],
        resultTitle: 'Checkpoint Saved',
        resultBody: 'You can rewind the gate tests, so bad ideas get tried on a copy and never on the real gate.'
      },
      {
        id: 'add_cloud_replicas',
        label: 'Test: What if we add more cloud servers (replicas)?',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{ method: 'tryAction', args: ['add_cloud_replicas'] }],
        unlocksNotebookId: 'm2_replicas_dont_help',
        unlocksCodexId: 'broken_road_then_math',
        resultTitle: 'More Replicas, Same Closed Road',
        resultBody: 'The timeout is still ten seconds, the cable is still cut, and the queue grew from 120 to 150 while you tried. More servers cannot fix a closed road.'
      },
      {
        id: 'wave_everyone_through',
        label: 'Test: What if we just wave everyone through without checking?',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{ method: 'tryAction', args: ['wave_everyone_through'] }],
        unlocksNotebookId: 'm2_wave_duplicates',
        resultTitle: 'The Copy Walks In Twice',
        resultBody: 'The queue empties, but copied ticket T-408 turns green at two scanners. Nobody actually checked anything.'
      },
      {
        id: 'race_without_lock',
        label: 'Test: What if two friends scan the same screenshot at two lanes at once, with no shared check-in database?',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{ method: 'simulateConcurrentScan', args: ['T-401', { useAtomicLocalStore: false }] }],
        resultTitle: 'Check, Then Write, Then Oops',
        resultBody: 'Each scanner looked, saw “unused”, and only then wrote it down. By then it was too late: both admitted the same ticket.'
      },
      {
        id: 'rewind_gate_tests',
        label: 'Optional: undo the experiments (rewind to your checkpoint)',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{ method: 'rewind', args: ['before_live_tests'] }],
        resultTitle: 'Clean Gate Again',
        resultBody: 'The queue and the entry records are back to how they were at your checkpoint.'
      },
      {
        id: 'race_with_atomic_store',
        label: 'Test: Same two-friends screenshot scan, but now with the shared camp check-in database',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{ method: 'simulateConcurrentScan', args: ['T-408', { useAtomicLocalStore: true }] }],
        unlocksNotebookId: 'm2_atomic_local',
        unlocksCodexId: 'one_door_one_check',
        resultTitle: 'The Store Decides',
        resultBody: 'Scanner A admits T-408. Scanner B bumps into the database’s one-ticket-one-entry rule (UNIQUE ticketId) and is turned away. Two screenshots of one QR code, one person inside.'
      },
      {
        id: 'race_isolated_lane',
        label: 'Test: What if one lane loses contact with the shared check-in database?',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{ method: 'simulateConcurrentScan', args: ['T-419', { isolatedLane: true, useAtomicLocalStore: true }] }],
        unlocksNotebookId: 'm2_isolated_exception',
        resultTitle: 'Held for a Human',
        resultBody: 'A cut-off lane cannot know whether T-419 was already used elsewhere, so it holds the scan for the exception desk instead of promising something it cannot prove.'
      },
      {
        id: 'configure_two_lanes',
        label: 'Switch scanners to the local ticket list + shared check-in database and open two lanes',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_manifest_cached',
        simCommands: [{
          method: 'configureGatePolicy',
          args: [{ cutoffPolicy: 'manifest_plus_exception_queue', useAtomicLocalStore: true, activeLanes: 2, clearingEstimateMinutes: 12 }]
        }],
        unlocksNotebookId: 'm2_lane_math',
        resultTitle: 'Drain = Capacity − Arrivals',
        resultBody: 'Two lanes check 40 people a minute while 30 arrive, so the line shrinks by 10 a minute and 120 people clear in 12 minutes. A third lane would do it in 4.'
      },
      {
        id: 'drain_the_queue',
        label: 'Run the gate for twelve minutes',
        missionId: 'm2_frozen_gates',
        requiresNotebookId: 'm2_lane_math',
        simCommands: [{ method: 'wait', args: [{ minutes: 12 }] }],
        resultTitle: 'Queue Cleared',
        resultBody: 'Every ticket was checked on the spot against the signed ticket list. Not one person needed the cloud.'
      }
    ]
  },
  {
    id: 'packing_table',
    name: 'No-Cloud Stage Workbench & Packing Table',
    kind: 'workbench',
    zoneId: 'control_tent',
    position: { x: 3.8, z: -23.5 },
    markerColor: '#2dd4bf',
    promptLabel: 'Open the no-cloud workbench',
    summary: 'Tomorrow the stage has no internet at all. Pack a design for it, then see what breaks: three surprise failures and three design checks. Can a whole show run on what fits on this table?',
    telemetryLines: [
      'internet cable ....... PHYSICALLY UNPLUGGED (hard mode)',
      'surprise failures .... cold start with no DNS, same batch sent twice, stale backup / full disk',
      'design checks ........ taking money, who gets backstage, rebuilding a dead machine'
    ],
    inspectActions: [
      {
        id: 'try_plug_in_wan',
        label: 'Try plugging the internet cable back in',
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
        resultBody: 'Every choice here quietly reaches for the cloud, the way most of us build by habit. Run the trials to see which ones break.'
      },
      {
        id: 'trial_boot_without_dns',
        label: 'Drill: cold-boot everything with no internet name lookup (DNS) or clock',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_air_gap_hard',
        simCommands: [{ method: 'runFaultTrial', args: ['boot_without_dns'] }],
        unlocksNotebookId: 'm3_boot_dns',
        resultTitle: 'Names and Time Are Dependencies',
        resultBody: 'With cloud DNS, no service can find its peers. With only a battery, certificates look “not yet valid”. Bring your own phone book (DNS) and a local clock.'
      },
      {
        id: 'trial_duplicate_batch_import',
        label: 'Drill: the same batch of sales is synced twice',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_boot_dns',
        simCommands: [{ method: 'runFaultTrial', args: ['duplicate_batch_import'] }],
        unlocksNotebookId: 'm3_import_dedupe',
        resultTitle: 'Receipts for Re-Sent Batches',
        resultBody: 'Three entries sent twice were applied six times. A durable outbox plus an importer that keeps a receipt book (site, sequence, fingerprint) applies them just three.'
      },
      {
        id: 'trial_stale_backup_or_full_disk',
        label: 'Drill: restore from an old backup, or the disk fills up',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_boot_dns',
        simCommands: [{ method: 'runFaultTrial', args: ['stale_backup_or_full_disk'] }],
        unlocksNotebookId: 'm3_disk_budget',
        resultTitle: 'Budget the Disk, Replay the Journal',
        resultBody: 'Restoring an old backup lost 60 events. Set a disk budget, replay the journal written since the last backup, then match everything up.'
      },
      {
        id: 'trial_offline_money_boundary',
        label: 'Drill: take payments when there is no bank',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_boot_dns',
        simCommands: [{ method: 'runFaultTrial', args: ['offline_money_boundary'] }],
        unlocksNotebookId: 'm3_money_boundary',
        resultTitle: 'Never Fake a Settlement',
        resultBody: 'Offline, take cash or capped prefunded credit. A checkout screen that prints “card approved” with no bank behind it is lying.'
      },
      {
        id: 'trial_offline_identity',
        label: 'Drill: check staff passes with no internet',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_boot_dns',
        simCommands: [{ method: 'runFaultTrial', args: ['offline_identity'] }],
        unlocksNotebookId: 'm3_local_identity',
        resultTitle: 'Trust Roots on the Bench',
        resultBody: 'Check badges against trusted keys kept on the bench, and carry a signed list of cancelled badges (a “revocation list”) in the bundle.'
      },
      {
        id: 'trial_offline_rebuild',
        label: 'Drill: swap in a replacement machine',
        missionId: 'm3_offline_stage',
        requiresNotebookId: 'm3_boot_dns',
        simCommands: [{ method: 'runFaultTrial', args: ['offline_rebuild'] }],
        unlocksNotebookId: 'm3_signed_bundles',
        resultTitle: 'Rebuild From the Packing Table',
        resultBody: 'Pulling software from the cloud on boot cannot work without the internet. Preloaded, signed bundles let you rebuild a machine straight from the table.'
      },
      {
        id: 'final_rehearsal',
        label: 'Final rehearsal with the no-cloud stage design',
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
        resultBody: 'All six trials pass with the cable unplugged. Tomorrow’s stage depends on the lake, the battery and the bench.'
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
        location: 'Pulling into Monsoon Lake · Stepping out of the car',
        lines: [
          { speaker: 'narrator', text: 'The car eases over the rain-washed crest and glides past vintage street lamps into the lakeside turnout. Below, stage lights wake up across Monsoon Lake — gold, teal, and violet doubled in the rippling dark water.' },
          { speaker: 'narrator', text: 'You kill the headlights, push open the door, and step onto the warm stone path as the car radio crossfades into the real live band echoing off the mountains.' },
          { speaker: 'kabir', text: 'Welcome to Monsoon Lake! Four engineers, one hillside stage, street-art walls still wet from this afternoon, and a very large amount of other people’s weekend.' }
        ]
      },
      {
        id: 'meet_kabir_bazaar',
        time: '00:06',
        location: 'Walking into the Lantern Bazaar & Art Promenade',
        lines: [
          { speaker: 'narrator', text: 'You walk past terracotta flower pots, painted mural walls, and swaying silk lanterns until Kabir waves you over beneath the gallery sculpture.' },
          { speaker: 'kabir', text: 'Leela’s chai stall is straight ahead, under the hand-painted sign. Grab two glasses before soundcheck wraps up. Everything in the Control Tent is humming along nicely, which, in my experience, is when it picks its moment.' }
        ]
      },
      {
        id: 'mira_greets',
        time: '00:07',
        location: 'The Lakeside Stage & Control Tent',
        lines: [
          { speaker: 'mira', text: 'First set is for you. Second set depends on your uptime.' },
          { speaker: 'narrator', text: 'Mira lifts her guitar beneath the glowing stage canopy and bends the four-note phrase across the water. Back in the bazaar, a payment terminal starts to beep.' }
        ]
      }
    ]
  },
  chai_cliffhanger: {
    id: 'chai_cliffhanger',
    title: 'Pending',
    trigger: { type: 'station', stationId: 'chai_stall', missionId: 'm1_chai_100', when: 'O17 shows Pending on the phone and Awaiting confirmation on the checkout screen' },
    skippable: true,
    beats: [
      {
        id: 'screens_stuck',
        time: '00:00',
        location: 'Leela’s chai stall',
        lines: [
          { speaker: 'leela', text: 'A hundred rupees, two glasses, and a customer holding a phone that says Pending. My checkout screen says Awaiting confirmation. Two screens, both politely waiting for the other one to speak first.' },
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
          { id: 'hold_on', label: 'Hold on. Let’s look before we touch anything.', reply: { speaker: 'leela', text: 'Thank you. My stall has had enough excitement for one monsoon.' } },
          { id: 'scan_in_sandbox', label: 'Maybe, but let’s test it on a copy first, at the replay desk.', reply: { speaker: 'kabir', text: 'Fair. Try the terrible idea somewhere it cannot hurt anyone. Control Tent, replay desk. I will bring the chai.' } }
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
          { speaker: 'narrator', text: 'She hands over two hot glasses. The phone says Paid (C9). So does the checkout screen. For the first time all evening, the screens and the world agree.' }
        ]
      },
      {
        id: 'next_song',
        time: '00:03',
        location: 'The lakeside stage',
        lines: [
          { speaker: 'narrator', text: 'Across the water, Mira starts the next song. The four-note phrase has found a bassline and a drummer, and it is starting to sound like it belongs to something.' },
          { speaker: 'dev', text: 'North Gate to anyone with a laptop. The scanners just froze, and a hundred and twenty people are staring at me. Is anyone listening?' }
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
          { speaker: 'narrator', text: 'The last people file through lane three with the lanterns lighting their way. Every ticket was checked on the spot, and one copied ticket was sent, very politely, to a steward.' }
        ]
      },
      {
        id: 'sunrise_handoff',
        time: '00:05',
        location: 'The Control Tent, sunrise',
        lines: [
          { speaker: 'narrator', text: 'Sunrise turns the lake pink, then silver. The ridge’s internet cable is still cut, and nobody minds.' },
          { speaker: 'mira', text: 'Tomorrow there is no cloud at all. Maya has set up a workbench. Come and see whether my stage can run on whatever fits on a packing table.' }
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
          { speaker: 'narrator', text: 'The little receipt printer on the stall’s local network hums and prints: four chai, ₹200, paid in cash. No bank involved, and nothing pretending to be anything else.' }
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
            'Which screen in your own system says “done” before the source of truth does?',
            'What would your system do if its network vanished for a day?',
            'Who would you tell, and what would you say, if you could not be sure?'
          ]
        }
      }
    ]
  }
};

const m1Steps = [
  { id: 'see_the_pending', doneWhenNotebookId: 'm1_pending_screens', whisper: 'Step 1 — What went wrong? Check the customer’s phone and Leela’s checkout screen at ☕ Chai Bazaar.', targetEntityId: 'chai_stall', targetZoneId: 'bazaar' },
  { id: 'read_the_journal', doneWhenNotebookId: 'm1_reply_lost', whisper: 'Step 2 — No reply came back! Walk to ⚡ Control Tent to check what the phone sent vs. what the server received.', targetEntityId: 'replay_desk', targetZoneId: 'control_tent' },
  { id: 'ask_the_processor', doneWhenNotebookId: 'm1_processor_has_c9', whisper: 'Step 3 — Our server missed the confirmation! Walk to 🌊 Lake Pontoon to check the bank’s official payment record.', targetEntityId: 'pontoon_ledger', targetZoneId: 'pontoon' },
  { id: 'retry_same_key', doneWhenNotebookId: 'm1_same_key_converges', whisper: 'Step 4 — The bank already took ₹100! Back at ⚡ Control Tent, refetch payment status for Order ID K17 so both screens match without double-charging.', targetEntityId: 'replay_desk', targetZoneId: 'control_tent' }
];

const m2Steps = [
  { id: 'read_the_gate_link', doneWhenNotebookId: 'm2_wan_down_lan_up', whisper: 'Step 1 — Check why the ticket gate froze: inspect the North Gate network panel (is the internet cable cut, or is camp Wi-Fi down?).', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'check_the_cloud', doneWhenNotebookId: 'm2_cloud_healthy', whisper: 'Step 2 — Ask Ira at 🌊 Lake Pontoon to check the cloud ticket server over mobile data — is the cloud down, or just our cable?', targetEntityId: 'pontoon_ledger', targetZoneId: 'pontoon' },
  { id: 'read_the_manifest', doneWhenNotebookId: 'm2_manifest_cached', whisper: 'Step 3 — The cloud is fine, our internet cable is cut! Back at 🎟️ Ticket Gate, check our local backup ticket list so scanners stop waiting on the dead internet.', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' },
  { id: 'do_the_math', doneWhenNotebookId: 'm2_lane_math', whisper: 'Step 4 — Switch scanners to the local ticket list + shared camp check-in database, open enough lanes for 120 fans, and clear the line!', targetEntityId: 'gate_scanners', targetZoneId: 'north_gate' }
];

const m3Steps = [
  { id: 'unplug', doneWhenNotebookId: 'm3_air_gap_hard', whisper: 'Step 1 — Tomorrow’s concert has zero outside internet. At ⚡ Control Tent workbench, confirm the internet cable stays unplugged.', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'boot_trial', doneWhenNotebookId: 'm3_boot_dns', whisper: 'Step 2 — Pick a realistic offline concert setup on the packing table (local power, pre-loaded software, honest cash/prepaid payments) and test cold boot!', targetEntityId: 'packing_table', targetZoneId: 'control_tent' },
  { id: 'money_trial', doneWhenNotebookId: 'm3_money_boundary', whisper: 'Step 3 — Run the remaining offline drills (duplicate sync, full disk, offline payments, staff passes, machine swap) so tomorrow’s concert survives completely offline!', targetEntityId: 'packing_table', targetZoneId: 'control_tent' }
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
    objective: 'Make the phone and the checkout screen agree on a ₹100 order without charging the customer twice.',
    briefing: 'A ₹100 chai order is stuck on Pending. Kabir says to scan again. The phone’s first request got no reply at tick 3, and nobody knows whether the money moved.',
    winCondition: 'Exactly one charge for O17, the order marked paid, and both the phone and the checkout screen showing Paid (C9). If the bank cannot be reached, an honest “unresolved” with a follow-up time is also a valid ending.',
    honestEndings: ['HONEST_UNRESOLVED'],
    requiredNotebookIds: ['m1_pending_screens', 'm1_reply_lost', 'm1_processor_has_c9', 'm1_scan_again_double', 'm1_rewind_restores', 'm1_same_key_converges'],
    bonusNotebookIds: ['m1_conflict_409', 'm1_dupes_and_stale', 'm1_no_fake_green'],
    codexIds: ['same_name_same_charge', 'ask_the_ledger', 'once_is_enough'],
    steps: m1Steps,
    concludeWhisper: 'The screens should agree now. Go tell Leela before the chai goes cold.',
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
    briefing: 'The main cable to the outside internet (WAN) is cut, so the gate scanners wait ten seconds for a cloud that cannot answer, even though the local camp Wi-Fi (LAN) is fine. A hundred and twenty people are queued and thirty more arrive every minute.',
    winCondition: 'Switch to the signed ticket list (manifest) with an exception desk for unclear scans, use a shared check-in database and at least two lanes, then run the gate until the queue is empty.',
    honestEndings: [],
    requiredNotebookIds: ['m2_wan_down_lan_up', 'm2_cloud_healthy', 'm2_manifest_cached', 'm2_lane_math'],
    bonusNotebookIds: ['m2_replicas_dont_help', 'm2_wave_duplicates', 'm2_atomic_local', 'm2_isolated_exception'],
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
    objective: 'Design a packing-table stage that survives a whole day with the internet cable physically unplugged.',
    briefing: 'Tomorrow there is no internet at all. Lay out the stage design and test it against six things that can go wrong: a cold start with no name lookup (DNS), the same batch arriving twice, a stale backup or full disk, taking money with no bank, who is allowed backstage, and rebuilding a dead machine.',
    winCondition: 'All six trials pass with the cable still unplugged. Never pretend a bank settled something offline.',
    honestEndings: [],
    requiredNotebookIds: ['m3_air_gap_hard', 'm3_boot_dns', 'm3_import_dedupe', 'm3_disk_budget', 'm3_money_boundary', 'm3_local_identity', 'm3_signed_bundles'],
    bonusNotebookIds: [],
    codexIds: ['offline_by_design'],
    steps: m3Steps,
    concludeWhisper: 'Finish any drills left (staff passes, machine swap), then run the final rehearsal with a design that passes every trial.',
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
        'Kabir (radio): Before you touch anything, ask where the truth lives. The phone and the checkout screen are only reporting.',
        'Kabir (radio): Save a checkpoint before you test my “scan again” idea. I would like to be wrong somewhere reversible.'
      ],
      m2_frozen_gates: [
        'Kabir (radio): Two different questions: is the cloud down, or is the road to it down? Ira’s terminal can answer the first.',
        'Kabir (radio): Count lanes, not hopes. Twenty per lane per minute, thirty arriving.'
      ],
      m3_offline_stage: [
        'Kabir (radio): List everything the stage reaches for while booting. Then cross each one out.',
        'Kabir (radio): If the checkout cannot reach a bank, it must not sound like it did.'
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
      { x: 3.0, z: 6.0, zoneId: 'bazaar', dwellSeconds: 8, activityLabel: 'Re-hanging a lantern', commsLine: 'Rani: A lantern just went out. Maybe the checkout screen only needs turning off and on?', isPartialLead: true },
      { x: -8.0, z: 1.0, zoneId: 'bazaar', dwellSeconds: 9, activityLabel: 'Petting Nimbus', commsLine: 'Rani: Nimbus has been asleep through the whole payment mystery. I envy him.', isPartialLead: false },
      { x: 6.0, z: 2.0, zoneId: 'bazaar', dwellSeconds: 8, activityLabel: 'Chatting with Leela', commsLine: 'Rani: Leela says the customer is still waiting politely. Maybe pressing Pay a second time would unstick it?', isPartialLead: true }
    ],
    talkLines: [
      'Rani: I only see the lanterns and the customers. I cannot see behind the checkout screen.',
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
      { x: 20.0, z: -6.0, zoneId: 'north_gate', dwellSeconds: 10, activityLabel: 'Watching the gate', commsLine: 'Ollie: The gate looks frozen. Maybe a bigger server would help?', isPartialLead: true },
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
    summary: 'Shows every character & terminal name from anywhere across Monsoon Lake (full-range radar labels).',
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
    { tag: 'retry_intuition', pattern: /retry|retries|scan again|same key|new key|order stamp|same stamp|idempoten|dedup/i, focus: 'what makes a retry safe' },
    { tag: 'checkpoint_intuition', pattern: /checkpoint|rewind|rollback|replay|sandbox|safe(ly)? test/i, focus: 'safe experimentation and rollback' }
  ],
  ira: [
    { tag: 'ledger_intuition', pattern: /ledger|reconcil|source of truth|processor|capture|settle|bank.s (official |own )?(payment )?record/i, focus: 'trusting the bank’s record over the screen' },
    { tag: 'duplicate_event_intuition', pattern: /webhook|callback|duplicate|stale|out of order|event id|conflict|409/i, focus: 'duplicate and out-of-order events' }
  ],
  dev: [
    { tag: 'fault_isolation_intuition', pattern: /\bwan\b|\blan\b|uplink|timeout|healthy|isolate|which (road|link)|outside internet|camp wi-?fi/i, focus: 'isolating which link is broken' },
    { tag: 'capacity_intuition', pattern: /lane|queue|capacity|throughput|drain|arrival|per minute|clear(ing)?/i, focus: 'queue and capacity arithmetic' },
    { tag: 'uniqueness_intuition', pattern: /unique|atomic|race|concurrent|copied ticket|screenshot|exception|partition|manifest|guest list|signature|check-?in database/i, focus: 'enforcing a ticket is used once' }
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
    ? [0, 'Retried without checking the request log or the bank’s record first.']
    : tracedFirst && !fabricated
      ? [2, 'Read the request log or the bank’s payment record before acting, and never painted a screen green.']
      : [1, 'Found the evidence, but only after acting or after trying to fabricate a result.'];

  const keyedRetry = one.won === true && ['same_key', 'reconcile_status'].includes(one.convergedBy) && !one.doubleCharged;
  const atomicPart = two.policyApplied === true && two.atomicStore === true && two.isolatedExceptionSeen === true;
  const guarantees = keyedRetry && atomicPart
    ? [2, 'Used the order stamp (or a lookup at the bank) for the retry, and relied on one shared check-in database with an exception desk instead of promising a ticket could never be used twice everywhere.']
    : keyedRetry || atomicPart
      ? [1, keyedRetry ? 'Retried with the same order stamp, but the gate’s one-ticket-one-entry story is incomplete.' : 'Made each ticket usable once with a shared check-in database, but the payment retry was not settled by stamp or bank lookup.']
      : [0, 'Neither the retry nor the gate relied on a precise guarantee.'];

  const m1Recovered = one.outcome === 'WON' || one.outcome === 'HONEST_UNRESOLVED';
  const m3Recovered = passedFaults.includes('stale_backup_or_full_disk');
  const recovery = m1Recovered && m3Recovered
    ? [2, 'Recovered the order honestly and designed a restore that loses nothing.']
    : m1Recovered || m3Recovered
      ? [1, m1Recovered ? 'Recovered the order, but the restore design was not proven.' : 'The restore design holds, but the lost-reply order was not recovered.']
      : [0, 'No failure was recovered cleanly.'];

  const offline = passedFaults.length >= 6
    ? [2, 'All six offline trials pass with the internet cable unplugged.']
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
    match: /idempoten|key\s*k17|same key|new key|order stamp|same stamp|scan again|conflict|409/i,
    designer: 'In UX terms: an idempotency key is a unique ticket stub attached to one checkout click so retrying after a loading spinner never books the user twice.',
    finance: 'In Finance terms: an idempotency key is a unique voucher reference on a bank transfer — re-sending the exact voucher lets the bank return the existing receipt instead of posting a second debit.',
    musician: 'In Studio terms: think of an idempotency key like a take stamp on a multitrack loop — if a signal replays by accident, the desk recognises the stamp instead of overdubbing a second loud track on top.',
    pm: 'Plain English: an “idempotency key” is a unique order stamp. Sending the same stamp twice tells the payment system “this is the same purchase, don’t charge again.”'
  },
  {
    match: /timeout|reply.*lost|pending|awaiting|webhook|callback/i,
    designer: 'In UX terms: “Pending” is an honest loading state — hiding uncertainty behind a fake green checkmark breaks trust if the real bank ledger says otherwise.',
    finance: 'In Finance terms: a lost confirmation is like a wire sent before the statement arrives — silence never proves cancellation; you check the settlement ledger before issuing another payment.',
    musician: 'In Soundcheck terms: a timeout is like your in-ear monitor cutting out mid-chord — the amp onstage may still be playing loud and clear; check the stage before hitting the chord again.',
    pm: 'Plain English: a “webhook” is an automatic payment callback the bank sends later, and a “timeout” just means the confirmation got lost on the way back, not that the payment failed.'
  },
  {
    match: /\bwan\b|\blan\b|uplink|manifest|guest list|atomic|check-?in database|scanner|copied ticket|lane/i,
    designer: 'In UX terms: the festival Wi-Fi inside the park still works (LAN), only the road to the outside internet (WAN) broke — so gates need an honest local check and a friendly human exception lane.',
    finance: 'In Risk terms: a signed manifest proves a ticket was issued legitimately, while one shared local register prevents double-redemption — and any disconnected lane goes to manual exception review.',
    musician: 'In Live-Show terms: your local stage mixer (LAN) is fine, only the livestream upload cable (WAN) snapped — run the show from the local soundboard and keep one shared setlist so nobody plays the same cue twice.',
    pm: 'Plain English: the WAN is the main cable to the outside internet and the LAN is the local camp Wi-Fi. A “manifest” is a signed copy of every valid ticket saved before the cable was cut, and the shared check-in database makes sure each ticket gets stamped only once.'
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
