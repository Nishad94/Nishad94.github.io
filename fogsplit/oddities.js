// FOGSPLIT — Live Tappable 3D City Oddities Renderer, Picker & Field Note Card UI
import * as THREE from 'three';
import { lonLatToWorld } from './pune/geo.js';
import {
  ODDITIES_BY_MAP,
  isRosterBackedOddity,
  stepCatRubEncounter,
  createJournalState,
  recordDiscovery,
  recordReaction,
  getMapJournalSummary,
  pickNextNudge
} from './oddities-data.js';

const WORLD_SPAN = 14;
const GRID_SIZE = 1024;
const STYLE_ID = 'fogsplit-oddities-style';

const KIND_LABELS = Object.freeze({
  'police-chase': 'LIVE PURSUIT',
  'cat-rub': 'STREET CAT',
  quirk: 'CITY QUIRK'
});

const CARD_CSS = `
.oddity-card {
  position: fixed;
  z-index: 46;
  left: 14px;
  bottom: calc(var(--dock-height, 78px) + max(18px, env(safe-area-inset-bottom)));
  width: min(370px, calc(100vw - 28px));
  border-radius: 16px;
  padding: 14px 15px 13px;
  color: var(--text, #f3f7ff);
  background: var(--glass-strong, rgba(10, 18, 32, 0.94));
  border: 1px solid rgba(34, 227, 184, 0.42);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(247, 201, 72, 0.14) inset;
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  font-family: var(--font-sans, "Inter", "Segoe UI", system-ui, sans-serif);
  animation: oddity-pop 0.18s ease-out;
}
.oddity-card[hidden] { display: none; }
@keyframes oddity-pop {
  from { opacity: 0; transform: translateY(8px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.oddity-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.oddity-icon {
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 11px;
  display: grid;
  place-items: center;
  font-size: 20px;
  background: linear-gradient(135deg, rgba(34, 227, 184, 0.2), rgba(247, 201, 72, 0.22));
  border: 1px solid rgba(247, 201, 72, 0.35);
}
.oddity-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.oddity-kicker {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
  padding: 2px 7px;
  border-radius: 999px;
  color: #05222a;
  background: var(--mint, #22e3b8);
}
.oddity-kicker[data-kind="police-chase"] {
  background: var(--gold, #f7c948);
  color: #1f1402;
}
.oddity-kicker[data-kind="cat-rub"] {
  background: linear-gradient(90deg, #f7c948, #fb923c);
  color: #211002;
}
.oddity-badge {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  padding: 2px 7px;
  border-radius: 999px;
  color: var(--gold, #f7c948);
  background: rgba(247, 201, 72, 0.14);
  border: 1px solid rgba(247, 201, 72, 0.3);
}
.oddity-close {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 9px;
  border: 1px solid rgba(148, 178, 218, 0.25);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text, #f3f7ff);
  font-size: 14px;
  cursor: pointer;
}
.oddity-close:hover {
  border-color: var(--mint, #22e3b8);
  color: var(--mint, #22e3b8);
}
.oddity-title {
  margin: 0 0 2px;
  font-size: 16px;
  font-weight: 800;
  line-height: 1.25;
  color: var(--text, #f3f7ff);
}
.oddity-headline {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--mint, #22e3b8);
}
.oddity-story {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.45;
  color: #d7e3f5;
  user-select: text;
}
.oddity-reactions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.oddity-react-btn {
  font: 600 12px/1.2 var(--font-sans, system-ui, sans-serif);
  padding: 6px 10px;
  border-radius: 999px;
  border: 1px solid rgba(148, 178, 218, 0.28);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text, #f3f7ff);
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease, transform 0.12s ease;
}
.oddity-react-btn:hover {
  border-color: var(--gold, #f7c948);
  background: rgba(247, 201, 72, 0.14);
}
.oddity-react-btn.is-active {
  border-color: var(--mint, #22e3b8);
  background: rgba(34, 227, 184, 0.18);
  color: var(--mint, #22e3b8);
}
.oddity-reply {
  margin: 0 0 9px;
  padding: 8px 10px;
  border-radius: 10px;
  border-left: 3px solid var(--gold, #f7c948);
  background: rgba(247, 201, 72, 0.09);
  font-size: 12.5px;
  line-height: 1.4;
  color: #f8ecd0;
}
.oddity-reply[hidden] { display: none; }
.oddity-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(148, 178, 218, 0.14);
}
.oddity-talk-btn {
  font: 700 12px/1.2 var(--font-sans, system-ui, sans-serif);
  padding: 6px 11px;
  border-radius: 9px;
  border: 0;
  background: linear-gradient(135deg, #22e3b8, #38bdf8);
  color: #05222a;
  cursor: pointer;
}
.oddity-talk-btn[hidden] { display: none; }
.oddity-progress {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  color: var(--text-soft, #9cb0cc);
}
.oddity-next-btn {
  font: 600 11.5px/1.2 var(--font-mono, ui-monospace, monospace);
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid rgba(34, 227, 184, 0.34);
  background: rgba(34, 227, 184, 0.08);
  color: var(--mint, #22e3b8);
  cursor: pointer;
}
@media (max-width: 640px) {
  .oddity-card {
    left: 8px;
    right: 8px;
    width: auto;
    bottom: calc(var(--dock-height, 78px) + 10px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .oddity-card { animation: none; }
}
`;

function ensureCardStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CARD_CSS;
  document.head.appendChild(style);
}

function oddityBaseWorld(oddity) {
  if (oddity.mapId === 'pune' && typeof oddity.lon === 'number' && typeof oddity.lat === 'number') {
    return lonLatToWorld(oddity.lon, oddity.lat);
  }
  const gx = oddity.gridPos?.gx ?? 512;
  const gy = oddity.gridPos?.gy ?? 512;
  return {
    x: (gx / GRID_SIZE - 0.5) * WORLD_SPAN,
    z: (gy / GRID_SIZE - 0.5) * WORLD_SPAN
  };
}

function makeTrackedBuilders(disposables) {
  const track = obj => {
    disposables.push(obj);
    return obj;
  };
  const geo = g => track(g);
  const mat = opts => track(new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.08, ...opts }));
  const basicMat = opts => track(new THREE.MeshBasicMaterial(opts));
  const mesh = (g, m, pos = null, rot = null) => {
    const out = new THREE.Mesh(g, m);
    if (pos) out.position.set(pos[0], pos[1], pos[2]);
    if (rot) out.rotation.set(rot[0], rot[1], rot[2]);
    return out;
  };
  return { geo, mat, basicMat, mesh };
}

// --- Procedural 3D Builders (unit diorama scale ~0.18-0.32 units) ---

function buildRunnerFigure(B, { torsoColor, pantsColor, headColor = '#d49a6e', hatColor, hatStyle = 'beanie', lootGold = false }) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mTorso = B.mat({ color: torsoColor });
  const mPants = B.mat({ color: pantsColor });
  const mSkin = B.mat({ color: headColor });
  const mHat = B.mat({ color: hatColor });

  const torso = B.mesh(B.geo(new THREE.CylinderGeometry(0.032, 0.028, 0.095, 8)), mTorso, [0, 0.135, 0]);
  const head = B.mesh(B.geo(new THREE.SphereGeometry(0.028, 10, 8)), mSkin, [0, 0.205, 0]);
  body.add(torso, head);

  if (hatStyle === 'cap') {
    const crown = B.mesh(B.geo(new THREE.CylinderGeometry(0.03, 0.028, 0.018, 10)), mHat, [0, 0.226, 0]);
    const brim = B.mesh(B.geo(new THREE.BoxGeometry(0.036, 0.006, 0.026)), mHat, [0, 0.22, 0.022]);
    body.add(crown, brim);
  } else {
    const beanie = B.mesh(B.geo(new THREE.SphereGeometry(0.03, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58)), mHat, [0, 0.214, -0.003]);
    body.add(beanie);
  }

  const legGeo = B.geo(new THREE.BoxGeometry(0.019, 0.082, 0.022));
  const armGeo = B.geo(new THREE.BoxGeometry(0.015, 0.07, 0.016));
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.015, 0.088, 0);
  leftLeg.add(B.mesh(legGeo, mPants, [0, -0.04, 0]));
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.015, 0.088, 0);
  rightLeg.add(B.mesh(legGeo, mPants, [0, -0.04, 0]));

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.038, 0.168, 0);
  leftArm.add(B.mesh(armGeo, mTorso, [0, -0.03, 0]));
  const rightArm = new THREE.Group();
  rightArm.position.set(0.038, 0.168, 0);
  rightArm.add(B.mesh(armGeo, mTorso, [0, -0.03, 0]));
  body.add(leftLeg, rightLeg, leftArm, rightArm);

  if (lootGold) {
    const mGold = B.mat({ color: '#f7c948', emissive: '#b45309', emissiveIntensity: 0.6, roughness: 0.35, metalness: 0.45 });
    const satchel = B.mesh(B.geo(new THREE.BoxGeometry(0.048, 0.044, 0.036)), mGold, [0.036, 0.125, -0.018], [0, 0.2, -0.25]);
    body.add(satchel);
  }

  return { root, body, leftLeg, rightLeg, leftArm, rightArm };
}

function buildFootChase(B, mapId) {
  const group = new THREE.Group();
  const isPune = mapId === 'pune';
  const thief = buildRunnerFigure(B, {
    torsoColor: '#262d3d',
    pantsColor: '#131720',
    hatColor: '#111827',
    hatStyle: 'beanie',
    lootGold: true
  });
  const officer = buildRunnerFigure(B, {
    torsoColor: isPune ? '#c2a069' : '#1d4ed8',
    pantsColor: isPune ? '#8f7144' : '#0f172a',
    hatColor: isPune ? '#785a32' : '#1e3a8a',
    hatStyle: 'cap',
    lootGold: false
  });

  const mRed = B.mat({ color: '#ff2d55', emissive: '#ff2d55', emissiveIntensity: 1.5, roughness: 0.2 });
  const mBlue = B.mat({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.5, roughness: 0.2 });
  const pipGeo = B.geo(new THREE.SphereGeometry(0.015, 8, 6));
  const pipRed = B.mesh(pipGeo, mRed, [-0.018, 0.28, 0]);
  const pipBlue = B.mesh(pipGeo, mBlue, [0.018, 0.28, 0]);
  officer.root.add(pipRed, pipBlue);

  group.add(thief.root, officer.root);
  return { group, thief, officer, mRed, mBlue };
}

function buildBikeActor(B, { bodyColor, riderColor, isPolice = false }) {
  const root = new THREE.Group();
  const lean = new THREE.Group();
  root.add(lean);

  const mBody = B.mat({ color: bodyColor, roughness: 0.38, metalness: 0.35 });
  const mWheel = B.mat({ color: '#111827', roughness: 0.85 });
  const mRider = B.mat({ color: riderColor });
  const mHelmet = B.mat({ color: isPolice ? '#f8fafc' : '#1f2937', roughness: 0.3 });
  const mHeadlight = B.mat({ color: '#fef08a', emissive: '#facc15', emissiveIntensity: 1.1 });

  const wheelGeo = B.geo(new THREE.CylinderGeometry(0.038, 0.038, 0.022, 10));
  wheelGeo.rotateZ(Math.PI / 2);
  lean.add(
    B.mesh(wheelGeo, mWheel, [0, 0.038, 0.088]),
    B.mesh(wheelGeo, mWheel, [0, 0.038, -0.088]),
    B.mesh(B.geo(new THREE.BoxGeometry(0.056, 0.052, 0.19)), mBody, [0, 0.078, 0]),
    B.mesh(B.geo(new THREE.BoxGeometry(0.09, 0.012, 0.016)), mWheel, [0, 0.135, 0.068]),
    B.mesh(B.geo(new THREE.SphereGeometry(0.014, 8, 6)), mHeadlight, [0, 0.105, 0.102]),
    B.mesh(B.geo(new THREE.CylinderGeometry(0.028, 0.03, 0.085, 8)), mRider, [0, 0.145, -0.015], [0.35, 0, 0]),
    B.mesh(B.geo(new THREE.SphereGeometry(0.03, 10, 8)), mHelmet, [0, 0.205, 0.01])
  );

  let mRed = null;
  let mBlue = null;
  if (isPolice) {
    mRed = B.mat({ color: '#ff2d55', emissive: '#ff2d55', emissiveIntensity: 1.8, roughness: 0.2 });
    mBlue = B.mat({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.8, roughness: 0.2 });
    const ledGeo = B.geo(new THREE.SphereGeometry(0.017, 8, 6));
    lean.add(
      B.mesh(ledGeo, mRed, [-0.032, 0.16, -0.09]),
      B.mesh(ledGeo, mBlue, [0.032, 0.16, -0.09])
    );
  }
  return { root, lean, mRed, mBlue };
}

function buildBikeChase(B, mapId) {
  const group = new THREE.Group();
  const thief = buildBikeActor(B, { bodyColor: '#fb7185', riderColor: '#1f2937', isPolice: false });
  const officer = buildBikeActor(B, {
    bodyColor: '#f8fafc',
    riderColor: mapId === 'pune' ? '#b8945e' : '#1d4ed8',
    isPolice: true
  });
  group.add(thief.root, officer.root);
  return { group, thief, officer, mRed: officer.mRed, mBlue: officer.mBlue };
}

function buildCarActor(B, { isPolice = false }) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mWheel = B.mat({ color: '#111827', roughness: 0.85 });
  const mGlass = B.mat({ color: '#0f172a', roughness: 0.18, metalness: 0.65 });
  const mHeadlight = B.mat({ color: '#fef9c3', emissive: '#facc15', emissiveIntensity: 1.2 });
  const mTail = B.mat({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.9 });

  const wheelGeo = B.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 10));
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.072, 0.092], [0.072, 0.092], [-0.072, -0.092], [0.072, -0.092]]) {
    body.add(B.mesh(wheelGeo, mWheel, [wx, 0.032, wz]));
  }

  let mRed = null;
  let mBlue = null;
  if (isPolice) {
    const mBlack = B.mat({ color: '#111827', roughness: 0.35, metalness: 0.4 });
    const mWhite = B.mat({ color: '#f8fafc', roughness: 0.35, metalness: 0.25 });
    body.add(
      B.mesh(B.geo(new THREE.BoxGeometry(0.145, 0.056, 0.31)), mBlack, [0, 0.064, 0]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.149, 0.044, 0.13)), mWhite, [0, 0.068, 0]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.125, 0.048, 0.145)), mWhite, [0, 0.114, -0.01]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.129, 0.034, 0.125)), mGlass, [0, 0.112, -0.01])
    );
    mRed = B.mat({ color: '#ff2d55', emissive: '#ff2d55', emissiveIntensity: 2.0, roughness: 0.15 });
    mBlue = B.mat({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 2.0, roughness: 0.15 });
    const barGeo = B.geo(new THREE.BoxGeometry(0.048, 0.022, 0.028));
    body.add(
      B.mesh(barGeo, mRed, [-0.028, 0.148, -0.005]),
      B.mesh(barGeo, mBlue, [0.028, 0.148, -0.005])
    );
  } else {
    const mCrimson = B.mat({ color: '#ef4444', roughness: 0.28, metalness: 0.45 });
    body.add(
      B.mesh(B.geo(new THREE.BoxGeometry(0.145, 0.05, 0.305)), mCrimson, [0, 0.06, 0]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.118, 0.042, 0.13)), mGlass, [0, 0.102, -0.015]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.138, 0.012, 0.024)), mCrimson, [0, 0.098, -0.138])
    );
  }

  const lampGeo = B.geo(new THREE.BoxGeometry(0.026, 0.014, 0.01));
  body.add(
    B.mesh(lampGeo, mHeadlight, [-0.046, 0.068, 0.155]),
    B.mesh(lampGeo, mHeadlight, [0.046, 0.068, 0.155]),
    B.mesh(lampGeo, mTail, [-0.046, 0.068, -0.155]),
    B.mesh(lampGeo, mTail, [0.046, 0.068, -0.155])
  );

  return { root, body, mRed, mBlue };
}

function buildCarChase(B) {
  const group = new THREE.Group();
  const thief = buildCarActor(B, { isPolice: false });
  const officer = buildCarActor(B, { isPolice: true });
  group.add(thief.root, officer.root);
  return { group, thief, officer, mRed: officer.mRed, mBlue: officer.mBlue };
}

function buildCatRub(B, oddity, { rosterBacked = false } = {}) {
  const group = new THREE.Group();
  let cat = null;
  let tailPivot = null;
  let paws = [];

  if (!rosterBacked) {
    cat = new THREE.Group();
    group.add(cat);

    const isCalico = oddity.id === 'pune-cat-toffee' || oddity.id === 'sf-cat-bodega';
    const mFur = B.mat({ color: isCalico ? '#e59a54' : '#d6a46c', roughness: 0.85 });
    const mCream = B.mat({ color: '#fbf4e4', roughness: 0.88 });
    const mPatch = B.mat({ color: isCalico ? '#29201c' : '#8a5a32', roughness: 0.88 });
    const mNose = B.mat({ color: '#f472b6', roughness: 0.6 });

    const body = B.mesh(B.geo(new THREE.CapsuleGeometry(0.038, 0.078, 5, 10)), mFur, [0, 0.062, 0], [Math.PI / 2, 0, 0]);
    const chest = B.mesh(B.geo(new THREE.SphereGeometry(0.033, 8, 8)), mCream, [0, 0.056, 0.036]);
    const patch = B.mesh(B.geo(new THREE.SphereGeometry(0.036, 8, 8)), mPatch, [0.012, 0.075, -0.012]);
    const head = B.mesh(B.geo(new THREE.SphereGeometry(0.036, 10, 8)), mFur, [0, 0.098, 0.072]);
    const nose = B.mesh(B.geo(new THREE.SphereGeometry(0.008, 6, 6)), mNose, [0, 0.094, 0.106]);

    const earGeo = B.geo(new THREE.ConeGeometry(0.014, 0.028, 4));
    const earL = B.mesh(earGeo, mPatch, [-0.021, 0.132, 0.072], [0, 0, 0.18]);
    const earR = B.mesh(earGeo, mFur, [0.021, 0.132, 0.072], [0, 0, -0.18]);

    const pawGeo = B.geo(new THREE.CylinderGeometry(0.01, 0.01, 0.044, 6));
    paws = [
      B.mesh(pawGeo, mCream, [-0.022, 0.022, 0.042]),
      B.mesh(pawGeo, mCream, [0.022, 0.022, 0.042]),
      B.mesh(pawGeo, mCream, [-0.022, 0.022, -0.042]),
      B.mesh(pawGeo, mCream, [0.022, 0.022, -0.042])
    ];

    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.078, -0.068);
    const tailShaft = B.mesh(B.geo(new THREE.CylinderGeometry(0.008, 0.011, 0.092, 6)), mPatch, [0, 0.042, -0.012], [-0.35, 0, 0]);
    const tailTip = B.mesh(B.geo(new THREE.SphereGeometry(0.011, 6, 6)), mCream, [0, 0.088, -0.028]);
    tailPivot.add(tailShaft, tailTip);

    cat.add(body, chest, patch, head, nose, earL, earR, tailPivot, ...paws);
  }

  // Floating warm-gold *purr* motes
  const mPurr = B.mat({ color: '#f7c948', emissive: '#f59e0b', emissiveIntensity: 1.5, roughness: 0.2 });
  const moteGeo = B.geo(new THREE.OctahedronGeometry(0.014, 0));
  const purrMotes = [];
  for (let i = 0; i < 3; i++) {
    const mote = B.mesh(moteGeo, mPurr, [0, 0.16 + i * 0.04, 0]);
    group.add(mote);
    purrMotes.push(mote);
  }

  return { group, cat, tailPivot, paws, purrMotes, rosterBacked };
}

function buildQuirk(B, oddity) {
  const group = new THREE.Group();
  const type = oddity.quirkType || 'sax';

  if (type === 'peacock') {
    const mBlue = B.mat({ color: '#1d4ed8', emissive: '#1e3a8a', emissiveIntensity: 0.35, roughness: 0.35 });
    const mTeal = B.mat({ color: '#14b8a6', emissive: '#0d9488', emissiveIntensity: 0.45, roughness: 0.3 });
    const mGold = B.mat({ color: '#f7c948', emissive: '#d97706', emissiveIntensity: 0.9, roughness: 0.25 });
    const body = B.mesh(B.geo(new THREE.SphereGeometry(0.052, 10, 8)), mBlue, [0, 0.09, 0.02]);
    const neck = B.mesh(B.geo(new THREE.CylinderGeometry(0.016, 0.022, 0.095, 8)), mBlue, [0, 0.155, 0.052], [0.22, 0, 0]);
    const head = B.mesh(B.geo(new THREE.SphereGeometry(0.022, 8, 8)), mBlue, [0, 0.205, 0.068]);
    const crest = B.mesh(B.geo(new THREE.ConeGeometry(0.014, 0.028, 5)), mGold, [0, 0.23, 0.064]);
    const fan = new THREE.Group();
    fan.position.set(0, 0.105, -0.028);
    const featherGeo = B.geo(new THREE.BoxGeometry(0.036, 0.17, 0.008));
    const eyeGeo = B.geo(new THREE.SphereGeometry(0.014, 6, 6));
    for (let i = -3; i <= 3; i++) {
      const blade = new THREE.Group();
      blade.rotation.z = i * 0.26;
      blade.add(
        B.mesh(featherGeo, mTeal, [0, 0.085, 0]),
        B.mesh(eyeGeo, mGold, [0, 0.155, 0.008])
      );
      fan.add(blade);
    }
    group.add(body, neck, head, crest, fan);
    return { group, type, animPart: fan };
  }

  if (type === 'dhol-tasha') {
    const mKurta = B.mat({ color: '#f8fafc', roughness: 0.8 });
    const mSaffron = B.mat({ color: '#f97316', emissive: '#c2410c', emissiveIntensity: 0.45, roughness: 0.5 });
    const mDrum = B.mat({ color: '#d97706', roughness: 0.5, metalness: 0.25 });
    const mHead = B.mat({ color: '#b87a53' });
    const drummers = [];
    for (let i = 0; i < 3; i++) {
      const ang = (i - 1) * 0.9;
      const d = new THREE.Group();
      d.position.set(Math.sin(ang) * 0.11, 0, Math.cos(ang) * 0.06);
      d.add(
        B.mesh(B.geo(new THREE.CylinderGeometry(0.028, 0.034, 0.14, 8)), mKurta, [0, 0.09, 0]),
        B.mesh(B.geo(new THREE.SphereGeometry(0.025, 8, 8)), mHead, [0, 0.185, 0]),
        B.mesh(B.geo(new THREE.CylinderGeometry(0.032, 0.028, 0.028, 8)), mSaffron, [0, 0.21, 0]),
        B.mesh(B.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.075, 10)), mDrum, [0, 0.105, 0.042], [0, 0, Math.PI / 2])
      );
      group.add(d);
      drummers.push(d);
    }
    const pulseMat = B.basicMat({ color: '#f7c948', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    const pulseRing = B.mesh(B.geo(new THREE.RingGeometry(0.14, 0.175, 24)), pulseMat, [0, 0.02, 0], [-Math.PI / 2, 0, 0]);
    group.add(pulseRing);
    return { group, type, drummers, pulseRing, pulseMat };
  }

  if (type === 'chai-rickshaw') {
    const mYellow = B.mat({ color: '#facc15', roughness: 0.45 });
    const mBlack = B.mat({ color: '#18181b', roughness: 0.65 });
    const mWood = B.mat({ color: '#92400e', roughness: 0.85 });
    const mBrass = B.mat({ color: '#f59e0b', metalness: 0.7, roughness: 0.25 });
    const mSteam = B.mat({ color: '#e2e8f0', emissive: '#cbd5e1', emissiveIntensity: 0.4, transparent: true, opacity: 0.65 });

    const auto = new THREE.Group();
    auto.position.set(-0.075, 0, 0);
    auto.add(
      B.mesh(B.geo(new THREE.BoxGeometry(0.115, 0.062, 0.19)), mYellow, [0, 0.055, 0]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.112, 0.078, 0.145)), mBlack, [0, 0.125, -0.015]),
      B.mesh(B.geo(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 8)), mBlack, [0, 0.024, 0.078], [0, 0, Math.PI / 2]),
      B.mesh(B.geo(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 8)), mBlack, [-0.058, 0.024, -0.062], [0, 0, Math.PI / 2]),
      B.mesh(B.geo(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 8)), mBlack, [0.058, 0.024, -0.062], [0, 0, Math.PI / 2])
    );

    const stall = new THREE.Group();
    stall.position.set(0.095, 0, 0.01);
    stall.add(
      B.mesh(B.geo(new THREE.BoxGeometry(0.11, 0.095, 0.08)), mWood, [0, 0.048, 0]),
      B.mesh(B.geo(new THREE.CylinderGeometry(0.022, 0.026, 0.042, 8)), mBrass, [0, 0.115, 0])
    );

    const steamPuffs = [];
    const puffGeo = B.geo(new THREE.SphereGeometry(0.016, 6, 6));
    for (let i = 0; i < 3; i++) {
      const puff = B.mesh(puffGeo, mSteam, [0.095, 0.15 + i * 0.04, 0.01]);
      group.add(puff);
      steamPuffs.push(puff);
    }
    group.add(auto, stall);
    return { group, type, auto, steamPuffs };
  }

  if (type === 'sea-lion') {
    const mDeck = B.mat({ color: '#78502e', roughness: 0.9 });
    const mSeal = B.mat({ color: '#6b4c3b', roughness: 0.6 });
    const deck = B.mesh(B.geo(new THREE.CylinderGeometry(0.13, 0.135, 0.045, 10)), mDeck, [0, 0.022, 0]);
    const seal = new THREE.Group();
    seal.position.set(0, 0.048, 0);
    seal.add(
      B.mesh(B.geo(new THREE.CapsuleGeometry(0.042, 0.09, 5, 8)), mSeal, [0, 0.042, 0], [Math.PI / 2.4, 0, 0]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.032, 8, 8)), mSeal, [0, 0.11, 0.056]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.095, 0.012, 0.045)), mSeal, [0, 0.025, 0.025])
    );
    group.add(deck, seal);
    return { group, type, animPart: seal };
  }

  if (type === 'suitcase') {
    const mCase = B.mat({ color: '#14b8a6', roughness: 0.3, metalness: 0.25 });
    const mChrome = B.mat({ color: '#e2e8f0', roughness: 0.2, metalness: 0.8 });
    const mWheel = B.mat({ color: '#0f172a' });
    const rolling = new THREE.Group();
    rolling.add(
      B.mesh(B.geo(new THREE.BoxGeometry(0.088, 0.125, 0.054)), mCase, [0, 0.075, 0]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.048, 0.068, 0.01)), mChrome, [0, 0.165, -0.014]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.012, 6, 6)), mWheel, [-0.032, 0.012, 0.016]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.012, 6, 6)), mWheel, [0.032, 0.012, 0.016]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.012, 6, 6)), mWheel, [-0.032, 0.012, -0.016]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.012, 6, 6)), mWheel, [0.032, 0.012, -0.016])
    );
    group.add(rolling);
    return { group, type, animPart: rolling };
  }

  if (type === 'pigeon') {
    const mGrey = B.mat({ color: '#94a3b8', roughness: 0.78 });
    const mNeck = B.mat({ color: '#2dd4bf', roughness: 0.4, metalness: 0.3 });
    const mCrust = B.mat({ color: '#d97706', roughness: 0.7 });
    const mCheese = B.mat({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.35, roughness: 0.5 });
    const mPep = B.mat({ color: '#dc2626' });

    const bird = new THREE.Group();
    bird.add(
      B.mesh(B.geo(new THREE.SphereGeometry(0.05, 10, 8)), mGrey, [0, 0.065, -0.01]),
      B.mesh(B.geo(new THREE.CylinderGeometry(0.02, 0.028, 0.055, 8)), mNeck, [0, 0.105, 0.025]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.024, 8, 8)), mGrey, [0, 0.135, 0.036]),
      B.mesh(B.geo(new THREE.ConeGeometry(0.056, 0.11, 3)), mCheese, [0, 0.118, 0.095], [Math.PI / 2, 0, 0]),
      B.mesh(B.geo(new THREE.BoxGeometry(0.092, 0.016, 0.02)), mCrust, [0, 0.118, 0.142]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.011, 6, 6)), mPep, [-0.014, 0.128, 0.105]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.011, 6, 6)), mPep, [0.015, 0.128, 0.092])
    );
    group.add(bird);
    return { group, type, animPart: bird };
  }

  // 'sax' or 'jazz-trio'
  const mCoat = B.mat({ color: '#1e293b', roughness: 0.7 });
  const mBrass = B.mat({ color: '#f7c948', emissive: '#b45309', emissiveIntensity: 0.5, metalness: 0.75, roughness: 0.2 });
  const mSkin = B.mat({ color: '#c68a5e' });
  const mNote = B.mat({ color: '#f7c948', emissive: '#f7c948', emissiveIntensity: 1.5 });

  const players = [];
  const offsets = type === 'jazz-trio' ? [[-0.095, 0, 0.02], [0, 0, -0.04], [0.095, 0, 0.02]] : [[0, 0, 0]];
  for (const [px, py, pz] of offsets) {
    const p = new THREE.Group();
    p.position.set(px, py, pz);
    p.add(
      B.mesh(B.geo(new THREE.CylinderGeometry(0.028, 0.036, 0.15, 8)), mCoat, [0, 0.085, 0]),
      B.mesh(B.geo(new THREE.SphereGeometry(0.026, 8, 8)), mSkin, [0, 0.185, 0]),
      B.mesh(B.geo(new THREE.CylinderGeometry(0.038, 0.038, 0.012, 10)), mCoat, [0, 0.208, 0]),
      B.mesh(B.geo(new THREE.CylinderGeometry(0.012, 0.024, 0.085, 8)), mBrass, [0.015, 0.14, 0.048], [0.55, 0, -0.25])
    );
    group.add(p);
    players.push(p);
  }
  const notes = [];
  const noteGeo = B.geo(new THREE.OctahedronGeometry(0.016, 0));
  for (let i = 0; i < 3; i++) {
    const n = B.mesh(noteGeo, mNote, [0, 0.22 + i * 0.05, 0.04]);
    group.add(n);
    notes.push(n);
  }
  return { group, type, players, notes };
}

function createSubtleGroundRing(B, kind) {
  const color = kind === 'cat-rub' ? '#22e3b8' : '#f7c948';
  const mat = B.basicMat({
    color,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const ring = B.mesh(B.geo(new THREE.RingGeometry(0.16, 0.21, 28)), mat, [0, 0.014, 0], [-Math.PI / 2, 0, 0]);
  return { ring, mat };
}

// --- Main Manager ---

export function createOdditiesManager({
  scene,
  camera,
  dom,
  getHeightAt,
  getRosterActor,
  onFocusPoint,
  onDiscover,
  onTalkPerson,
  audio,
  journal: externalJournal
} = {}) {
  const journal = externalJournal || createJournalState();
  const rootGroup = new THREE.Group();
  rootGroup.name = 'fogsplit-oddities';
  scene?.add?.(rootGroup);

  const disposables = [];
  let actors = [];
  let currentMapId = null;
  let selectedId = null;
  let nudgeCursor = 0;
  let disposed = false;

  const projVec = new THREE.Vector3();

  // --- Field Note Card DOM ---
  let card = null;
  let onKeyDown = null;

  if (typeof document !== 'undefined' && document.body) {
    ensureCardStyles();
    card = document.createElement('aside');
    card.className = 'oddity-card';
    card.hidden = true;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'City Field Note');
    card.innerHTML = `
      <header class="oddity-head">
        <div class="oddity-icon" aria-hidden="true"></div>
        <div class="oddity-meta">
          <span class="oddity-kicker"></span>
          <span class="oddity-badge"></span>
        </div>
        <button type="button" class="oddity-close" aria-label="Close field note">✕</button>
      </header>
      <h3 class="oddity-title"></h3>
      <p class="oddity-headline"></p>
      <p class="oddity-story"></p>
      <div class="oddity-reactions" role="group" aria-label="Reactions"></div>
      <p class="oddity-reply" aria-live="polite" hidden></p>
      <footer class="oddity-foot">
        <button type="button" class="oddity-talk-btn" hidden></button>
        <span class="oddity-progress"></span>
        <button type="button" class="oddity-next-btn">Next spot →</button>
      </footer>`;
    document.body.appendChild(card);

    card.querySelector('.oddity-close').addEventListener('click', () => clearSelection());
    card.querySelector('.oddity-next-btn').addEventListener('click', () => focusNextUndiscovered());
    card.querySelector('.oddity-talk-btn').addEventListener('click', () => {
      const personId = getSelected()?.talkPersonId;
      if (!personId) return;
      // Close the Field Note first so it never covers the Talk panel on mobile viewports.
      clearSelection();
      onTalkPerson?.(personId);
    });

    onKeyDown = e => {
      if (e.key === 'Escape' && card && !card.hidden) {
        clearSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
  }

  function safeHeightAt(mapId, wx, wz) {
    if (typeof getHeightAt === 'function') {
      const y = getHeightAt(mapId, wx, wz);
      if (Number.isFinite(y)) return y;
    }
    return 0.18;
  }

  function computeScale(mapId, camDist) {
    if (mapId === 'pune') {
      return Number.isFinite(camDist) ? Math.min(0.46, Math.max(0.14, camDist * 0.024)) : 0.24;
    }
    return Number.isFinite(camDist) ? Math.min(1.25, Math.max(0.8, camDist * 0.085)) : 1.0;
  }

  function clearActiveMap() {
    clearSelection();
    for (const actor of actors) {
      if (actor.rosterBacked && actor.drivingRoster && actor.rosterPersonId) {
        getRosterActor?.(actor.rosterPersonId)?.clearPose?.();
      }
    }
    while (rootGroup.children.length) {
      rootGroup.remove(rootGroup.children[0]);
    }
    for (const d of disposables) {
      try {
        d?.dispose?.();
      } catch {
        // ignore disposal errors on already-freed resources
      }
    }
    disposables.length = 0;
    actors = [];
  }

  function syncRosterActor(actor) {
    if (!actor?.rosterBacked || !actor.rosterPersonId) return false;
    const live = getRosterActor?.(actor.rosterPersonId);
    if (!live || !Number.isFinite(live.x) || !Number.isFinite(live.z)) return false;
    actor.x = live.x;
    actor.z = live.z;
    actor.y = Number.isFinite(live.y) ? live.y : safeHeightAt(currentMapId, live.x, live.z);
    if (Number.isFinite(live.yaw)) actor.catHeading = live.yaw;
    actor.container.position.set(actor.x, actor.y, actor.z);
    return true;
  }

  function setMap(mapId) {
    if (disposed) return;
    clearActiveMap();
    currentMapId = mapId;
    nudgeCursor = 0;

    const list = ODDITIES_BY_MAP[mapId] || [];
    const B = makeTrackedBuilders(disposables);
    const initialScale = computeScale(mapId, NaN);

    list.forEach((oddity, index) => {
      const rosterLive = isRosterBackedOddity(oddity) ? getRosterActor?.(oddity.talkPersonId) : null;
      const rosterBacked = Boolean(rosterLive && Number.isFinite(rosterLive.x) && Number.isFinite(rosterLive.z));
      const base = oddityBaseWorld(oddity);
      const startX = rosterBacked ? rosterLive.x : base.x;
      const startZ = rosterBacked ? rosterLive.z : base.z;
      const y = rosterBacked && Number.isFinite(rosterLive.y)
        ? rosterLive.y
        : safeHeightAt(mapId, startX, startZ);
      const container = new THREE.Group();
      container.name = `oddity-${oddity.id}`;
      container.position.set(startX, y, startZ);

      const { ring, mat: ringMat } = createSubtleGroundRing(B, oddity.kind);
      ring.scale.setScalar(initialScale);
      container.add(ring);

      let built = null;
      if (oddity.kind === 'police-chase') {
        if (oddity.chaseMode === 'bike') built = buildBikeChase(B, mapId);
        else if (oddity.chaseMode === 'car') built = buildCarChase(B);
        else built = buildFootChase(B, mapId);
      } else if (oddity.kind === 'cat-rub') {
        built = buildCatRub(B, oddity, { rosterBacked });
      } else {
        built = buildQuirk(B, oddity);
      }

      built.group.scale.setScalar(initialScale);
      container.add(built.group);
      rootGroup.add(container);

      actors.push({
        oddity,
        container,
        ring,
        ringMat,
        built,
        baseX: base.x,
        baseZ: base.z,
        x: startX,
        y,
        z: startZ,
        rosterBacked,
        rosterPersonId: rosterBacked ? oddity.talkPersonId : null,
        drivingRoster: false,
        phaseOffset: index * 1.37,
        catAngle: index * 0.9,
        catHeading: rosterBacked && Number.isFinite(rosterLive.yaw) ? rosterLive.yaw : 0,
        scale: initialScale
      });
    });
  }

  function animateRunner(runner, phase, reducedMotion) {
    const amp = reducedMotion ? 0.15 : 0.78;
    const s = Math.sin(phase);
    runner.leftLeg.rotation.x = s * amp;
    runner.rightLeg.rotation.x = -s * amp;
    runner.leftArm.rotation.x = -s * amp * 0.85;
    runner.rightArm.rotation.x = s * amp * 0.85;
    runner.body.position.y = reducedMotion ? 0 : Math.abs(Math.sin(phase)) * 0.022;
  }

  function placeChaseUnit(unitRoot, mapId, cx, cz, rx, rz, angle, dirSign = 1) {
    const wx = cx + Math.cos(angle) * rx;
    const wz = cz + Math.sin(angle) * rz;
    const wy = safeHeightAt(mapId, wx, wz);
    const dx = -Math.sin(angle) * rx * dirSign;
    const dz = Math.cos(angle) * rz * dirSign;
    unitRoot.position.set(wx - cx, wy - safeHeightAt(mapId, cx, cz), wz - cz);
    unitRoot.rotation.y = Math.atan2(dx, dz);
    return { wx, wy, wz };
  }

  function update(dt, t = 0, focusTarget = null, camDist = NaN, reducedMotion = false) {
    if (disposed || !currentMapId || !actors.length) return;
    const stepDt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0.016));
    const time = Number.isFinite(t) ? t : 0;
    const s = computeScale(currentMapId, camDist);
    const motionScale = reducedMotion ? 0.25 : 1.0;
    const discSet = new Set(journal?.discovered?.[currentMapId] || []);

    for (const actor of actors) {
      actor.scale = s;
      const { oddity, container, ring, ringMat, built } = actor;
      const isSelected = selectedId === oddity.id;
      const isDiscovered = discSet.has(oddity.id);
      const localT = time + actor.phaseOffset;

      // Subtle, tasteful pulsing ground ring
      const pulse = 1 + Math.sin(localT * 2.4) * (reducedMotion ? 0.03 : 0.12);
      ring.scale.setScalar(s * (isSelected ? 1.32 : pulse));
      ringMat.opacity = isSelected ? 0.62 : isDiscovered ? 0.14 : (0.22 + 0.09 * Math.sin(localT * 2.4));

      if (oddity.kind === 'police-chase') {
        const isPune = currentMapId === 'pune';
        const mode = oddity.chaseMode || 'foot';
        const rx = (mode === 'car' ? 0.56 : mode === 'bike' ? 0.46 : 0.34) * (isPune ? 0.72 : 1.0);
        const rz = rx * 0.74;
        const omega = (mode === 'car' ? 1.25 : mode === 'bike' ? 1.42 : 1.05) * motionScale;
        const thiefAngle = localT * omega;
        const lag = mode === 'car' ? 0.52 : mode === 'bike' ? 0.44 : 0.38;
        const copAngle = thiefAngle - lag;

        const baseY = safeHeightAt(currentMapId, actor.baseX, actor.baseZ);
        container.position.set(actor.baseX, baseY, actor.baseZ);
        built.group.scale.setScalar(1);

        // Scale sub-actors so loop radius stays in world space while actor figures adapt smoothly
        built.thief.root.scale.setScalar(s);
        built.officer.root.scale.setScalar(s);

        const thiefPos = placeChaseUnit(built.thief.root, currentMapId, actor.baseX, actor.baseZ, rx, rz, thiefAngle, 1);
        const copPos = placeChaseUnit(built.officer.root, currentMapId, actor.baseX, actor.baseZ, rx, rz, copAngle, 1);

        // Keep picking responsive whether the player taps the thief OR the pursuing officer
        actor.x = thiefPos.wx;
        actor.y = thiefPos.wy;
        actor.z = thiefPos.wz;
        actor.pickPoints = [
          { x: thiefPos.wx, y: thiefPos.wy, z: thiefPos.wz },
          { x: copPos.wx, y: copPos.wy, z: copPos.wz }
        ];
        ring.position.set(thiefPos.wx - actor.baseX, thiefPos.wy - baseY + 0.014, thiefPos.wz - actor.baseZ);

        // Alternating flashing red/blue emergency beacons
        const flash = Math.sin(time * (reducedMotion ? 3 : 14)) > 0;
        if (built.mRed) built.mRed.emissiveIntensity = flash ? 2.4 : 0.2;
        if (built.mBlue) built.mBlue.emissiveIntensity = flash ? 0.2 : 2.4;

        if (mode === 'foot') {
          animateRunner(built.thief, localT * 10.5 * motionScale, reducedMotion);
          animateRunner(built.officer, (localT * 10.5 + 1.1) * motionScale, reducedMotion);
        } else if (mode === 'bike') {
          const lean = reducedMotion ? 0.08 : 0.34;
          built.thief.lean.rotation.z = lean;
          built.officer.lean.rotation.z = lean * 0.95;
        } else if (mode === 'car') {
          const roll = reducedMotion ? 0.02 : Math.sin(localT * 4) * 0.045;
          built.thief.body.rotation.z = roll;
          built.officer.body.rotation.z = -roll * 0.7;
        }
        continue;
      }

      if (oddity.kind === 'cat-rub') {
        const live = actor.rosterBacked && actor.rosterPersonId
          ? getRosterActor?.(actor.rosterPersonId)
          : null;

        if (actor.rosterBacked) {
          if (live?.talking) {
            // While talking in People mode, let people.js hold Toffee stationary facing the camera.
            syncRosterActor(actor);
          } else {
            const next = stepCatRubEncounter({
              x: actor.drivingRoster ? actor.x : (Number.isFinite(live?.x) ? live.x : actor.x),
              z: actor.drivingRoster ? actor.z : (Number.isFinite(live?.z) ? live.z : actor.z),
              baseX: actor.baseX,
              baseZ: actor.baseZ,
              catAngle: actor.catAngle,
              catHeading: actor.catHeading,
              dt: stepDt,
              focusTarget,
              mapId: currentMapId,
              getHeightAt: safeHeightAt,
              reducedMotion,
              patrolTarget: live && Number.isFinite(live.patrolX) && Number.isFinite(live.patrolZ)
                ? { x: live.patrolX, z: live.patrolZ }
                : null,
              avoidZones: live?.avoidZones || null,
              rosterBacked: true,
              drivingRoster: actor.drivingRoster
            });
            actor.catAngle = next.catAngle;
            actor.catHeading = next.catHeading;
            if (next.drivingRoster) {
              actor.drivingRoster = true;
              const applied = live?.setPose?.({
                x: next.x,
                y: next.y,
                z: next.z,
                yaw: next.catHeading,
                roll: next.roll,
                stepDist: next.stepDist,
                amp: next.stepDist > 1e-5 ? 1 : 0
              });
              actor.x = Number.isFinite(applied?.x) ? applied.x : next.x;
              actor.z = Number.isFinite(applied?.z) ? applied.z : next.z;
              actor.y = Number.isFinite(applied?.y) ? applied.y : next.y;
              container.position.set(actor.x, actor.y, actor.z);
            } else {
              if (actor.drivingRoster) {
                if (next.released) {
                  // Apply exact returned home pose (<= 1 frame's movement budget) before releasing external control.
                  live?.setPose?.({
                    x: next.x,
                    y: next.y,
                    z: next.z,
                    yaw: next.catHeading,
                    roll: 0,
                    stepDist: next.stepDist,
                    amp: next.stepDist > 1e-5 ? 1 : 0
                  });
                }
                actor.drivingRoster = false;
                live?.clearPose?.();
              }
              syncRosterActor(actor);
            }
          }
          ring.position.set(0, 0.014, 0);
          const ringScale = Math.min(0.24, Math.max(0.09, s * 0.48));
          ring.scale.setScalar(ringScale * (isSelected ? 1.32 : pulse));
          const moteScale = Math.min(0.26, Math.max(0.08, s * 0.42));
          built.group.scale.setScalar(moteScale);
          built.purrMotes.forEach((mote, i) => {
            const cyc = ((localT * 0.75 + i * 0.33) % 1);
            mote.position.set(
              Math.sin(localT * 2.5 + i * 2.1) * 0.045,
              0.14 + cyc * 0.13,
              Math.cos(localT * 2.1 + i * 1.7) * 0.045
            );
            mote.scale.setScalar(0.6 + Math.sin(cyc * Math.PI) * 0.65);
            mote.rotation.y = localT * 2;
          });
          continue;
        }

        built.group.scale.setScalar(s);

        const next = stepCatRubEncounter({
          x: actor.x,
          z: actor.z,
          baseX: actor.baseX,
          baseZ: actor.baseZ,
          catAngle: actor.catAngle,
          catHeading: actor.catHeading,
          dt: stepDt,
          focusTarget,
          mapId: currentMapId,
          getHeightAt: safeHeightAt,
          reducedMotion,
          rosterBacked: false
        });
        actor.x = next.x;
        actor.y = next.y;
        actor.z = next.z;
        actor.catAngle = next.catAngle;
        actor.catHeading = next.catHeading;
        container.position.set(actor.x, actor.y, actor.z);
        ring.position.set(0, 0.014, 0);

        built.cat.rotation.y = actor.catHeading;
        built.cat.rotation.z = next.roll;
        built.tailPivot.rotation.z = Math.sin(localT * 5.2 * motionScale) * 0.38;

        built.paws.forEach((paw, i) => {
          paw.rotation.x = reducedMotion ? 0 : Math.sin(localT * 9 + i * 1.5) * 0.42;
        });
        built.purrMotes.forEach((mote, i) => {
          const cyc = ((localT * 0.75 + i * 0.33) % 1);
          mote.position.set(
            Math.sin(localT * 2.5 + i * 2.1) * 0.045,
            0.14 + cyc * 0.13,
            Math.cos(localT * 2.1 + i * 1.7) * 0.045
          );
          mote.scale.setScalar(0.6 + Math.sin(cyc * Math.PI) * 0.65);
          mote.rotation.y = localT * 2;
        });
        continue;
      }

      // Quirks
      built.group.scale.setScalar(s);
      actor.x = actor.baseX;
      actor.z = actor.baseZ;
      actor.y = safeHeightAt(currentMapId, actor.x, actor.z);
      container.position.set(actor.x, actor.y, actor.z);
      ring.position.set(0, 0.014, 0);

      if (built.type === 'peacock' && built.animPart) {
        built.animPart.scale.x = 0.86 + 0.16 * Math.sin(localT * 1.8 * motionScale);
        built.animPart.rotation.y = Math.sin(localT * 1.1 * motionScale) * 0.25;
      } else if (built.type === 'dhol-tasha') {
        const beat = Math.abs(Math.sin(localT * 6.0 * motionScale));
        built.drummers.forEach((d, i) => {
          d.position.y = reducedMotion ? 0 : beat * 0.018 * (i === 1 ? 1.2 : 0.9);
          d.rotation.x = Math.sin(localT * 6.0 * motionScale + i) * 0.08;
        });
        if (built.pulseRing && built.pulseMat) {
          const c = (localT * 1.4 * motionScale) % 1;
          built.pulseRing.scale.setScalar(0.85 + c * 1.05);
          built.pulseMat.opacity = (1 - c) * 0.42;
        }
      } else if (built.type === 'chai-rickshaw') {
        if (built.auto) built.auto.position.y = reducedMotion ? 0 : Math.abs(Math.sin(localT * 14)) * 0.005;
        built.steamPuffs.forEach((puff, i) => {
          const c = (localT * 0.65 * motionScale + i * 0.33) % 1;
          puff.position.set(0.095 + Math.sin(localT * 2 + i) * 0.014, 0.135 + c * 0.13, 0.01);
          puff.scale.setScalar(0.55 + c * 0.75);
        });
      } else if (built.type === 'sea-lion' && built.animPart) {
        built.animPart.rotation.x = Math.sin(localT * 2.6 * motionScale) * 0.14;
        built.animPart.rotation.y = Math.sin(localT * 0.8 * motionScale) * 0.45;
      } else if (built.type === 'suitcase' && built.animPart) {
        const a = localT * 1.6 * motionScale;
        built.animPart.position.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.08);
        built.animPart.rotation.y = Math.atan2(-Math.sin(a) * 0.12, Math.cos(a) * 0.08);
        built.animPart.rotation.z = Math.sin(localT * 8 * motionScale) * 0.08;
      } else if (built.type === 'pigeon' && built.animPart) {
        const a = localT * 1.35 * motionScale;
        built.animPart.position.set(Math.cos(a) * 0.09, Math.abs(Math.sin(localT * 7 * motionScale)) * 0.012, Math.sin(a) * 0.09);
        built.animPart.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
      } else if (built.players && built.notes) {
        built.players.forEach((p, i) => {
          p.rotation.z = Math.sin(localT * 3.2 * motionScale + i * 0.7) * 0.1;
          p.position.y = reducedMotion ? 0 : Math.abs(Math.sin(localT * 3.2 * motionScale + i)) * 0.012;
        });
        built.notes.forEach((n, i) => {
          const c = (localT * 0.7 * motionScale + i * 0.33) % 1;
          n.position.set(Math.sin(localT * 2.2 + i * 2) * 0.06, 0.21 + c * 0.15, 0.04);
          n.scale.setScalar(0.5 + Math.sin(c * Math.PI) * 0.7);
          n.rotation.y = localT * 2.4;
        });
      }
    }
  }

  function pick(clientX, clientY) {
    if (disposed || !camera || !dom || !actors.length) return null;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const isCoarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const maxDistPx = isCoarse ? 48 : 36;

    let best = null;
    let bestDist = maxDistPx;
    for (const actor of actors) {
      const points = actor.pickPoints || [{ x: actor.x, y: actor.y, z: actor.z }];
      for (const pt of points) {
        projVec.set(pt.x, pt.y + 0.12 * actor.scale, pt.z).project(camera);
        if (projVec.z < -1 || projVec.z > 1) continue;
        const sx = rect.left + (projVec.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-projVec.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(sx - clientX, sy - clientY);
        if (d <= bestDist) {
          bestDist = d;
          best = {
            id: actor.oddity.id,
            oddity: actor.oddity,
            distPx: d,
            worldPos: { x: pt.x, y: pt.y, z: pt.z }
          };
        }
      }
    }
    return best;
  }

  function renderCard(oddity, discoveryInfo) {
    if (!card) return;
    const $ = sel => card.querySelector(sel);
    $('.oddity-icon').textContent = oddity.icon || '✨';
    const kicker = $('.oddity-kicker');
    kicker.textContent = KIND_LABELS[oddity.kind] || 'CITY ODDITY';
    kicker.dataset.kind = oddity.kind;

    const summary = getMapJournalSummary(journal, oddity.mapId);
    const badge = $('.oddity-badge');
    badge.textContent = discoveryInfo?.isNew
      ? `NEW · ${summary.found}/${summary.total}`
      : `SPOTTED · ${summary.found}/${summary.total}`;

    $('.oddity-title').textContent = oddity.title;
    $('.oddity-headline').textContent = oddity.headline;
    $('.oddity-story').textContent = oddity.story;

    const replyEl = $('.oddity-reply');
    const savedReactionId = journal?.reactions?.[oddity.id] || null;
    const reactionsEl = $('.oddity-reactions');
    reactionsEl.replaceChildren();

    let activeReply = null;
    for (const r of oddity.reactions || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'oddity-react-btn';
      btn.textContent = r.label;
      if (savedReactionId === r.id) {
        btn.classList.add('is-active');
        activeReply = r.reply;
      }
      btn.addEventListener('click', () => {
        recordReaction(journal, oddity.id, r.id);
        reactionsEl.querySelectorAll('.oddity-react-btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        replyEl.textContent = r.reply;
        replyEl.hidden = false;
      });
      reactionsEl.appendChild(btn);
    }

    if (activeReply) {
      replyEl.textContent = activeReply;
      replyEl.hidden = false;
    } else {
      replyEl.textContent = '';
      replyEl.hidden = true;
    }

    const talkBtn = $('.oddity-talk-btn');
    if (oddity.talkPersonId) {
      const labelName = oddity.talkPersonId.charAt(0).toUpperCase() + oddity.talkPersonId.slice(1);
      talkBtn.textContent = `💬 Talk to ${labelName}`;
      talkBtn.hidden = false;
    } else {
      talkBtn.hidden = true;
    }

    $('.oddity-progress').textContent = `Journal ${summary.found}/${summary.total}`;
    card.hidden = false;
  }

  function triggerOddity(id) {
    if (disposed || !id) return null;
    const actor = actors.find(a => a.oddity.id === id);
    if (!actor) return null;

    syncRosterActor(actor);
    selectedId = id;
    const { oddity } = actor;
    const dist = currentMapId === 'pune' ? 1.85 : 3.2;

    onFocusPoint?.({ x: actor.x, y: actor.y, z: actor.z, dist });
    const discoveryInfo = recordDiscovery(journal, oddity.mapId, oddity.id);
    audio?.playOddity?.(oddity.kind);
    renderCard(oddity, discoveryInfo);
    onDiscover?.(oddity, discoveryInfo);
    return oddity;
  }

  function focusNextUndiscovered() {
    if (disposed || !currentMapId) return null;
    const summary = getMapJournalSummary(journal, currentMapId);
    if (!summary.total) return null;
    let next = null;
    if (summary.found < summary.total) {
      next = pickNextNudge(journal, currentMapId, 0);
    } else {
      next = pickNextNudge(journal, currentMapId, nudgeCursor);
      nudgeCursor += 1;
      if (next && next.id === selectedId && summary.total > 1) {
        next = pickNextNudge(journal, currentMapId, nudgeCursor);
        nudgeCursor += 1;
      }
    }
    if (!next) return null;
    return triggerOddity(next.id);
  }

  function getActiveOddities() {
    const discSet = new Set(journal?.discovered?.[currentMapId] || []);
    return actors.map(a => ({
      id: a.oddity.id,
      oddity: a.oddity,
      x: a.x,
      y: a.y,
      z: a.z,
      rosterBacked: Boolean(a.rosterBacked),
      drivingRoster: Boolean(a.drivingRoster),
      hasCatMesh: Boolean(a.built?.cat),
      discovered: discSet.has(a.oddity.id)
    }));
  }

  function getSelected() {
    if (!selectedId) return null;
    const actor = actors.find(a => a.oddity.id === selectedId);
    return actor ? actor.oddity : null;
  }

  function clearSelection() {
    selectedId = null;
    if (card) card.hidden = true;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearActiveMap();
    scene?.remove?.(rootGroup);
    if (onKeyDown && typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown);
      onKeyDown = null;
    }
    if (card) {
      card.remove();
      card = null;
    }
  }

  return {
    setMap,
    update,
    pick,
    triggerOddity,
    focusNextUndiscovered,
    getActiveOddities,
    getSelected,
    clearSelection,
    dispose
  };
}
