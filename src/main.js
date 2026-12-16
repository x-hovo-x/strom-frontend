import './style.css';
import {
  getStoredUser,
  login,
  register,
  logout,
  syncAndLoadProgress,
  saveLevelResult,
  listSandboxBoards,
  saveSandboxBoard,
  deleteSandboxBoard,
} from './api.js';
import { LEVELS } from './levels.js';
import { SUPPORTED_LANGS, getLang, setLang, t } from './i18n.js';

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
  leakTested: false,
  modules: [],
  wires: [],
  sandboxBoardId: null,
  sandboxTitle: '',
  savedBoards: [],
  showBoardsModal: false,
  voltKey: 'volt.welcome',
  voltParams: {},
  voltMood: 'info',
  levelWon: false,
};

function moduleLabel(m) {
  return m.labelKey ? t(m.labelKey) : m.label;
}

function setVolt(key, params = {}, mood = 'info') {
  state.voltKey = key;
  state.voltParams = params;
  state.voltMood = mood;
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

function loadLevel(index) {
  const lvl = LEVELS[index];
  state.mode = 'campaign';
  state.levelIndex = index;
  state.levelStartTime = Date.now();
  state.powerOn = false;
  state.selectedTerminal = null;
  state.hintPair = null;
  state.leakTested = false;
  state.levelWon = false;
  state.modules = JSON.parse(JSON.stringify(lvl.modules));
  state.wires = JSON.parse(JSON.stringify(lvl.initialWires));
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

function enterSandbox(board = null) {
  state.mode = 'sandbox';
  state.powerOn = false;
  state.selectedTerminal = null;
  state.hintPair = null;
  state.leakTested = false;
  state.levelWon = false;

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
  render();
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

function simulateCircuit() {
  const result = {
    liveTerminals: new Set(),
    neutralTerminals: new Set(),
    peTerminals: new Set(),
    poweredLoads: [],
    groundedLoads: [],
    fault: null,
  };

  if (!state.powerOn) return result;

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
    if (m.type === 'MCB' && m.on) {
      link(`${m.id}-in`, `${m.id}-out`);
    }
    if ((m.type === 'MAIN2P' || m.type === 'RCD') && m.on) {
      link(`${m.id}-Lin`, `${m.id}-Lout`);
      link(`${m.id}-Nin`, `${m.id}-Nout`);
    }
  }

  const bfs = (start) => {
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
  };

  result.liveTerminals = bfs('in-L');
  result.neutralTerminals = bfs('in-N');
  result.peTerminals = bfs('in-PE');

  for (const tId of result.liveTerminals) {
    if (result.neutralTerminals.has(tId) || result.peTerminals.has(tId)) {
      result.fault = { key: 'volt.faultShort', params: {} };
      state.powerOn = false;
      playTone(110, 'sawtooth', 0.4);
      return result;
    }
  }

  for (const m of state.modules) {
    if (m.type === 'RCD' && m.on) {
      const rcdOutLive = result.liveTerminals.has(`${m.id}-Lout`);
      const rcdOutNeutral = result.neutralTerminals.has(`${m.id}-Nout`);
      if (rcdOutLive && !rcdOutNeutral) {
        m.on = false;
        result.fault = { key: 'volt.faultRcdNeutral', params: {} };
        playTone(160, 'square', 0.25);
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
          state.powerOn = false;
          playTone(140, 'sawtooth', 0.35);
          return result;
        }
        result.poweredLoads.push(m.id);

        for (const b of state.modules) {
          if (b.type === 'MCB' && b.on && result.liveTerminals.has(`${b.id}-out`)) {
            const subReach = bfs(`${b.id}-out`);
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
      breaker.on = false;
      result.fault = {
        key: 'volt.faultOverload',
        params: {
          label: moduleLabel(breaker),
          amps: amps.toFixed(1),
          limit: breaker.ratingAmps,
        },
      };
      playTone(150, 'square', 0.3);
      return result;
    }
  }

  return result;
}

function handleTerminalTap(termId) {
  if (state.powerOn) {
    setVolt('volt.noTouchLive', {}, 'warn');
    playTone(180, 'sawtooth', 0.2);
    render();
    return;
  }

  playTone(520, 'sine', 0.08);
  state.hintPair = null;

  if (!state.selectedTerminal) {
    state.selectedTerminal = termId;
    render();
    return;
  }

  if (state.selectedTerminal === termId) {
    state.selectedTerminal = null;
    render();
    return;
  }

  const from = state.selectedTerminal;
  const to = termId;
  state.selectedTerminal = null;

  const existingIdx = state.wires.findIndex(
      (w) =>
          (w.fromTerminal === from && w.toTerminal === to) ||
          (w.fromTerminal === to && w.toTerminal === from)
  );

  if (existingIdx >= 0) {
    state.wires.splice(existingIdx, 1);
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

function triggerHint() {
  if (state.mode !== 'campaign') return;
  const lvl = LEVELS[state.levelIndex];
  for (const [a, b] of lvl.hintSteps) {
    const exists = state.wires.some(
        (w) =>
            (w.fromTerminal === a && w.toTerminal === b) ||
            (w.fromTerminal === b && w.toTerminal === a)
    );
    if (!exists) {
      state.hintPair = [a, b];
      if (a.includes('PE') || b.includes('PE')) state.selectedColor = '#22c55e';
      else if (a.includes('N') || b.includes('N') || a.includes('nbus')) state.selectedColor = '#3b82f6';
      else state.selectedColor = '#ef4444';

      setVolt('volt.hintPair', { a, b }, 'info');
      playTone(600, 'sine', 0.12);
      render();
      return;
    }
  }
  setVolt('volt.hintDone', {}, 'info');
  render();
}

async function evaluateAndRender() {
  const sim = simulateCircuit();

  if (sim.fault) {
    setVolt(sim.fault.key, sim.fault.params, 'error');
  } else if (state.mode === 'campaign' && !state.levelWon) {
    const lvl = LEVELS[state.levelIndex];
    if (lvl.checkWin(sim)) {
      state.levelWon = true;
      const elapsed = Math.max(1, Math.round((Date.now() - state.levelStartTime) / 1000));
      const stars = elapsed <= 45 ? 3 : elapsed <= 90 ? 2 : 1;
      setVolt('volt.win', { sec: elapsed, stars: '⭐'.repeat(stars) }, 'success');
      playTone(523, 'sine', 0.12);
      setTimeout(() => playTone(659, 'sine', 0.12), 120);
      setTimeout(() => playTone(784, 'sine', 0.25), 240);

      const res = await saveLevelResult(lvl.id, stars, elapsed);
      state.progress = res.list;
      state.online = res.online;
    } else if (state.powerOn) {
      setVolt(
          lvl.requiresLeakTest && !state.leakTested ? 'volt.needLeakTest' : 'volt.powerCheck',
          {},
          'info'
      );
    }
  }

  render();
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
    submitBtn.disabled = true;

    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value;
    const displayName = document.getElementById('auth-display').value.trim();

    try {
      const authData = isRegister
          ? await register(username, password, displayName || username)
          : await login(username, password);
      state.user = authData;
      const prog = await syncAndLoadProgress();
      state.progress = prog.list;
      state.online = prog.online;
      loadLevel(0);
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
      submitBtn.disabled = false;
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
          <span>👷 ${state.user.displayName} (⭐ ${totalStars})</span>
          <button id="btn-logout" class="btn small">${t('logoutBtn')}</button>
        </div>
      </header>

      <div class="volt-banner ${state.voltMood}">
        <div class="volt-avatar">🤖</div>
        <div class="volt-text">
          <strong>${t('robotName')}</strong> ${t(state.voltKey, state.voltParams)}
        </div>
        <div class="volt-actions">
          ${state.mode === 'campaign' ? `<button id="btn-hint" class="btn">${t('hintBtn')}</button>` : ''}
          ${state.levelWon && state.levelIndex < LEVELS.length - 1 ? `<button id="btn-next" class="btn primary">${t('nextLevelBtn')}</button>` : ''}
        </div>
      </div>

      <div class="toolbar">
        <button id="btn-power" class="btn power-btn ${state.powerOn ? 'on' : 'off'}">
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

      <main class="board-area" id="board-area">
        <svg class="wire-layer" id="wire-layer"></svg>
        <div class="din-rail">
          ${state.modules
      .map(
          (m) => `
            <div class="module-card type-${m.type.toLowerCase()}">
              <div class="mod-title">${moduleLabel(m)}</div>
              <div class="terminals-grid">
                ${m.terminals
              .map((termId) => {
                const isSel = state.selectedTerminal === termId;
                const isHint = state.hintPair && state.hintPair.includes(termId);
                return `<button class="terminal ${isSel ? 'selected' : ''} ${isHint ? 'hint' : ''}" data-term="${termId}">
                      <span class="screw"></span>
                      <span class="t-name">${termId.split('-')[1]}</span>
                    </button>`;
              })
              .join('')}
              </div>
              ${
              ['MCB', 'MAIN2P', 'RCD'].includes(m.type)
                  ? `<button class="breaker-toggle ${m.on ? 'on' : 'off'}" data-toggle="${m.id}">
                      ${m.on ? t('switchOn') : t('switchOff')}
                    </button>`
                  : ''
          }
              ${
              m.type === 'RCD'
                  ? `<button class="leak-btn" data-leak="${m.id}">${t('leakTest')}</button>`
                  : ''
          }
            </div>`
      )
      .join('')}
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
                      <span><strong>${b.title}</strong> ${t('boardMeta', { modules: b.modules.length, wires: b.wires.length })}</span>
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
}

function drawWires() {
  const board = document.getElementById('board-area');
  const svg = document.getElementById('wire-layer');
  if (!board || !svg) return;

  const boardRect = board.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${boardRect.width} ${boardRect.height}`);

  const paths = state.wires
      .map((w) => {
        const elA = board.querySelector(`[data-term="${w.fromTerminal}"]`);
        const elB = board.querySelector(`[data-term="${w.toTerminal}"]`);
        if (!elA || !elB) return '';

        const rA = elA.getBoundingClientRect();
        const rB = elB.getBoundingClientRect();
        const x1 = rA.left - boardRect.left + rA.width / 2;
        const y1 = rA.top - boardRect.top + rA.height / 2;
        const x2 = rB.left - boardRect.left + rB.width / 2;
        const y2 = rB.top - boardRect.top + rB.height / 2;
        const cy = Math.max(y1, y2) + 45;

        return `<path d="M ${x1} ${y1} Q ${(x1 + x2) / 2} ${cy} ${x2} ${y2}"
                stroke="${w.color}" stroke-width="6" fill="none" stroke-linecap="round"
                class="${state.powerOn ? 'energized' : ''}" />`;
      })
      .join('');

  svg.innerHTML = paths;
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
      render();
      return;
    }
    state.wires = [];
    state.selectedTerminal = null;
    render();
  };

  document.querySelectorAll('[data-term]').forEach((btn) => {
    btn.onclick = () => handleTerminalTap(btn.dataset.term);
  });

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
      evaluateAndRender();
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
    const res = await syncAndLoadProgress();
    state.progress = res.list;
    state.online = res.online;
    loadLevel(0);
  } else {
    renderAuthScreen();
  }
})();