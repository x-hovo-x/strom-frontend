import {advanceExperiment, EXPERIMENTS, resetExperiment, setExperimentParameter, setExperimentRunning,} from '../physics/experiments.js';
import {escapeHtml as e, number, t} from './locales.js';

const readingRows = {
  capacitor: [['experiment_voltage', 'voltage', 'V'], ['experiment_current', 'current', 'A'], ['experiment_energy', 'energy', 'J'], ['experiment_timeConstant', 'timeConstant', 's']],
  coil: [['experiment_current', 'current', 'A'], ['experiment_coilVoltage', 'voltage', 'V'], ['experiment_inductanceEnergy', 'energy', 'J'], ['experiment_timeConstant', 'timeConstant', 's']],
  induction: [['experiment_inducedVoltage', 'voltage', 'V'], ['experiment_inducedCurrent', 'current', 'A'], ['experiment_generatedPower', 'power', 'W'], ['experiment_peakVoltage', 'peakVoltage', 'V'], ['experiment_rmsVoltage', 'rmsVoltage', 'V'], ['experiment_frequency', 'frequency', 'Hz'], ['experiment_magneticFlux', 'flux', 'Wb']],
  transformer: [['experiment_rmsVoltage', 'rmsVoltage', 'V'], ['experiment_turnsRatio', 'turnsRatio', ''], ['experiment_secondaryCurrent', 'current', 'A'], ['experiment_primaryCurrent', 'primaryCurrent', 'A'], ['experiment_transferPower', 'power', 'W']],
  motor: [['experiment_speed', 'speedRpm', 'rpm'], ['experiment_current', 'current', 'A'], ['experiment_torque', 'torque', 'N·m'], ['experiment_mechanicalPower', 'mechanicalPower', 'W'], ['experiment_electricalPower', 'electricalPower', 'W']],
  storage: [['experiment_charge', 'chargePercent', '%'], ['experiment_batteryPower', 'batteryPower', 'W'], ['experiment_gridPower', 'gridPower', 'W'], ['experiment_curtailedSolar', 'curtailedSolar', 'W']],
};

function formatted(value, digits = 3) {
  return Number.isFinite(value) ? number(value, digits) : '—';
}

function controlsHtml(definition, model) {
  return definition.params.map(parameter => {
    const value = model.params[parameter.key];
    if (parameter.type === 'boolean') {
      return `<label class="experiment-toggle"><input type="checkbox" data-experiment-param="${parameter.key}" ${value ? 'checked' : ''}><span>${t(parameter.label)}</span></label>`;
    }
    if (parameter.type === 'select') {
      return `<label class="field">${t(parameter.label)}<select data-experiment-param="${parameter.key}">${parameter.options.map((option, index) => `<option value="${option}" ${option === value ? 'selected' : ''}>${t(parameter.optionLabels?.[index] || (option === 'ac' ? 'experimentAc' : 'experimentDc'))}</option>`).join('')}</select></label>`;
    }
    return `<label class="field experiment-control">${t(parameter.label)}${parameter.unit ? ` <small>(${e(parameter.unit)})</small>` : ''}<input data-experiment-param="${parameter.key}" type="number" min="${parameter.min}" max="${parameter.max}" step="${parameter.step}" value="${e(value)}"></label>`;
  }).join('');
}

function diagramSvg(kind, model) {
  const label = value => e(t(value));
  const angle = kind === 'induction' ? (model.values.angle * 180 / Math.PI) % 360 : 0;
  const rotorAngle = kind === 'motor' ? (model.time * 180) % 360 : 0;
  const charge = kind === 'storage' ? model.readings.chargePercent : 0;
  const start = `<svg class="experiment-diagram-art" viewBox="0 0 640 230" role="img" aria-label="${e(t('experimentDiagram'))}" focusable="false"><defs><linearGradient id="experiment-panel" x2="0" y2="1"><stop stop-color="#f9fcff"/><stop offset="1" stop-color="#edf4f8"/></linearGradient></defs><rect x="1" y="1" width="638" height="228" rx="16" fill="url(#experiment-panel)" stroke="#d7e3eb"/>`;
  let drawing = '';
  if (kind === 'capacitor') drawing = `<g stroke="#526a84" stroke-width="4" fill="none"><path d="M80 112h78m0 0V60h164v52m0 0h82m0 0v52H158v-52"/><path d="M232 91v42m22-42v42" stroke="#d79432" stroke-width="6"/><path d="M188 112h14"/><path d="m195 104-10 8 10 8" fill="#526a84"/></g><circle cx="158" cy="112" r="7" fill="#f0b949"/><text x="88" y="93">${label('experimentSource')}</text><text x="264" y="83">R</text><text x="220" y="158">C</text><text x="409" y="118">U = R × I</text>`;
  if (kind === 'coil') drawing = `<g stroke="#526a84" stroke-width="4" fill="none"><path d="M72 115h100v-28h18m0 0c0-26 38-26 38 0s38 26 38 0 38-26 38 0v28h116v51H172v-51"/><path d="M171 115h18"/><path d="m177 107-10 8 10 8" fill="#526a84"/></g><path d="M190 87c0-24 34-24 34 0s34 24 34 0 34-24 34 0" fill="none" stroke="#d28a3c" stroke-width="6"/><text x="86" y="94">${label('experimentSource')}</text><text x="248" y="157">L</text><text x="408" y="112">U<tspan baseline-shift="sub">L</tspan> = L dI/dt</text>`;
  if (kind === 'induction') drawing = `<rect x="85" y="77" width="72" height="70" rx="12" fill="#d66d70"/><rect x="157" y="77" width="72" height="70" rx="12" fill="#5472bc"/><text x="113" y="120" fill="white">N</text><text x="185" y="120" fill="white">S</text><g transform="rotate(${angle} 345 112)" fill="none" stroke="#c78238" stroke-width="6"><rect x="292" y="67" width="106" height="90" rx="12"/><path d="M300 79h90m-90 18h90m-90 18h90m-90 18h90" stroke-width="2"/></g><path d="M398 112h25m52 0h28" stroke="#526a84" stroke-width="4"/><rect x="423" y="96" width="54" height="32" rx="5" fill="#fff" stroke="#526a84" stroke-width="3"/><path d="m430 112 8-7 8 14 8-14 8 14 8-7" fill="none" stroke="#526a84" stroke-width="2"/><path d="m493 103 12 9-12 9" fill="none" stroke="#526a84" stroke-width="4"/><text x="260" y="191">Φ = BA cos(ωt)</text><text x="440" y="91">R</text><text x="520" y="95">${label('experimentOutput')}</text>`;
  if (kind === 'transformer') drawing = `<path d="M280 48v134m18-134v134" stroke="#6e8295" stroke-width="8"/><g fill="none" stroke="#cc8841" stroke-width="5"><path d="M142 71c-48 0-48 32 0 32s48 32 0 32  -48 32 0 32"/><path d="M438 71c48 0 48 32 0 32s-48 32 0 32 48 32 0 32"/></g><path d="M65 118h40m66 0h85m36 0h85m66 0h42" stroke="#526a84" stroke-width="4"/><text x="122" y="54">N₁</text><text x="431" y="54">N₂</text><text x="66" y="99">${label('experimentSource')}</text><text x="503" y="99">${label('experimentLoad')}</text><text x="257" y="207">U₂/U₁ = N₂/N₁</text>`;
  if (kind === 'motor') drawing = `<rect x="87" y="70" width="86" height="93" rx="18" fill="#df7578"/><rect x="467" y="70" width="86" height="93" rx="18" fill="#647bc0"/><text x="119" y="120" fill="white">N</text><text x="499" y="120" fill="white">S</text><g transform="rotate(${rotorAngle} 320 116)"><circle cx="320" cy="116" r="56" fill="#fff" stroke="#546b83" stroke-width="5"/><path d="M320 58v116M262 116h116" stroke="#cc8a40" stroke-width="8"/><circle cx="320" cy="116" r="11" fill="#55718d"/></g><path d="M377 116h61" stroke="#526a84" stroke-width="5"/><text x="406" y="99">${label('experimentLoad')}</text><text x="273" y="208">τ = kₜ I · Gegen-EMK</text>`;
  if (kind === 'storage') drawing = `<circle cx="95" cy="103" r="31" fill="#f0bb51"/><path d="M95 53v-16m0 132v-16M45 103H29m132 0h-16M60 68 48 56m94 94-12-12m0-70 12-12m-94 94-12-12" stroke="#e1a638" stroke-width="5"/><path d="m176 102 28-23h105l28 23v70H176z" fill="#587bb2" stroke="#405c90" stroke-width="4"/><path d="M205 83v91m35-91v91m35-91v91M180 119h151m-151 29h151" stroke="#b6c8df" stroke-width="2"/><rect x="416" y="63" width="118" height="119" rx="12" fill="#fff" stroke="#61758b" stroke-width="4"/><rect x="457" y="51" width="36" height="12" rx="3" fill="#61758b"/><rect x="427" y="157" width="96" height="15" rx="5" fill="#e6edf2"/><rect x="427" y="157" width="${96 * clampPercent(charge) / 100}" height="15" rx="5" fill="#3fa887"/><path d="M340 119h67" stroke="#526a84" stroke-width="4"/><path d="m398 110 12 9-12 9" fill="none" stroke="#526a84" stroke-width="4"/><text x="67" y="158">${label('experimentSource')}</text><text x="448" y="201">${label('experimentOutput')}</text>`;
  return `${start}${drawing}</svg>`;
}

function clampPercent(value) {
  return Math.min(100, Math.max(0, Number(value) || 0));
}

function readingsHtml(kind, readings) {
  const rows = readingRows[kind] || [];
  const time = `<div class="experiment-reading"><span>${t('experimentTime')}</span><strong>${formatted(readings._time, 2)} <small>s</small></strong></div>`;
  return `${time}${rows.map(([label, key, unit]) => `<div class="experiment-reading"><span>${t(label)}</span><strong>${formatted(readings[key], key === 'chargePercent' ? 1 : 4)}${unit ? ` <small>${e(unit)}</small>` : ''}</strong></div>`).join('')}`;
}

function plotSvg(definition, model) {
  const width = 640;
  const height = 220;
  const left = 54;
  const right = 18;
  const top = 18;
  const bottom = 38;
  const waveform = definition.id === 'transformer' || definition.id === 'induction';
  const frequency = definition.id === 'transformer' ? 50 : model.readings.frequency;
  const period = frequency > 0 ? 1 / frequency : 1;
  const samples = waveform
    ? Array.from({ length: 65 }, (_, index) => ({
      time: period * index / 64,
      value: definition.id === 'transformer'
        ? model.readings.rmsVoltage * Math.sqrt(2) * Math.sin(TAU * index / 64)
        : model.readings.peakVoltage * Math.sin(TAU * index / 64),
    }))
    : model.samples;
  const values = samples.map(sample => sample.value).filter(Number.isFinite);
  const maxMagnitude = Math.max(1e-9, ...values.map(value => Math.abs(value)));
  const min = values.some(value => value < 0) ? -maxMagnitude * 1.15 : 0;
  const max = maxMagnitude * 1.15;
  const span = max - min || 1;
  const firstTime = samples[0]?.time || 0;
  const lastTime = waveform ? period : Math.max(model.time, samples.at(-1)?.time || 0, 0.001);
  const duration = Math.max(0.001, lastTime - firstTime);
  const points = samples.map((sample, index) => {
    const fraction = waveform ? index / (samples.length - 1) : (sample.time - firstTime) / duration;
    const x = left + fraction * (width - left - right);
    const y = top + (max - sample.value) / span * (height - top - bottom);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const zeroY = top + (max / span) * (height - top - bottom);
  const timeUnit = definition.id === 'transformer' ? 'ms' : 's';
  const timeScale = definition.id === 'transformer' ? 1000 : 1;
  const firstLabel = formatted(firstTime * timeScale, 2);
  const lastLabel = formatted(lastTime * timeScale, 2);
  return `<svg class="experiment-plot-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${e(t('experimentPlot'))}: ${e(t(definition.chart === 'current' ? 'experiment_plot_current' : definition.chart === 'speed' ? 'experiment_plot_speed' : definition.chart === 'charge' ? 'experiment_plot_charge' : 'experiment_plot_voltage'))}"><path d="M${left} ${top}V${height - bottom}H${width - right}" fill="none" stroke="#9eb0c0" stroke-width="2"/><path d="M${left} ${zeroY.toFixed(1)}H${width - right}" stroke="#d9e2e8" stroke-dasharray="5 5"/><polyline points="${points}" fill="none" stroke="#318e81" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><text x="${left}" y="${height - 10}">${firstLabel} ${timeUnit}</text><text x="${width - right}" y="${height - 10}" text-anchor="end">${lastLabel} ${timeUnit}</text><text x="${left - 8}" y="${top + 8}" text-anchor="end">${formatted(max, 3)}</text><text x="${left - 8}" y="${height - bottom}" text-anchor="end">${formatted(min, 3)}</text></svg>`;
}

function selectedExperimentHtml(kind, model) {
  const definition = EXPERIMENTS.find(item => item.id === kind) || EXPERIMENTS[0];
  const readings = { ...model.readings, _time: model.time };
  return `<section class="experiment-detail" aria-labelledby="experiment-title"><div class="experiment-detail-heading"><div><span class="eyebrow">${t('experimentDiagram')}</span><h2 id="experiment-title">${t(definition.title)}</h2><p>${t(definition.summary)}</p></div><div class="button-row"><button class="primary" data-experiment-action="toggle">${model.running ? `Ⅱ ${t('experimentPause')}` : `▶ ${t('experimentRun')}`}</button><button data-experiment-action="reset">↻ ${t('experimentReset')}</button></div></div><div class="experiment-art">${diagramSvg(kind, model)}</div><p class="experiment-note">ⓘ ${t(definition.note)}</p><div class="experiment-workbench"><section class="panel experiment-controls"><h3>${t('experimentControls')}</h3><div class="experiment-control-list">${controlsHtml(definition, model)}</div></section><section class="panel experiment-measurements"><h3>${t('experimentMeasurements')}</h3><div class="experiment-reading-grid">${readingsHtml(kind, readings)}</div></section></div><section class="panel experiment-plot"><h3>${t('experimentPlot')} · ${t(definition.chart === 'current' ? 'experiment_plot_current' : definition.chart === 'speed' ? 'experiment_plot_speed' : definition.chart === 'charge' ? 'experiment_plot_charge' : 'experiment_plot_voltage')}</h3>${plotSvg(definition, model)}</section></section>`;
}

export function experimentsHtml(state) {
  const selected = state.experimentKind || EXPERIMENTS[0].id;
  const model = state.experiments[selected];
  return `<div class="workspace-heading"><button class="text-button" data-action="experiment-return">← ${t('experimentBack')}</button><span class="sync-label">${t('experiments')}</span></div><header class="page-heading experiment-intro"><span class="eyebrow">${t('experiments')}</span><h1>${t('experiments')}</h1><p>${t('experimentIntro')}</p></header><nav class="experiment-tabs" aria-label="${t('experimentSelect')}">${EXPERIMENTS.map(item => `<button id="experiment-tab-${item.id}" class="experiment-tab ${item.id === selected ? 'active' : ''}" data-experiment-select="${item.id}" aria-pressed="${item.id === selected}"><span aria-hidden="true">${item.icon}</span><strong>${t(item.title)}</strong></button>`).join('')}</nav>${selectedExperimentHtml(selected, model)}`;
}

const cleanups = new WeakMap();

export function disposeExperiments(root) {
  cleanups.get(root)?.();
  cleanups.delete(root);
}

export function bindExperiments(root, state, { render }) {
  disposeExperiments(root);
  const update = () => {
    const model = state.experiments[state.experimentKind];
    const definition = EXPERIMENTS.find(item => item.id === state.experimentKind) || EXPERIMENTS[0];
    const readings = root.querySelector('.experiment-reading-grid');
    const plot = root.querySelector('.experiment-plot-svg');
    const art = root.querySelector('.experiment-art');
    if (readings) readings.innerHTML = readingsHtml(state.experimentKind, { ...model.readings, _time: model.time });
    if (plot) plot.outerHTML = plotSvg(definition, model);
    if (art) art.innerHTML = diagramSvg(state.experimentKind, model);
    const toggle = root.querySelector('[data-experiment-action="toggle"]');
    if (toggle) toggle.innerHTML = model.running ? `Ⅱ ${t('experimentPause')}` : `▶ ${t('experimentRun')}`;
  };
  const onSelect = event => {
    const button = event.target.closest('[data-experiment-select]');
    if (!button) return;
    const current = state.experiments[state.experimentKind];
    state.experiments[state.experimentKind] = setExperimentRunning(current, false);
    state.experimentKind = button.dataset.experimentSelect;
    render();
  };
  const onAction = event => {
    const button = event.target.closest('[data-experiment-action]');
    if (!button) return;
    const model = state.experiments[state.experimentKind];
    if (button.dataset.experimentAction === 'toggle') {
      state.experiments[state.experimentKind] = setExperimentRunning(model, !model.running);
    } else if (button.dataset.experimentAction === 'reset') {
      state.experiments[state.experimentKind] = resetExperiment(model);
    }
    update();
  };
  const onParameter = event => {
    const input = event.target.closest('[data-experiment-param]');
    if (!input) return;
    const value = input.type === 'checkbox' ? input.checked : input.value;
    const model = state.experiments[state.experimentKind];
    const updated = setExperimentParameter(model, input.dataset.experimentParam, value);
    if (updated === model) {
      if (input.type === 'number') input.value = model.params[input.dataset.experimentParam];
      return;
    }
    state.experiments[state.experimentKind] = updated;
    if (input.type !== 'checkbox' && input.tagName !== 'SELECT') input.value = updated.params[input.dataset.experimentParam];
    update();
  };
  const onVisibility = () => {
    if (document.hidden) {
      const current = state.experiments[state.experimentKind];
      state.experiments[state.experimentKind] = setExperimentRunning(current, false);
      update();
      return;
    }
    render();
  };
  const onRunControl = event => {
    if (event.target.closest('[data-experiment-action="toggle"], [data-experiment-action="reset"]')) tick();
  };
  root.addEventListener('click', onSelect);
  root.addEventListener('click', onAction);
  root.addEventListener('click', onRunControl);
  root.addEventListener('change', onParameter);
  document.addEventListener('visibilitychange', onVisibility);

  let timer = null;
  let lastTick = 0;
  const tick = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
    const model = state.experiments[state.experimentKind];
    if (!model.running || document.hidden) return;
    lastTick = performance.now();
    timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1, Math.max(0, (now - lastTick) / 1000));
      lastTick = now;
      const current = state.experiments[state.experimentKind];
      const timeScale = current.kind === 'storage' ? current.params.timeScale : 1;
      state.experiments[state.experimentKind] = advanceExperiment(current, dt * timeScale);
      update();
      if (!state.experiments[state.experimentKind].running && timer !== null) { clearInterval(timer); timer = null; }
    }, 100);
  };
  tick();
  cleanups.set(root, () => {
    if (timer !== null) clearInterval(timer);
    root.removeEventListener('click', onSelect);
    root.removeEventListener('click', onAction);
    root.removeEventListener('click', onRunControl);
    root.removeEventListener('change', onParameter);
    document.removeEventListener('visibilitychange', onVisibility);
  });
}