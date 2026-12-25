const W = 600;
const H = 330;
const TEE = [75, 247];
const CUP = [518, 100];
const GREEN = [517, 104, 61, 43];
const SAND = [[396, 164, 36, 19], [518, 163, 36, 12], [543, 57, 29, 11]];
const FAIRWAY = [
  [55, 224], [103, 204], [161, 204], [221, 185], [284, 146], [348, 114],
  [414, 97], [463, 82], [492, 77], [525, 116], [469, 149], [420, 147],
  [370, 175], [310, 204], [247, 239], [185, 264], [125, 276], [70, 269],
];
const CLUBS = {
  Drive: { carry: 450, roll: 3.7, wind: 1, lift: 43, power: 55 },
  Pitch: { carry: 167, roll: 1.9, wind: 0.42, lift: 30, power: 36 },
  Putt: { carry: 0, roll: 8.2, wind: 0, lift: 0, power: 20 },
};
const DRAG = { green: 0.91, fairway: 0.86, rough: 0.73, bunker: 0.44 };
const PAR = 3;
const LIMIT = 8;
const NS = 'http://www.w3.org/2000/svg';

const distance = ([x, y], [a, b]) => Math.hypot(x - a, y - b);
const ellipseContains = ([x, y], [cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const outside = ([x, y]) => x < 12 || x > W - 12 || y < 18 || y > H - 18;
const yards = (point) => `${Math.max(1, Math.round(distance(point, CUP) / 2))} yd`;

function lieAt(point) {
  if (ellipseContains(point, GREEN)) return 'green';
  if (SAND.some((sand) => ellipseContains(point, sand))) return 'bunker';
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = FAIRWAY.length - 1; i < FAIRWAY.length; j = i++) {
    const [ax, ay] = FAIRWAY[i];
    const [bx, by] = FAIRWAY[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside ? 'fairway' : 'rough';
}

function direction([x, y], aim) {
  const angle = Math.atan2(CUP[1] - y, CUP[0] - x) + aim * Math.PI / 180;
  return [Math.cos(angle), Math.sin(angle)];
}

// The same inputs always produce the same ground path, independently of rendering speed.
function playShot(from, type, power, aim) {
  const { carry, roll, wind, lift } = CLUBS[type];
  const strength = power / 100;
  const [dx, dy] = direction(from, aim);
  const takeoff = lieAt(from);
  const carryScale = takeoff === 'bunker' ? 0.52 : takeoff === 'rough' ? 0.78 : 1;
  const flight = carry * strength * carryScale;
  const drift = wind * strength ** 2;
  const path = [[...from, 0]];
  const result = (point, penalty = false, holed = false) => ({ point, path, penalty, holed });
  let [x, y] = from;
  if (flight > 0) {
    for (let frame = 1; frame <= 24; frame++) {
      const t = frame / 24;
      x = from[0] + dx * flight * t + 10 * drift * t ** 2;
      y = from[1] + dy * flight * t - 28 * drift * t ** 2;
      path.push([x, y, 4 * t * (1 - t) * lift * strength]);
      if (outside([x, y])) return result(from, true);
    }
  }
  let speed = roll * strength;
  for (let frame = 0; frame < 100 && speed > 0.08; frame++) {
    speed *= DRAG[lieAt([x, y])];
    x += dx * speed;
    y += dy * speed;
    path.push([x, y, 0]);
    if (outside([x, y])) return result(from, true);
    if (speed <= 2.4 && distance([x, y], CUP) <= 4.2) {
      path.push([...CUP, 0]);
      return result(CUP, false, true);
    }
  }
  return result([x, y]);
}

function svg(doc, tag, attrs = {}) {
  const node = doc.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function drawCourse(doc) {
  const s = (tag, attrs) => svg(doc, tag, attrs);
  const course = s('svg', {
    viewBox: `0 0 ${W} ${H}`, width: W, height: H,
    role: 'img', 'aria-label': 'Overhead course map: tee southwest, hole northeast, three sand bunkers.',
    class: 'sf-golf-course',
  });
  const ellipse = ([cx, cy, rx, ry], attrs) => s('ellipse', { cx, cy, rx, ry, ...attrs });
  const box = s('rect', { x: 12, y: 18, width: 576, height: 294, rx: 17, fill: '#24463b', 'fill-opacity': 0.86 });
  course.append(box);
  for (let i = 0; i < 5; i++) {
    course.append(s('path', {
      d: `M 18 ${67 + i * 46} Q 125 ${31 + i * 46} 216 ${75 + i * 46} T 413 ${75 + i * 46} T 582 ${57 + i * 46}`,
      fill: 'none', stroke: '#b1d09b', 'stroke-opacity': 0.15, 'stroke-width': 1,
    }));
  }
  course.append(s('polygon', {
    points: FAIRWAY.map((point) => point.join(',')).join(' '), fill: '#567b49',
    stroke: '#85a56a', 'stroke-opacity': 0.6, 'stroke-width': 2, 'stroke-linejoin': 'round',
  }));
  course.append(s('path', {
    d: 'M77 246 C146 255 220 233 290 183 S415 116 484 115',
    fill: 'none', stroke: '#9bb87a', 'stroke-width': 24, 'stroke-opacity': 0.19,
  }));
  for (const sand of SAND) {
    course.append(
      ellipse(sand, { fill: '#c9a775', stroke: '#735d48', 'stroke-width': 2 }),
      ellipse([sand[0] + 4, sand[1] - 3, sand[2] * 0.8, sand[3] * 0.56], { fill: '#dfc596' }),
    );
  }
  course.append(
    ellipse(GREEN, { fill: '#8eb779', stroke: '#abc989', 'stroke-width': 2 }),
    ellipse([517, 104, 51, 34], { fill: 'none', stroke: '#bccf89', 'stroke-opacity': 0.55 }),
    ellipse([TEE[0], TEE[1], 15, 10], { fill: '#344f3d', stroke: '#8fb38b' }),
    s('rect', { x: 12, y: 18, width: 576, height: 294, rx: 17, fill: 'none', stroke: '#b1d09b', 'stroke-opacity': 0.5, 'stroke-dasharray': '3 6' }),
  );
  for (let i = 0; i < 48; i++) {
    const x = 25 + (i * 101) % 550;
    const y = 54 + (i * 71) % 243;
    if (lieAt([x, y]) !== 'rough' || y > 277 && x < 155) continue;
    const t = 7 + i % 10;
    course.append(s('path', {
      d: `M${x} ${y}m-2 5v-5h-6l4-5h-2l6-${t} 6 ${t}h-2l4 5h-6v5z`,
      fill: i % 2 ? '#18382e' : '#2d5140', stroke: '#729477', 'stroke-opacity': 0.48,
    }));
  }
  const trail = s('path', { fill: 'none', stroke: '#f9e5ad', 'stroke-width': 2, 'stroke-dasharray': '3 5', opacity: 0.8 });
  const guide = s('line', { stroke: '#b0f1d2', 'stroke-width': 2, 'stroke-dasharray': '5 5' });
  const ball = s('g', { class: 'sf-golf-ball' });
  ball.append(s('circle', { r: 5.5, fill: '#fff6de', stroke: '#17332e', 'stroke-width': 2 }));
  course.append(
    trail, guide,
    s('ellipse', { cx: CUP[0], cy: CUP[1], rx: 6, ry: 3.6, fill: '#142e29', stroke: '#d4e8b5' }),
    s('path', { d: `M${CUP.join(' ')}v-34`, stroke: '#fff6de', 'stroke-width': 2 }),
    s('path', { d: 'M519 66l21 6-21 8z', fill: '#ffd479', stroke: '#443c32' }),
    ball,
  );
  for (const [x, y, label] of [[28, 41, 'PRESIDIO RIDGE'], [28, 296, '01 / TEE'], [475, 296, 'WIND  ↗']]) {
    const caption = s('text', {
      x, y, fill: '#f3edd5', stroke: '#1d3d33', 'stroke-width': 4, 'paint-order': 'stroke',
      'font-size': 17, 'font-weight': 700, 'font-family': 'system-ui, sans-serif', 'letter-spacing': 1.2,
    });
    caption.textContent = label;
    course.append(caption);
  }
  return { course, trail, guide, ball };
}

/**
 * Mount a fresh single-hole round into a dedicated Field Journal container.
 * Report one result per hole-out or pickup; only a hole-out qualifies for rewards.
 */
export function renderSfGolf(container, { onFinish, button, text }) {
  const doc = container.ownerDocument;
  const section = doc.createElement('section');
  section.setAttribute('aria-label', 'Presidio Ridge golf');
  section.setAttribute('style', 'display:grid;gap:.6rem;min-width:0');
  const title = text('h3', 'Presidio Ridge · Par 3');
  const instructions = text('p', 'An imagined short hole above the city. Set your aim relative to the pin, choose power, then swing. Mint dashes show direction; wind bends shots in the air.');
  const status = text('p', '');
  status.setAttribute('role', 'status');
  for (const node of [title, instructions, status]) node.setAttribute('style', 'margin:0');
  const { course, trail, guide, ball } = drawCourse(doc);
  const controls = doc.createElement('div');
  controls.setAttribute('style', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr));gap:.6rem');

  function control(label, input) {
    const wrapper = text('label', '');
    const caption = text('span', label);
    wrapper.setAttribute('style', 'display:grid;gap:.25rem;min-width:0');
    input.setAttribute('style', 'font-size:1rem;width:100%;min-height:32px;margin:0;accent-color:#82dfb6');
    wrapper.append(caption, input);
    controls.append(wrapper);
    return caption;
  }

  const club = doc.createElement('select');
  for (const name of Object.keys(CLUBS)) {
    const option = text('option', name);
    option.value = name;
    club.append(option);
  }
  control('Club', club);
  function slider(label, min, max) {
    const input = doc.createElement('input');
    for (const [name, value] of Object.entries({ type: 'range', min, max, step: 1, 'aria-label': label })) {
      input.setAttribute(name, value);
    }
    return [input, control(label, input)];
  }
  const [aim, aimLabel] = slider('Aim relative to the pin', -180, 180);
  const [power, powerLabel] = slider('Power', 1, 100);
  const actions = doc.createElement('div');
  actions.setAttribute('style', 'display:flex;gap:.5rem;flex-wrap:wrap');
  const swing = button('Swing', hit, true);
  const replay = button('Play again', () => reset(true), true);
  actions.append(swing, replay);
  section.append(title, instructions, course, controls, actions, status);

  let point, strokes, done, animation;
  function setupShot() {
    club.value = lieAt(point) === 'green' ? 'Putt' : distance(point, CUP) < 174 ? 'Pitch' : 'Drive';
    aim.value = '0';
    power.value = String(CLUBS[club.value].power);
  }

  function updateGuide() {
    const degrees = Number(aim.value);
    const [x, y] = point;
    const [dx, dy] = direction(point, degrees);
    const len = 22 + Number(power.value) * 0.58;
    const aimValue = degrees ? `${Math.abs(degrees)}° ${degrees < 0 ? 'left' : 'right'}` : 'At the pin';
    const powerValue = `${power.value}%`;
    aimLabel.textContent = `Aim · ${aimValue}`;
    powerLabel.textContent = `Power · ${powerValue}`;
    aim.setAttribute('aria-valuetext', aimValue);
    power.setAttribute('aria-valuetext', powerValue);
    for (const [name, value] of Object.entries({ x1: x, y1: y, x2: x + len * dx, y2: y + len * dy, visibility: done ? 'hidden' : 'visible' })) {
      guide.setAttribute(name, value);
    }
  }

  const describe = () => `${strokes} of ${LIMIT} strokes · ${strokes === 0 ? 'Tee' : lieAt(point)} · ${yards(point)} to the pin`;
  const placeBall = () => ball.setAttribute('transform', `translate(${point.join(' ')})`);
  for (const input of [aim, power]) input.addEventListener('input', updateGuide);
  club.addEventListener('change', () => {
    power.value = String(CLUBS[club.value].power);
    updateGuide();
  });

  function reset(focusSwing = false) {
    animation?.cancel();
    point = TEE;
    strokes = 0;
    done = false;
    trail.setAttribute('d', '');
    placeBall();
    setupShot();
    updateGuide();
    controls.hidden = false;
    controls.style.display = 'grid';
    swing.hidden = false;
    replay.hidden = true;
    status.textContent = describe();
    if (focusSwing) swing.focus();
  }

  function hit() {
    if (done) return;
    animation?.cancel();
    const shot = playShot(point, club.value, Number(power.value), Number(aim.value));
    point = shot.point;
    strokes += shot.penalty ? 2 : 1;
    trail.setAttribute('d', shot.path.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '));
    placeBall();
    if (ball.animate && !doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      animation = ball.animate(shot.path.map(([x, y, height]) => ({
        transform: `translate(${x}px,${y - height}px)`,
      })), { duration: 520, easing: 'ease-out' });
    }
    const pickup = !shot.holed && strokes >= LIMIT;
    if (shot.holed || pickup) {
      done = true;
      controls.hidden = true;
      controls.style.display = 'none';
      swing.hidden = true;
      replay.hidden = false;
      const score = pickup ? strokes + 1 : strokes;
      const outcome = score === 1 ? 'Hole in one' : score === PAR ? 'Par' : score < PAR ? 'Birdie' : `+${score - PAR}`;
      const label = pickup ? `Picked up · ${score} strokes` : `${score} ${score === 1 ? 'stroke' : 'strokes'} · ${outcome}`;
      status.textContent = `${pickup ? 'Stroke limit reached. ' : 'Holed! '}${label}`;
      updateGuide();
      replay.focus();
      onFinish(pickup ? { score, label, completed: false } : { score, label });
      return;
    }
    setupShot();
    updateGuide();
    status.textContent = `${shot.penalty ? 'Out of bounds. One penalty stroke; replay from your last lie. ' : ''}${describe()}`;
  }

  reset();
  container.replaceChildren(section);
}
