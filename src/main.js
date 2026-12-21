import './style.css';
import {
  deleteSandboxBoard,
  getStoredUser,
  listSandboxBoards,
  login,
  logout,
  register,
  saveLevelResult,
  saveSandboxBoard,
  syncAndLoadProgress,
} from './api.js';
import {LEVELS} from './levels.js';
import {getLang, setLang, SUPPORTED_LANGS, t} from './i18n.js';

let audioCtx = null;
function playTone(freq, type = 'sine', duration = 0.12) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {
    // Ignore audio errors before user interaction
  }
}

const UI_TEXT = {
  en: {
    step1: '1. Wire dots',
    step2: '2. Flip switches ON',
    step3: '3. Test circuit',
    tapTip: 'Tap Dot 1 → Dot 2 to wire • Tap any wire to remove',
    selectedTip: 'Selected {from} — tap a second dot!',
    wakingServer: 'Waking up free server… first visit can take ~1 minute.',
    rowAppliances: 'Room Appliances',
    rowPanel: 'Breaker Panel',
    onBadge: 'ON',
    offBadge: 'OFF',
    peOk: 'PE OK',
    peNeed: 'Needs PE',
    removeWire: 'Tap to remove wire',
    busLinked: 'Slots are linked',
    supplySub: 'Power from wall',
    level5RemoveBridge: 'First tap the glowing red wire between C10 (out) and the kettle to remove it!',
    wireRemoved: 'Wire removed. Try another path!',
    cancelSel: 'Selection cleared.',
  },
  de: {
    step1: '1. Verdrahten',
    step2: '2. Schalter EIN',
    step3: '3. Testen',
    tapTip: 'Punkt 1 → Punkt 2 tippen • Draht tippen zum Entfernen',
    selectedTip: 'Start: {from} — zweiten Punkt wählen!',
    wakingServer: 'Server wacht auf… erster Aufruf kann ~1 Min. dauern.',
    rowAppliances: 'Geräte im Raum',
    rowPanel: 'Sicherungskasten',
    onBadge: 'EIN',
    offBadge: 'AUS',
    peOk: 'PE OK',
    peNeed: 'PE nötig',
    removeWire: 'Tippen zum Entfernen',
    busLinked: 'Verbundene Klemmen',
    supplySub: 'Netzstrom',
    level5RemoveBridge: 'Tippe zuerst den leuchtenden roten Draht zwischen C10 (out) und Wasserkocher an!',
    wireRemoved: 'Draht entfernt. Probiere einen anderen Weg!',
    cancelSel: 'Auswahl aufgehoben.',
  },
  ru: {
    step1: '1. Соедини точки',
    step2: '2. Включи автоматы',
    step3: '3. Проверь цепь',
    tapTip: 'Точка 1 → Точка 2 • Нажми на провод, чтобы убрать',
    selectedTip: 'Выбрано: {from} — нажми вторую точку!',
    wakingServer: 'Сервер просыпается… первый запуск может занять ~1 мин.',
    rowAppliances: 'Приборы в комнате',
    rowPanel: 'Электрощиток',
    onBadge: 'ВКЛ',
    offBadge: 'ВЫКЛ',
    peOk: 'PE есть',
    peNeed: 'Нужно PE',
    removeWire: 'Нажми, чтобы убрать',
    busLinked: 'Общая шина',
    supplySub: 'Питание из сети',
    level5RemoveBridge: 'Сначала нажми на светящийся красный провод между C10 (out) и чайником!',
    wireRemoved: 'Провод убран. Попробуй другой путь!',
    cancelSel: 'Выбор отменён.',
  },
};

function ui(key, params = {}) {
  const dict = UI_TEXT[getLang()] || UI_TEXT.en;
  let str = dict[key] || UI_TEXT.en[key] || key;
  for (const [k, v] of Object.entries(params)) {
    str = str.replaceAll(`{${k}}`, String(v));
  }
  return str;
}

function escapeHtml(str) {
  return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
}

const state = {
  user: getStoredUser(),
  online: false,
  progress: [],
  mode: 'campaign',
  levelIndex: 0,
  levelStartTime: Date.now(),
  powerOn: false,
  selectedColor: '#ef4444',
  selectedTerminal: null,
  hintPair: null,
  hintRemoveWireId: null,
  leakTested: false,
  modules: [],
  wires: [],
  sandboxBoardId: null,
  sandboxTitle: '',
  savedBoards: [],
  showBoardsModal: false,
  voltKey: 'volt.welcome',
  voltCustomText: null,
  voltParams: {},
  voltMood: 'info',
  levelWon: false,
  trippedId: null,
  safetyFlash: false,
  lastSim: {
    liveTerminals: new Set(),
    neutralTerminals: new Set(),
    peTerminals: new Set(),
    poweredLoads: [],
    groundedLoads: [],
    energizedWireTypes: new Map(),
    fault: null,
  },
};

let resizeObserver = null;
let pointerPreviewPos = null;

function moduleLabel(m) {
  return m.labelKey ? t(m.labelKey) : m.label;
}

function setVolt(key, params = {}, mood = 'info') {
  state.voltKey = key;
  state.voltCustomText = null;
  state.voltParams = params;
  state.voltMood = mood;
}

function setVoltText(text, mood = 'info') {
  state.voltCustomText = text;
  state.voltMood = mood;
}

function getTerminalType(termId) {
  const [modId, pin] = termId.split('-');
  if (modId.startsWith('pebus') || pin === 'PE') return 'PE';
  if (modId.startsWith('nbus') || pin === 'N' || pin === 'Nin' || pin === 'Nout') return 'N';
  return 'L';
}

function friendlyTermName(termId) {
  const [modId, pin] = termId.split('-');
  const mod = state.modules.find((m) => m.id === modId);
  const label = mod ? moduleLabel(mod) : modId;
  return `${label} (${pin})`;
}

function displayPinName(pin) {
  switch (pin) {
    case 'Lin': return 'L in';
    case 'Nin': return 'N in';
    case 'Lout': return 'L out';
    case 'Nout': return 'N out';
    default: return pin;
  }
}

function renderLangSwitcher() {
  const current = getLang();
  return `
    <div class="lang-switcher">
      ${SUPPORTED_LANGS.map(
      (l) => `<button type="button" class="lang-btn ${current === l.code ? 'active' : ''}" data-lang="${l.code}">${l.label}</button>`
  ).join('')}
    </div>
  `;
}

function bindLangSwitcher() {
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.onclick = () => {
      setLang(btn.dataset.lang);
      render();
    };
  });
}

function clearVisualAlerts() {
  state.trippedId = null;
  state.safetyFlash = false;
  state.hintPair = null;
  state.hintRemoveWireId = null;
}

function loadLevel(index) {
  const lvl = LEVELS[index];
  state.mode = 'campaign';
  state.levelIndex = index;
  state.levelStartTime = Date.now();
  state.powerOn = false;
  state.selectedTerminal = null;
  state.leakTested = false;
  state.levelWon = false;
  clearVisualAlerts();
  state.modules = JSON.parse(JSON.stringify(lvl.modules));
  state.wires = JSON.parse(JSON.stringify(lvl.initialWires));
  state.lastSim = simulateCircuit(true);
  setVolt(lvl.storyKey, {}, 'info');
  render();
}

function inferLabelKey(m) {
  switch (m.type) {
    case 'INPUT': return 'mod.input';
    case 'MAIN2P': return 'mod.main2p';
    case 'RCD': return 'mod.rcd';
    case 'NBUS': return 'mod.nbus';
    case 'PEBUS': return 'mod.pebus';
    case 'MCB': return m.ratingAmps === 10 ? 'mod.mcb_c10' : 'mod.mcb_c16';
    case 'LOAD': return 'mod.socket_1800';
    default: return null;
  }
}

function getTerminalsForType(id, type) {
  switch (type) {
    case 'INPUT': return [`${id}-L`, `${id}-N`, `${id}-PE`];
    case 'MAIN2P':
    case 'RCD': return [`${id}-Lin`, `${id}-Nin`, `${id}-Lout`, `${id}-Nout`];
    case 'MCB': return [`${id}-in`, `${id}-out`];
    case 'NBUS': return [`${id}-1`, `${id}-2`, `${id}-3`];
    case 'PEBUS': return [`${id}-1`, `${id}-2`];
    case 'LOAD': return [`${id}-L`, `${id}-N`, `${id}-PE`];
    default: return [];
  }
}

function enterSandbox(board = null) {
  state.mode = 'sandbox';
  state.powerOn = false;
  state.selectedTerminal = null;
  state.leakTested = false;
  state.levelWon = false;
  clearVisualAlerts();

  if (board) {
    state.sandboxBoardId = board.id;
    state.sandboxTitle = board.title;
    state.modules = board.modules.map((m) => ({
      ...m,
      labelKey: m.labelKey || inferLabelKey(m),
      on: false,
      terminals: getTerminalsForType(m.id, m.type),
    }));
    state.wires = JSON.parse(JSON.stringify(board.wires));
    setVolt('volt.sandboxLoaded', { title: board.title }, 'info');
  } else {
    state.sandboxBoardId = null;
    state.sandboxTitle = t('defaultBoardTitle');
    state.modules = [
      { id: 'in', type: 'INPUT', slot: 0, labelKey: 'mod.input', terminals: ['in-L', 'in-N', 'in-PE'] },
      { id: 'main', type: 'MAIN2P', slot: 1, labelKey: 'mod.main2p', ratingAmps: 40, on: false, terminals: ['main-Lin', 'main-Nin', 'main-Lout', 'main-Nout'] },
      { id: 'mcb1', type: 'MCB', slot: 2, labelKey: 'mod.mcb_c16', ratingAmps: 16, on: false, terminals: ['mcb1-in', 'mcb1-out'] },
      { id: 'nbus', type: 'NBUS', slot: 3, labelKey: 'mod.nbus', terminals: ['nbus-1', 'nbus-2', 'nbus-3'] },
      { id: 'pebus', type: 'PEBUS', slot: 4, labelKey: 'mod.pebus', terminals: ['pebus-1', 'pebus-2'] },
      { id: 'load1', type: 'LOAD', slot: 5, labelKey: 'mod.socket_1800', watts: 1800, needsPE: true, terminals: ['load1-L', 'load1-N', 'load1-PE'] },
    ];
    state.wires = [];
    setVolt('volt.sandboxDefault', {}, 'info');
  }
  state.lastSim = simulateCircuit(true);
  render();
}

function buildAdjacency(forceAllClosed = false) {
  const adj = new Map();
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  };

  for (const w of state.wires) {
    link(w.fromTerminal, w.toTerminal);
  }

  for (const m of state.modules) {
    if (m.type === 'NBUS' || m.type === 'PEBUS') {
      for (let i = 1; i < m.terminals.length; i++) {
        link(m.terminals[0], m.terminals[i]);
      }
    }
    if (m.type === 'MCB' && (m.on || forceAllClosed)) {
      link(`${m.id}-in`, `${m.id}-out`);
    }
    if ((m.type === 'MAIN2P' || m.type === 'RCD') && (m.on || forceAllClosed)) {
      link(`${m.id}-Lin`, `${m.id}-Lout`);
      link(`${m.id}-Nin`, `${m.id}-Nout`);
    }
  }
  return adj;
}

function bfs(adj, start) {
  const visited = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const curr = queue.shift();
    for (const next of adj.get(curr) || []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}

function computeWiresReady() {
  const adj = buildAdjacency(true);
  const live = bfs(adj, 'in-L');
  const neutral = bfs(adj, 'in-N');
  const pe = bfs(adj, 'in-PE');

  for (const tId of live) {
    if (neutral.has(tId) || pe.has(tId)) return false;
  }

  const loads = state.modules.filter((m) => m.type === 'LOAD');
  if (loads.length === 0) return false;

  const breakerWatts = new Map();
  for (const m of loads) {
    const hasL = live.has(`${m.id}-L`);
    const hasN = neutral.has(`${m.id}-N`);
    const hasPE = pe.has(`${m.id}-PE`);
    if (!hasL || !hasN || (m.needsPE && !hasPE)) return false;

    for (const b of state.modules) {
      if (b.type === 'MCB' && live.has(`${b.id}-out`)) {
        if (bfs(adj, `${b.id}-out`).has(`${m.id}-L`)) {
          breakerWatts.set(b.id, (breakerWatts.get(b.id) || 0) + (m.watts || 0));
        }
      }
    }
  }

  for (const [bId, totalWatts] of breakerWatts.entries()) {
    const breaker = state.modules.find((m) => m.id === bId);
    if (breaker && totalWatts / 230 > breaker.ratingAmps) return false;
  }

  return true;
}

function simulateCircuit(dryRun = false) {
  const result = {
    liveTerminals: new Set(),
    neutralTerminals: new Set(),
    peTerminals: new Set(),
    poweredLoads: [],
    groundedLoads: [],
    energizedWireTypes: new Map(),
    leakTested: state.leakTested,
    fault: null,
  };

  if (!state.powerOn) return result;

  const adj = buildAdjacency(false);
  result.liveTerminals = bfs(adj, 'in-L');
  result.neutralTerminals = bfs(adj, 'in-N');
  result.peTerminals = bfs(adj, 'in-PE');

  for (const tId of result.liveTerminals) {
    if (result.neutralTerminals.has(tId) || result.peTerminals.has(tId)) {
      result.fault = { key: 'volt.faultShort', params: {} };
      if (!dryRun) {
        state.powerOn = false;
        state.trippedId = 'power';
        playTone(110, 'sawtooth', 0.4);
      }
      return result;
    }
  }

  for (const m of state.modules) {
    if (m.type === 'RCD' && m.on) {
      const rcdOutLive = result.liveTerminals.has(`${m.id}-Lout`);
      const rcdOutNeutral = result.neutralTerminals.has(`${m.id}-Nout`);
      if (rcdOutLive && !rcdOutNeutral) {
        if (!dryRun) {
          m.on = false;
          state.trippedId = m.id;
          playTone(160, 'square', 0.25);
        }
        result.fault = { key: 'volt.faultRcdNeutral', params: {} };
        return result;
      }
    }
  }

  const breakerWatts = new Map();
  for (const m of state.modules) {
    if (m.type === 'LOAD') {
      const hasL = result.liveTerminals.has(`${m.id}-L`);
      const hasN = result.neutralTerminals.has(`${m.id}-N`);
      const hasPE = result.peTerminals.has(`${m.id}-PE`);

      if (hasPE) result.groundedLoads.push(m.id);

      if (hasL && hasN) {
        if (m.needsPE && !hasPE) {
          result.fault = { key: 'volt.faultNoPe', params: { label: moduleLabel(m) } };
          if (!dryRun) {
            state.powerOn = false;
            state.trippedId = 'power';
            playTone(140, 'sawtooth', 0.35);
          }
          return result;
        }
        result.poweredLoads.push(m.id);

        for (const b of state.modules) {
          if (b.type === 'MCB' && b.on && result.liveTerminals.has(`${b.id}-out`)) {
            const subReach = bfs(adj, `${b.id}-out`);
            if (subReach.has(`${m.id}-L`)) {
              breakerWatts.set(b.id, (breakerWatts.get(b.id) || 0) + (m.watts || 0));
            }
          }
        }
      }
    }
  }

  for (const [bId, totalWatts] of breakerWatts.entries()) {
    const breaker = state.modules.find((m) => m.id === bId);
    const amps = totalWatts / 230;
    if (breaker && amps > breaker.ratingAmps) {
      if (!dryRun) {
        breaker.on = false;
        state.trippedId = bId;
        playTone(150, 'square', 0.3);
      }
      result.fault = {
        key: 'volt.faultOverload',
        params: {
          label: moduleLabel(breaker),
          amps: amps.toFixed(1),
          limit: breaker.ratingAmps,
        },
      };
      return result;
    }
  }

  // Mark energized wires for animation (only when no fault stopped power)
  for (const w of state.wires) {
    if (result.liveTerminals.has(w.fromTerminal) && result.liveTerminals.has(w.toTerminal)) {
      result.energizedWireTypes.set(w.id, 'live');
    } else if (
        result.poweredLoads.length > 0 &&
        result.neutralTerminals.has(w.fromTerminal) &&
        result.neutralTerminals.has(w.toTerminal)
    ) {
      result.energizedWireTypes.set(w.id, 'neutral');
    } else if (
        result.peTerminals.has(w.fromTerminal) &&
        result.peTerminals.has(w.toTerminal)
    ) {
      result.energizedWireTypes.set(w.id, 'pe');
    }
  }

  return result;
}

function handleTerminalTap(termId) {
  if (state.powerOn) {
    setVolt('volt.noTouchLive', {}, 'warn');
    state.safetyFlash = true;
    playTone(180, 'sawtooth', 0.2);
    render();
    setTimeout(() => {
      state.safetyFlash = false;
      const pBtn = document.getElementById('btn-power');
      if (pBtn && !computeWiresReady()) pBtn.classList.remove('pulse-ready');
    }, 900);
    return;
  }

  playTone(520, 'sine', 0.08);
  state.hintPair = null;
  state.hintRemoveWireId = null;

  if (!state.selectedTerminal) {
    state.selectedTerminal = termId;
    render();
    return;
  }

  if (state.selectedTerminal === termId) {
    state.selectedTerminal = null;
    pointerPreviewPos = null;
    setVoltText(ui('cancelSel'), 'info');
    render();
    return;
  }

  const from = state.selectedTerminal;
  const to = termId;
  state.selectedTerminal = null;
  pointerPreviewPos = null;

  const existingIdx = state.wires.findIndex(
      (w) =>
          (w.fromTerminal === from && w.toTerminal === to) ||
          (w.fromTerminal === to && w.toTerminal === from)
  );

  if (existingIdx >= 0) {
    state.wires.splice(existingIdx, 1);
    setVoltText(ui('wireRemoved'), 'info');
    playTone(300, 'triangle', 0.1);
  } else {
    state.wires.push({
      id: 'w_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      fromTerminal: from,
      toTerminal: to,
      color: state.selectedColor,
    });
    playTone(680, 'sine', 0.1);
  }

  render();
}

function handleWireRemove(wireId) {
  if (state.powerOn) {
    setVolt('volt.noTouchLive', {}, 'warn');
    state.safetyFlash = true;
    playTone(180, 'sawtooth', 0.2);
    render();
    return;
  }
  state.wires = state.wires.filter((w) => w.id !== wireId);
  state.hintRemoveWireId = null;
  state.hintPair = null;
  state.levelWon = false;
  setVoltText(ui('wireRemoved'), 'info');
  playTone(300, 'triangle', 0.1);
  render();
}

function triggerHint() {
  if (state.mode !== 'campaign') return;
  const lvl = LEVELS[state.levelIndex];
  state.hintRemoveWireId = null;

  if (lvl.id === 5) {
    const bridgeWire = state.wires.find(
        (w) =>
            (w.fromTerminal === 'mcb1-out' && w.toTerminal === 'kettle-L') ||
            (w.fromTerminal === 'kettle-L' && w.toTerminal === 'mcb1-out')
    );
    if (bridgeWire) {
      state.hintPair = null;
      state.hintRemoveWireId = bridgeWire.id;
      setVoltText(ui('level5RemoveBridge'), 'warn');
      playTone(540, 'sine', 0.12);
      render();
      return;
    }
  }

  for (const [a, b] of lvl.hintSteps) {
    const exists = state.wires.some(
        (w) =>
            (w.fromTerminal === a && w.toTerminal === b) ||
            (w.fromTerminal === b && w.toTerminal === a)
    );
    if (!exists) {
      state.hintPair = [a, b];
      const tA = getTerminalType(a);
      const tB = getTerminalType(b);
      if (tA === 'PE' || tB === 'PE') state.selectedColor = '#22c55e';
      else if (tA === 'N' || tB === 'N') state.selectedColor = '#3b82f6';
      else state.selectedColor = '#ef4444';

      setVolt(
          'volt.hintPair',
          { a: friendlyTermName(a), b: friendlyTermName(b) },
          'info'
      );
      playTone(600, 'sine', 0.12);
      render();
      return;
    }
  }
  state.hintPair = null;
  setVolt('volt.hintDone', {}, 'info');
  render();
}

async function evaluateAndRender(preserveVolt = false) {
  state.trippedId = null;
  const sim = simulateCircuit(false);
  state.lastSim = sim;

  if (sim.fault) {
    setVolt(sim.fault.key, sim.fault.params, 'error');
  } else if (state.mode === 'campaign' && !state.levelWon) {
    const lvl = LEVELS[state.levelIndex];
    if (lvl.checkWin(sim)) {
      state.levelWon = true;
      state.hintPair = null;
      const elapsed = Math.max(1, Math.round((Date.now() - state.levelStartTime) / 1000));
      const stars = elapsed <= 45 ? 3 : elapsed <= 90 ? 2 : 1;
      setVolt('volt.win', { sec: elapsed, stars: '⭐'.repeat(stars) }, 'success');
      playTone(523, 'sine', 0.12);
      setTimeout(() => playTone(659, 'sine', 0.12), 120);
      setTimeout(() => playTone(784, 'sine', 0.25), 240);

      const res = await saveLevelResult(lvl.id, stars, elapsed);
      state.progress = res.list;
      state.online = res.online;
    } else if (state.powerOn && !preserveVolt) {
      setVolt(
          lvl.requiresLeakTest && !state.leakTested ? 'volt.needLeakTest' : 'volt.powerCheck',
          {},
          'info'
      );
    }
  }

  render();
}

function renderLoadIcon(m, isPowered) {
  const key = `${m.id} ${m.labelKey || ''}`.toLowerCase();
  if (key.includes('lamp')) {
    return `
      <svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="24" r="17" fill="${isPowered ? '#fde047' : '#cbd5e1'}" stroke="${isPowered ? '#ca8a04' : '#64748b'}" stroke-width="3"/>
        ${isPowered ? '<path d="M32 2v5M8 24H3M61 24h-5M15 8l3 3M49 8l-3 3" stroke="#eab308" stroke-width="3" stroke-linecap="round"/>' : ''}
        <path d="M25 27c0-5 14-5 14 0m-7-3v14" stroke="${isPowered ? '#a16207' : '#475569'}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
        <rect x="24" y="42" width="16" height="10" rx="3" fill="#475569"/>
        <line x1="25" y1="46" x2="39" y2="46" stroke="#94a3b8" stroke-width="2"/>
      </svg>`;
  }
  if (key.includes('kettle')) {
    return `
      <svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true">
        ${isPowered ? '<path d="M25 14c-3-4 3-6 0-10M35 14c-3-4 3-6 0-10" stroke="#f97316" stroke-width="3" fill="none" stroke-linecap="round"/>' : ''}
        <path d="M18 22h24l4 28H14z" fill="${isPowered ? '#fdba74' : '#cbd5e1'}" stroke="#475569" stroke-width="3" stroke-linejoin="round"/>
        <path d="M42 26h7c4 0 6 3 6 7s-2 7-7 7h-3" fill="none" stroke="#475569" stroke-width="3" stroke-linecap="round"/>
        <circle cx="30" cy="40" r="4" fill="${isPowered ? '#ea580c' : '#94a3b8'}"/>
      </svg>`;
  }
  if (key.includes('tv')) {
    return `
      <svg width="54" height="52" viewBox="0 0 64 64" aria-hidden="true">
        <rect x="8" y="14" width="48" height="32" rx="4" fill="#1e293b" stroke="#475569" stroke-width="3"/>
        <rect x="13" y="19" width="38" height="22" rx="2" fill="${isPowered ? '#38bdf8' : '#334155'}"/>
        ${isPowered ? '<path d="M20 34l9-9 7 7 9-8" stroke="#e0f2fe" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' : ''}
        <line x1="22" y1="52" x2="42" y2="52" stroke="#475569" stroke-width="4" stroke-linecap="round"/>
        <line x1="32" y1="46" x2="32" y2="52" stroke="#475569" stroke-width="4"/>
      </svg>`;
  }
  if (key.includes('wash')) {
    return `
      <svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true">
        <rect x="12" y="10" width="40" height="44" rx="5" fill="#e2e8f0" stroke="#475569" stroke-width="3"/>
        <line x1="12" y1="20" x2="52" y2="20" stroke="#94a3b8" stroke-width="2"/>
        <circle cx="44" cy="15" r="2.5" fill="${isPowered ? '#22c55e' : '#94a3b8'}"/>
        <circle cx="32" cy="36" r="12" fill="${isPowered ? '#38bdf8' : '#64748b'}" stroke="#475569" stroke-width="3"/>
        <g class="${isPowered ? 'wash-spin' : ''}">
          <path d="M24 36c3-4 13 4 16 0" stroke="#f8fafc" stroke-width="3" fill="none" stroke-linecap="round"/>
        </g>
      </svg>`;
  }
  if (key.includes('oven')) {
    return `
      <svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true">
        <rect x="12" y="10" width="40" height="44" rx="5" fill="#cbd5e1" stroke="#475569" stroke-width="3"/>
        <circle cx="22" cy="16" r="2.5" fill="#334155"/>
        <circle cx="32" cy="16" r="2.5" fill="#334155"/>
        <circle cx="42" cy="16" r="2.5" fill="${isPowered ? '#ef4444' : '#334155'}"/>
        <rect x="18" y="25" width="28" height="22" rx="3" fill="${isPowered ? '#fb923c' : '#334155'}" stroke="#475569" stroke-width="2.5"/>
        ${isPowered ? '<line x1="22" y1="36" x2="42" y2="36" stroke="#fef08a" stroke-width="3" stroke-linecap="round"/>' : ''}
      </svg>`;
  }
  return `
    <svg width="50" height="50" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="14" y="14" width="36" height="36" rx="8" fill="#f8fafc" stroke="${isPowered ? '#22c55e' : '#64748b'}" stroke-width="3"/>
      <circle cx="32" cy="32" r="11" fill="#e2e8f0" stroke="#64748b" stroke-width="2"/>
      <circle cx="27" cy="32" r="3" fill="${isPowered ? '#16a34a' : '#334155'}"/>
      <circle cx="37" cy="32" r="3" fill="${isPowered ? '#16a34a' : '#334155'}"/>
    </svg>`;
}

function renderTerminalBtn(termId) {
  const pin = termId.split('-')[1];
  const tType = getTerminalType(termId);
  const isSel = state.selectedTerminal === termId;
  const isHint = state.hintPair && state.hintPair.includes(termId);
  return `
    <div class="term-wrap">
      <button type="button" class="terminal term-${tType} ${isSel ? 'selected' : ''} ${isHint ? 'hint' : ''}" data-term="${termId}" aria-label="${escapeHtml(friendlyTermName(termId))}">
        <span class="screw"></span>
      </button>
      <span class="t-name">${displayPinName(pin)}</span>
    </div>`;
}

function renderModuleCard(m, sim, pulseBreakers) {
  if (m.type === 'LOAD') {
    const isPowered = sim.poweredLoads.includes(m.id);
    const isGrounded = sim.groundedLoads.includes(m.id);
    return `
      <div class="module-card type-load ${isPowered ? 'is-powered' : ''}">
        <div class="mod-head">
          <div class="mod-title">${escapeHtml(moduleLabel(m))}</div>
          <div class="load-badges">
            <span class="status-chip ${isPowered ? 'on' : ''}">${isPowered ? ui('onBadge') : ui('offBadge')}</span>
            ${
        m.needsPE
            ? `<span class="status-chip ${isGrounded ? 'pe-ok' : 'pe-missing'}">${isGrounded ? ui('peOk') : ui('peNeed')}</span>`
            : ''
    }
          </div>
        </div>
        <div class="load-icon-wrap">${renderLoadIcon(m, isPowered)}</div>
        <div class="terminals-row">
          ${m.terminals.map(renderTerminalBtn).join('')}
        </div>
      </div>`;
  }

  if (m.type === 'MCB') {
    const isTripped = state.trippedId === m.id;
    const shouldPulse = pulseBreakers && !m.on;
    return `
      <div class="module-card type-mcb">
        <div class="terminals-row">${renderTerminalBtn(`${m.id}-out`)}</div>
        <div class="switch-body">
          <div class="mod-title">${escapeHtml(moduleLabel(m))}</div>
          <button type="button" class="breaker-toggle ${m.on ? 'on' : 'off'} ${isTripped ? 'tripped' : ''} ${shouldPulse ? 'pulse-ready' : ''}" data-toggle="${m.id}">
            ${m.on ? t('switchOn') : t('switchOff')}
          </button>
        </div>
        <div class="terminals-row">${renderTerminalBtn(`${m.id}-in`)}</div>
      </div>`;
  }

  if (m.type === 'MAIN2P' || m.type === 'RCD') {
    const isTripped = state.trippedId === m.id;
    const shouldPulse = pulseBreakers && !m.on;
    return `
      <div class="module-card type-${m.type.toLowerCase()}">
        <div class="terminals-row">
          ${renderTerminalBtn(`${m.id}-Lout`)}
          ${renderTerminalBtn(`${m.id}-Nout`)}
        </div>
        <div class="switch-body">
          <div class="mod-title">${escapeHtml(moduleLabel(m))}</div>
          <button type="button" class="breaker-toggle ${m.on ? 'on' : 'off'} ${isTripped ? 'tripped' : ''} ${shouldPulse ? 'pulse-ready' : ''}" data-toggle="${m.id}">
            ${m.on ? t('switchOn') : t('switchOff')}
          </button>
          ${m.type === 'RCD' ? `<button type="button" class="leak-btn" data-leak="${m.id}">${t('leakTest')}</button>` : ''}
        </div>
        <div class="terminals-row">
          ${renderTerminalBtn(`${m.id}-Lin`)}
          ${renderTerminalBtn(`${m.id}-Nin`)}
        </div>
      </div>`;
  }

  if (m.type === 'NBUS' || m.type === 'PEBUS') {
    const railClass = m.type === 'NBUS' ? 'rail-n' : 'rail-pe';
    return `
      <div class="module-card type-${m.type.toLowerCase()}">
        <div class="mod-head">
          <div class="mod-title">${escapeHtml(moduleLabel(m))}</div>
          <div class="mod-sub">${ui('busLinked')}</div>
        </div>
        <div class="terminals-row busbar-wrap">
          <div class="busbar-rail ${railClass}" aria-hidden="true"></div>
          ${m.terminals.map(renderTerminalBtn).join('')}
        </div>
      </div>`;
  }

  return `
    <div class="module-card type-${m.type.toLowerCase()}">
      <div class="mod-head">
        <div class="mod-title">⚡ ${escapeHtml(moduleLabel(m))}</div>
        <div class="mod-sub">${ui('supplySub')}</div>
      </div>
      <div class="terminals-row">
        ${m.terminals.map(renderTerminalBtn).join('')}
      </div>
    </div>`;
}

function renderAuthScreen() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card">
        <div class="auth-top-row">
          <div class="auth-badge">⚡ ${t('brandTitle')}</div>
          ${renderLangSwitcher()}
        </div>
        <h1>${t('authHeader')}</h1>
        <p class="auth-sub">${t('authSub')}</p>

        <div class="auth-tabs">
          <button id="tab-login" class="tab active">${t('tabLogin')}</button>
          <button id="tab-register" class="tab">${t('tabRegister')}</button>
        </div>

        <form id="auth-form" class="auth-form">
          <label>
            ${t('labelUsername')}
            <input id="auth-username" type="text" placeholder="${t('placeholderUsername')}" required minlength="3" />
          </label>
          <label id="display-name-wrap" class="hidden">
            ${t('labelDisplayName')}
            <input id="auth-display" type="text" placeholder="${t('placeholderDisplayName')}" />
          </label>
          <label>
            ${t('labelPassword')}
            <input id="auth-password" type="password" placeholder="${t('placeholderPassword')}" required minlength="4" />
          </label>
          <div id="auth-error" class="auth-error hidden"></div>
          <button type="submit" id="auth-submit" class="btn primary large">${t('btnLogin')}</button>
          <div id="auth-wake-note" class="auth-wake-note hidden">${ui('wakingServer')}</div>
        </form>
      </div>
    </div>
  `;

  bindLangSwitcher();

  let isRegister = false;
  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');
  const displayWrap = document.getElementById('display-name-wrap');
  const submitBtn = document.getElementById('auth-submit');
  const errorBox = document.getElementById('auth-error');
  const wakeNote = document.getElementById('auth-wake-note');

  tabLogin.onclick = () => {
    isRegister = false;
    tabLogin.classList.add('active');
    tabReg.classList.remove('active');
    displayWrap.classList.add('hidden');
    submitBtn.textContent = t('btnLogin');
    errorBox.classList.add('hidden');
  };

  tabReg.onclick = () => {
    isRegister = true;
    tabReg.classList.add('active');
    tabLogin.classList.remove('active');
    displayWrap.classList.remove('hidden');
    submitBtn.textContent = t('btnRegister');
    errorBox.classList.add('hidden');
  };

  document.getElementById('auth-form').onsubmit = async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');
    wakeNote.classList.add('hidden');
    submitBtn.disabled = true;

    const wakeTimer = setTimeout(() => {
      wakeNote.classList.remove('hidden');
    }, 3000);

    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value;
    const displayName = document.getElementById('auth-display').value.trim();

    try {
      const authData = isRegister
          ? await register(username, password, displayName || username)
          : await login(username, password);
      state.user = authData;
      loadLevel(0);
      syncAndLoadProgress().then((prog) => {
        state.progress = prog.list;
        state.online = prog.online;
        render();
      });
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
      submitBtn.disabled = false;
    } finally {
      clearTimeout(wakeTimer);
      wakeNote.classList.add('hidden');
    }
  };
}

function render() {
  if (!state.user) {
    renderAuthScreen();
    return;
  }

  const totalStars = state.progress.reduce((sum, p) => sum + (p.stars || 0), 0);
  const completedSet = new Set(state.progress.filter((p) => p.completed).map((p) => p.levelId));

  const wireColors = [
    { name: t('wireL'), hex: '#ef4444' },
    { name: t('wireN'), hex: '#3b82f6' },
    { name: t('wirePE'), hex: '#22c55e' },
  ];

  const sim = state.powerOn ? state.lastSim : {
    liveTerminals: new Set(),
    neutralTerminals: new Set(),
    peTerminals: new Set(),
    poweredLoads: [],
    groundedLoads: [],
    energizedWireTypes: new Map(),
    fault: null,
  };

  const wiresReady = computeWiresReady();
  const switches = state.modules.filter((m) => ['MCB', 'MAIN2P', 'RCD'].includes(m.type));
  const anySwitchOff = switches.some((m) => !m.on);
  const pulseBreakers = wiresReady && anySwitchOff && !state.levelWon;
  const pulsePower =
      state.safetyFlash ||
      (wiresReady && !anySwitchOff && !state.powerOn && !state.levelWon);

  const step1Done = wiresReady;
  const step2Done = wiresReady && !anySwitchOff && state.powerOn;
  const step3Done = state.levelWon || (state.mode === 'sandbox' && sim.poweredLoads.length > 0);

  const loadModules = state.modules.filter((m) => m.type === 'LOAD');
  const panelModules = state.modules.filter((m) => m.type !== 'LOAD');

  const bannerMessage =
      state.voltCustomText !== null
          ? escapeHtml(state.voltCustomText)
          : escapeHtml(t(state.voltKey, state.voltParams));

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="game-shell">
      <header class="topbar">
        <div class="brand">⚡ <strong>${t('brandTitle')}</strong></div>
        <div class="level-pills">
          ${LEVELS.map(
      (lvl, idx) => `
            <button class="pill ${state.mode === 'campaign' && state.levelIndex === idx ? 'active' : ''} ${completedSet.has(lvl.id) ? 'done' : ''}" data-lvl="${idx}">
              ${lvl.id}${completedSet.has(lvl.id) ? '★' : ''}
            </button>`
  ).join('')}
          <button class="pill sandbox-pill ${state.mode === 'sandbox' ? 'active' : ''}" id="btn-sandbox">${t('sandboxPill')}</button>
        </div>
        <div class="user-box">
          ${renderLangSwitcher()}
          <span class="status-dot ${state.online ? 'on' : 'off'}" title="${state.online ? t('syncOnline') : t('syncOffline')}"></span>
          <span>👷 ${escapeHtml(state.user.displayName)} (⭐ ${totalStars})</span>
          <button id="btn-logout" class="btn small">${t('logoutBtn')}</button>
        </div>
      </header>

      <div class="volt-banner ${state.voltMood}">
        <div class="volt-avatar">🤖</div>
        <div class="volt-text">
          <strong>${t('robotName')}</strong> ${bannerMessage}
        </div>
        <div class="volt-actions">
          ${state.mode === 'campaign' ? `<button id="btn-hint" class="btn">${t('hintBtn')}</button>` : ''}
          ${state.levelWon && state.levelIndex < LEVELS.length - 1 ? `<button id="btn-next" class="btn primary">${t('nextLevelBtn')}</button>` : ''}
        </div>
      </div>

      <div class="toolbar">
        <button id="btn-power" class="btn power-btn ${state.powerOn ? 'on' : 'off'} ${pulsePower ? 'pulse-ready' : ''}">
          ${state.powerOn ? t('powerOn') : t('powerOff')}
        </button>

        <div class="color-picker">
          ${wireColors
      .map(
          (c) => `
            <button class="color-btn ${state.selectedColor === c.hex ? 'active' : ''}" data-color="${c.hex}">
              <span class="swatch" style="background:${c.hex}"></span>${c.name}
            </button>`
      )
      .join('')}
        </div>

        <button id="btn-clear-wires" class="btn">${t('clearWires')}</button>

        ${
      state.mode === 'sandbox'
          ? `
          <div class="sandbox-controls">
            <button id="btn-add-mcb" class="btn">${t('addMcb')}</button>
            <button id="btn-add-rcd" class="btn">${t('addRcd')}</button>
            <button id="btn-save-board" class="btn primary">${t('saveBoard')}</button>
            <button id="btn-open-boards" class="btn">${t('myBoards')}</button>
          </div>`
          : ''
  }
      </div>

      <div class="guide-strip">
        <div class="guide-steps">
          <span class="guide-step ${step1Done ? 'done' : 'active'}">${ui('step1')}</span>
          <span class="guide-step ${step2Done ? 'done' : step1Done ? 'active' : ''}">${ui('step2')}</span>
          <span class="guide-step ${step3Done ? 'done' : step2Done ? 'active' : ''}">${ui('step3')}</span>
        </div>
        <div class="guide-tip ${state.selectedTerminal ? 'selecting' : ''}">
          ${
      state.selectedTerminal
          ? escapeHtml(ui('selectedTip', { from: friendlyTermName(state.selectedTerminal) }))
          : ui('tapTip')
  }
        </div>
      </div>

      <main class="board-area ${state.levelWon ? 'is-won' : ''}" id="board-area">
        <div class="board-stage" id="board-stage">
          <div class="zone-label zone-top">${ui('rowAppliances')}</div>

          <div class="loads-row">
            ${loadModules.map((m) => renderModuleCard(m, sim, false)).join('')}
          </div>

          <div class="din-rail">
            <div class="din-rail-track" aria-hidden="true"></div>
            ${panelModules.map((m) => renderModuleCard(m, sim, pulseBreakers)).join('')}
          </div>

          <div class="zone-label zone-panel">${ui('rowPanel')}</div>

          <svg class="wire-layer" id="wire-layer"></svg>
        </div>
      </main>

      ${
      state.showBoardsModal
          ? `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card">
            <h2>${t('savedBoardsTitle')}</h2>
            <div class="boards-list">
              ${
              state.savedBoards.length === 0
                  ? `<p>${t('noSavedBoards')}</p>`
                  : state.savedBoards
                      .map(
                          (b) => `
                    <div class="board-item">
                      <span><strong>${escapeHtml(b.title)}</strong> ${t('boardMeta', { modules: b.modules.length, wires: b.wires.length })}</span>
                      <div>
                        <button class="btn small primary" data-load-board="${b.id}">${t('openBtn')}</button>
                        <button class="btn small" data-del-board="${b.id}">${t('deleteBtn')}</button>
                      </div>
                    </div>`
                      )
                      .join('')
          }
            </div>
            <button id="btn-close-modal" class="btn">${t('closeBtn')}</button>
          </div>
        </div>`
          : ''
  }
    </div>
  `;

  drawWires();
  bindEvents();
  observeBoardSize();
}

function getTerminalCenter(stage, stageRect, termId) {
  const el = stage.querySelector(`[data-term="${termId}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    x: r.left - stageRect.left + r.width / 2,
    y: r.top - stageRect.top + r.height / 2,
  };
}

function isTopPanelPin(termId) {
  const pin = termId.split('-')[1];
  return pin === 'out' || pin === 'Lout' || pin === 'Nout';
}

function isLoadTerminal(termId) {
  const modId = termId.split('-')[0];
  const mod = state.modules.find((m) => m.id === modId);
  return mod?.type === 'LOAD';
}

function buildWirePath(p1, p2, fromId, toId, color) {
  const loadA = isLoadTerminal(fromId);
  const loadB = isLoadTerminal(toId);

  if (loadA !== loadB) {
    // Route smoothly through the open wiring space between Appliances and Breaker Panel
    const [topPt, botPt] = loadA ? [p1, p2] : [p2, p1];
    const dy = Math.abs(botPt.y - topPt.y);
    const pull = Math.max(50, dy * 0.54);
    return `M ${botPt.x} ${botPt.y} C ${botPt.x} ${botPt.y - pull}, ${topPt.x} ${topPt.y + pull}, ${topPt.x} ${topPt.y}`;
  }

  const dx = Math.abs(p1.x - p2.x);
  const topA = isTopPanelPin(fromId);
  const topB = isTopPanelPin(toId);

  if (topA || topB) {
    // Outgoing breaker jumpers arch neatly above the panel in the open middle lane
    const laneOffset = color === '#22c55e' ? 28 : color === '#3b82f6' ? 14 : 0;
    const minY = Math.min(p1.y, p2.y);
    const lift = Math.min(82, 34 + dx * 0.08 + laneOffset);
    return `M ${p1.x} ${p1.y} C ${p1.x} ${minY - lift}, ${p2.x} ${minY - lift}, ${p2.x} ${p2.y}`;
  }

  // Bottom-row wires dip neatly below the DIN rail, staggered by wire color
  const laneOffset = color === '#22c55e' ? 56 : color === '#3b82f6' ? 30 : 4;
  const maxY = Math.max(p1.y, p2.y);
  const dip = Math.min(126, Math.max(46, dx * 0.14) + laneOffset);
  return `M ${p1.x} ${p1.y} C ${p1.x} ${maxY + dip}, ${p2.x} ${maxY + dip}, ${p2.x} ${p2.y}`;
}

function drawWires() {
  const stage = document.getElementById('board-stage');
  const svg = document.getElementById('wire-layer');
  if (!stage || !svg) return;

  const stageRect = stage.getBoundingClientRect();
  svg.setAttribute('width', stageRect.width);
  svg.setAttribute('height', stageRect.height);
  svg.setAttribute('viewBox', `0 0 ${stageRect.width} ${stageRect.height}`);

  const fragments = [];

  if (state.hintPair) {
    const [a, b] = state.hintPair;
    const p1 = getTerminalCenter(stage, stageRect, a);
    const p2 = getTerminalCenter(stage, stageRect, b);
    if (p1 && p2) {
      const hintType = getTerminalType(a) === 'PE' || getTerminalType(b) === 'PE'
          ? '#22c55e'
          : getTerminalType(a) === 'N' || getTerminalType(b) === 'N'
              ? '#3b82f6'
              : '#ef4444';
      const d = buildWirePath(p1, p2, a, b, hintType);
      fragments.push(`<path class="wire-hint-guide" d="${d}" stroke="${hintType}" />`);
    }
  }

  const energizedMap = state.powerOn ? state.lastSim.energizedWireTypes : new Map();

  for (const w of state.wires) {
    const p1 = getTerminalCenter(stage, stageRect, w.fromTerminal);
    const p2 = getTerminalCenter(stage, stageRect, w.toTerminal);
    if (!p1 || !p2) continue;

    const d = buildWirePath(p1, p2, w.fromTerminal, w.toTerminal, w.color);
    const flowType = energizedMap.get(w.id);
    const flowClass =
        flowType === 'live'
            ? 'flow-live'
            : flowType === 'neutral'
                ? 'flow-neutral'
                : flowType === 'pe'
                    ? 'flow-pe'
                    : '';
    const removeHintClass = state.hintRemoveWireId === w.id ? 'wire-remove-hint' : '';

    fragments.push(`
      <g>
        <path class="wire-casing" d="${d}" />
        <path class="wire-core ${flowClass} ${removeHintClass}" d="${d}" stroke="${w.color}" />
        <path class="wire-hit" d="${d}" data-wire-id="${w.id}">
          <title>${escapeHtml(ui('removeWire'))}</title>
        </path>
      </g>
    `);
  }

  if (state.selectedTerminal && pointerPreviewPos) {
    const pStart = getTerminalCenter(stage, stageRect, state.selectedTerminal);
    if (pStart) {
      const midX = (pStart.x + pointerPreviewPos.x) / 2;
      const midY = Math.min(pStart.y, pointerPreviewPos.y) - 36;
      fragments.push(
          `<path class="wire-preview" d="M ${pStart.x} ${pStart.y} Q ${midX} ${midY} ${pointerPreviewPos.x} ${pointerPreviewPos.y}" stroke="${state.selectedColor}" />`
      );
    }
  }

  svg.innerHTML = fragments.join('');

  svg.querySelectorAll('[data-wire-id]').forEach((hit) => {
    hit.onclick = (e) => {
      e.stopPropagation();
      handleWireRemove(hit.dataset.wireId);
    };
  });
}

function observeBoardSize() {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  const stage = document.getElementById('board-stage');
  if (stage && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => drawWires());
    resizeObserver.observe(stage);
  }
}

function bindEvents() {
  bindLangSwitcher();

  document.querySelectorAll('[data-lvl]').forEach((btn) => {
    btn.onclick = () => loadLevel(Number(btn.dataset.lvl));
  });

  document.getElementById('btn-sandbox').onclick = () => enterSandbox();

  document.getElementById('btn-logout').onclick = () => {
    logout();
    state.user = null;
    state.progress = [];
    render();
  };

  document.getElementById('btn-power').onclick = () => {
    state.powerOn = !state.powerOn;
    state.selectedTerminal = null;
    state.safetyFlash = false;
    pointerPreviewPos = null;
    playTone(state.powerOn ? 440 : 280, 'triangle', 0.12);
    evaluateAndRender();
  };

  document.querySelectorAll('[data-color]').forEach((btn) => {
    btn.onclick = () => {
      state.selectedColor = btn.dataset.color;
      render();
    };
  });

  document.getElementById('btn-clear-wires').onclick = () => {
    if (state.powerOn) {
      setVolt('volt.turnOffFirst', {}, 'warn');
      state.safetyFlash = true;
      render();
      return;
    }
    state.wires = [];
    state.selectedTerminal = null;
    state.levelWon = false;
    clearVisualAlerts();
    pointerPreviewPos = null;
    render();
  };

  document.querySelectorAll('[data-term]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      handleTerminalTap(btn.dataset.term);
    };
  });

  const stage = document.getElementById('board-stage');
  if (stage) {
    stage.onclick = (e) => {
      if (state.selectedTerminal && !e.target.closest('button')) {
        state.selectedTerminal = null;
        pointerPreviewPos = null;
        render();
      }
    };
    stage.onpointermove = (e) => {
      if (!state.selectedTerminal || e.pointerType !== 'mouse') return;
      const r = stage.getBoundingClientRect();
      pointerPreviewPos = { x: e.clientX - r.left, y: e.clientY - r.top };
      drawWires();
    };
    stage.onpointerleave = () => {
      if (pointerPreviewPos) {
        pointerPreviewPos = null;
        drawWires();
      }
    };
  }

  document.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.onclick = () => {
      const mod = state.modules.find((m) => m.id === btn.dataset.toggle);
      if (mod) {
        mod.on = !mod.on;
        playTone(mod.on ? 500 : 320, 'square', 0.08);
        evaluateAndRender();
      }
    };
  });

  document.querySelectorAll('[data-leak]').forEach((btn) => {
    btn.onclick = () => {
      const rcd = state.modules.find((m) => m.id === btn.dataset.leak);
      if (!state.powerOn || !rcd || !rcd.on) {
        setVolt('volt.needRcdOnForTest', {}, 'warn');
        render();
        return;
      }
      rcd.on = false;
      state.leakTested = true;
      setVolt('volt.rcdTrippedOk', {}, 'success');
      playTone(220, 'square', 0.2);
      evaluateAndRender(true);
    };
  });

  const hintBtn = document.getElementById('btn-hint');
  if (hintBtn) hintBtn.onclick = triggerHint;

  const nextBtn = document.getElementById('btn-next');
  if (nextBtn) nextBtn.onclick = () => loadLevel(state.levelIndex + 1);

  const addMcb = document.getElementById('btn-add-mcb');
  if (addMcb) {
    addMcb.onclick = () => {
      const id = 'mcb_' + (state.modules.length + 1);
      state.modules.push({
        id,
        type: 'MCB',
        slot: state.modules.length,
        labelKey: 'mod.mcb_c16',
        ratingAmps: 16,
        on: false,
        terminals: [`${id}-in`, `${id}-out`],
      });
      render();
    };
  }

  const addRcd = document.getElementById('btn-add-rcd');
  if (addRcd) {
    addRcd.onclick = () => {
      const id = 'rcd_' + (state.modules.length + 1);
      state.modules.push({
        id,
        type: 'RCD',
        slot: state.modules.length,
        labelKey: 'mod.rcd',
        ratingAmps: 40,
        on: false,
        terminals: [`${id}-Lin`, `${id}-Nin`, `${id}-Lout`, `${id}-Nout`],
      });
      render();
    };
  }

  const saveBoardBtn = document.getElementById('btn-save-board');
  if (saveBoardBtn) {
    saveBoardBtn.onclick = async () => {
      const title = prompt(t('promptBoardTitle'), state.sandboxTitle || t('defaultBoardTitle'));
      if (!title) return;
      try {
        const saved = await saveSandboxBoard({
          id: state.sandboxBoardId,
          title,
          modules: state.modules.map((m) => ({
            id: m.id,
            type: m.type,
            slot: m.slot,
            label: moduleLabel(m),
            ratingAmps: m.ratingAmps || null,
          })),
          wires: state.wires,
        });
        state.sandboxBoardId = saved.id;
        state.sandboxTitle = saved.title;
        setVolt('volt.boardSaved', { title: saved.title }, 'success');
        render();
      } catch (err) {
        setVolt('volt.saveError', { error: err.message }, 'error');
        render();
      }
    };
  }

  const openBoardsBtn = document.getElementById('btn-open-boards');
  if (openBoardsBtn) {
    openBoardsBtn.onclick = async () => {
      try {
        state.savedBoards = await listSandboxBoards();
        state.showBoardsModal = true;
        render();
      } catch (err) {
        setVolt('volt.saveError', { error: err.message }, 'error');
        render();
      }
    };
  }

  const closeModalBtn = document.getElementById('btn-close-modal');
  if (closeModalBtn) {
    closeModalBtn.onclick = () => {
      state.showBoardsModal = false;
      render();
    };
  }

  const backdrop = document.getElementById('modal-backdrop');
  if (backdrop) {
    backdrop.onclick = (e) => {
      if (e.target === backdrop) {
        state.showBoardsModal = false;
        render();
      }
    };
  }

  document.querySelectorAll('[data-load-board]').forEach((btn) => {
    btn.onclick = () => {
      const b = state.savedBoards.find((item) => item.id === btn.dataset.loadBoard);
      state.showBoardsModal = false;
      if (b) enterSandbox(b);
    };
  });

  document.querySelectorAll('[data-del-board]').forEach((btn) => {
    btn.onclick = async () => {
      await deleteSandboxBoard(btn.dataset.delBoard);
      state.savedBoards = state.savedBoards.filter((item) => item.id !== btn.dataset.delBoard);
      render();
    };
  });
}

window.addEventListener('resize', drawWires);

(async function init() {
  setLang(getLang());
  if (state.user) {
    // Draw the game board immediately instead of a black screen while Render wakes up
    loadLevel(0);
    const res = await syncAndLoadProgress();
    state.progress = res.list;
    state.online = res.online;
    render();
  } else {
    renderAuthScreen();
  }
})();