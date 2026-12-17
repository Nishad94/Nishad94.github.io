// A closed, fictional economy. Only conversation with a rider affects their memory.
const cast = [
  { name: 'Mina', role: 'Sound engineer', goal: 'A stage for the night shift', favorite: 'music', stock: 'storyteller', reserve: 9, cash: 37, risk: 3 },
  { name: 'Dev', role: 'Signal planner', goal: 'Solve the platform puzzle', favorite: 'puzzle', stock: 'kestrel', reserve: 15, cash: 54, risk: 2 },
  { name: 'Jo', role: 'Co-op baker', goal: 'Feed every crew before dawn', favorite: 'food', stock: 'steward', reserve: 12, cash: 28, risk: 1 }
];

const scenes = {
  music: { title: 'Sponsor a pop-up jazz set', result: 'The doors chime in time with a rooftop sax solo.' },
  puzzle: { title: 'Host a signal puzzle', result: 'A route cipher appears on the carriage screens.' },
  food: { title: 'Fund a midnight bakery cart', result: 'The crew passes warm rolls down the aisle.' }
};

function themeOf(text) {
  if (/jazz|music|gig|song|stage|band|show/i.test(text)) return 'music';
  if (/food|bak|bread|coffee|meal|cake/i.test(text)) return 'food';
  if (/code|puzzle|cipher|logic|math/i.test(text)) return 'puzzle';
  return null;
}

export function createCarriage() {
  return {
    riders: cast.map(person => ({ ...person, memory: [], shares: 0, lastTrade: 'Watching' })),
    rounds: 0, fund: 0, exchange: 0, lastStop: null, latest: null
  };
}

export function talkToRider(rider, station, text) {
  const message = text.trim().slice(0, 100);
  if (!message) return;
  const topic = themeOf(message);
  const mood = /\b(save|hold|careful|risk off)\b/i.test(message) ? -1 :
    /\b(buy|back|invest|risk on)\b/i.test(message) ? 1 : 0;
  const repeat = topic && rider.memory.some(event => event.topic === topic);
  const reply = mood < 0 ? 'I’ll protect my cash at the next stop.' :
    mood > 0 ? `I’ll look for an opening, but keep ${rider.reserve} FOG in reserve.` :
    topic ? `${repeat ? 'You mentioned that before.' : `We’re at ${station}.`} I’ll remember your vote for ${topic}.` :
      `My goal? ${rider.goal}. Tell me music, food, puzzle, save or invest.`;
  rider.memory.push({ message, station, topic, mood, reply });
  if (rider.memory.length > 6) rider.memory.shift();
}

export function runStopMarket(car, station, stocks) {
  if (car.lastStop === station) return car.latest;
  car.lastStop = station;
  const theme = themeOf(station) || (/Times|Herald|Barclays|Atlantic/i.test(station) ? 'music'
    : /Canal|Union|Brighton|Coney|DeKalb/i.test(station) ? 'food' : 'puzzle');
  const bids = car.riders.map(rider => {
    const votes = rider.memory.filter(event => event.topic === theme).length;
    const opinion = rider.memory.slice(-3).reduce((sum, event) => sum + event.mood, 0);
    const interest = (theme === rider.favorite ? 4 : 0) + votes * 2 + opinion;
    const budget = Math.floor(rider.cash - rider.reserve);
    const amount = Math.max(0, Math.min(budget, rider.risk + interest));
    return { rider, amount, interest, opinion };
  }).sort((a, b) => b.amount - a.amount);
  const winner = bids[0];
  const price = winner.amount ? Math.min(winner.amount, Math.max(1, bids[1].amount)) : 0;
  winner.rider.cash -= price;
  car.fund += price;
  car.rounds++;
  for (const { rider, interest, opinion } of bids) {
    const stock = stocks[rider.stock];
    const quote = stock.sharePrice;
    const wantsOut = opinion < 0 || rider.cash <= rider.reserve + 4 ||
      (interest <= 0 && quote >= rider.entryPrice);
    rider.lastTrade = `Hold ${stock.ticker}`;
    if (rider.shares && wantsOut && car.exchange >= quote) {
      rider.cash += quote;
      car.exchange -= quote;
      stock.riderShares--;
      rider.shares--;
      rider.lastTrade = `Sold ${stock.ticker} @ ${quote.toFixed(2)}`;
    } else if (!rider.shares && !wantsOut && (interest > 0 || opinion > 0) &&
        rider.cash >= rider.reserve + quote && (stock.riderShares || 0) + stock.playerShares < stock.totalMarketShares) {
      rider.cash -= quote;
      car.exchange += quote;
      stock.riderShares = (stock.riderShares || 0) + 1;
      rider.entryPrice = quote;
      rider.shares++;
      rider.lastTrade = `Bought ${stock.ticker} @ ${quote.toFixed(2)}`;
    }
  }
  car.latest = {
    station, ...scenes[theme], price, winner: price ? winner.rider.name : null,
    offers: bids.map(({ rider, amount }) => `${rider.name} ${amount}`).join(' · ')
  };
  return car.latest;
}

export function mountCarriage(panel, getStocks) {
  let car = createCarriage();
  panel.innerHTML = `
    <div class="car-market" aria-live="polite"></div>
    <label>Talk to a rider<select aria-label="Choose a rider"></select></label>
    <div class="car-profile"></div>
    <div class="car-memory" role="log" aria-label="Passenger conversation"></div>
    <form class="story-pitch-controls">
      <input class="story-prompt-input" aria-label="Tell this rider" required maxlength="100" autocomplete="off" placeholder="Try: invest in music">
      <button type="submit">Talk</button>
    </form>
    <small>Local simulation · Bids sponsor optional events, never train access. Riders trade from their own budgets.</small>`;
  const select = panel.querySelector('select');
  const input = panel.querySelector('input');
  const chat = panel.querySelector('.car-memory');
  car.riders.forEach(({ name, role }, index) => select.add(new Option(`${name} · ${role}`, index)));

  function render() {
    const rider = car.riders[select.selectedIndex];
    const market = car.latest;
    if (!market) return;
    const outcome = market.winner ? `${market.winner} pays ${market.price} FOG. ${market.result}` : 'No sponsor this stop.';
    panel.querySelector('.car-market').textContent =
      `${market.station} · ${market.title}\n${market.offers}\n${outcome}`;
    panel.querySelector('.car-profile').textContent =
      `${rider.goal} · ${rider.cash.toFixed(2)} FOG · ${rider.shares} shares · ${rider.lastTrade}`;
    chat.textContent = rider.memory.map(m => `You · ${m.station}: ${m.message}\n${rider.name}: ${m.reply}`).join('\n');
    chat.scrollTop = chat.scrollHeight;
  }
  select.onchange = () => { input.value = ''; render(); };
  panel.querySelector('form').onsubmit = event => {
    event.preventDefault();
    if (!car.lastStop) return;
    talkToRider(car.riders[select.selectedIndex], car.lastStop, input.value);
    input.value = '';
    render();
  };
  return {
    reset() {
      car = createCarriage();
      input.value = '';
      chat.replaceChildren();
    },
    visit(station) {
      if (!station || car.lastStop === station) return;
      runStopMarket(car, station, getStocks());
      render();
    }
  };
}
