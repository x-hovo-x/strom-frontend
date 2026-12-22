const TAU = Math.PI * 2;
const MAX_SAMPLES = 180;
const MAX_TIME = 100_000;

export const EXPERIMENTS = [
  {
    id: 'capacitor', icon: '▤', title: 'experiment_capacitor', summary: 'experiment_capacitorSummary', note: 'experiment_capacitorNote',
    chart: 'voltage', params: [
      { key: 'sourceVoltage', label: 'experiment_sourceVoltage', min: 1, max: 24, step: 0.5, unit: 'V', initial: 9 },
      { key: 'resistance', label: 'experiment_resistance', min: 10, max: 10000, step: 10, unit: 'Ω', initial: 1000 },
      { key: 'capacitanceMilliF', label: 'experiment_capacitance', min: 0.1, max: 20, step: 0.1, unit: 'mF', initial: 1 },
      { key: 'charging', label: 'experiment_chargeSwitch', type: 'boolean', initial: true },
    ],
  },
  {
    id: 'coil', icon: '∿', title: 'experiment_coil', summary: 'experiment_coilSummary', note: 'experiment_coilNote',
    chart: 'current', params: [
      { key: 'sourceVoltage', label: 'experiment_sourceVoltage', min: 1, max: 24, step: 0.5, unit: 'V', initial: 9 },
      { key: 'resistance', label: 'experiment_resistance', min: 1, max: 100, step: 1, unit: 'Ω', initial: 10 },
      { key: 'inductance', label: 'experiment_inductance', min: 0.05, max: 5, step: 0.05, unit: 'H', initial: 0.5 },
      { key: 'connected', label: 'experiment_coilSwitch', type: 'boolean', initial: true },
    ],
  },
  {
    id: 'induction', icon: '↻', title: 'experiment_induction', summary: 'experiment_inductionSummary', note: 'experiment_inductionNote',
    chart: 'voltage', params: [
      { key: 'turns', label: 'experiment_turns', min: 1, max: 2000, step: 1, unit: '', initial: 100 },
      { key: 'fieldTesla', label: 'experiment_magneticField', min: 0, max: 1, step: 0.01, unit: 'T', initial: 0.1 },
      { key: 'areaCm2', label: 'experiment_coilArea', min: 1, max: 1000, step: 1, unit: 'cm²', initial: 100 },
      { key: 'rotationRpm', label: 'experiment_rotationSpeed', min: 0, max: 3000, step: 10, unit: 'rpm', initial: 300 },
      { key: 'loadResistance', label: 'experiment_loadResistance', min: 1, max: 1000, step: 1, unit: 'Ω', initial: 100 },
    ],
  },
  {
    id: 'transformer', icon: '⟋', title: 'experiment_transformer', summary: 'experiment_transformerSummary', note: 'experiment_transformerNote',
    chart: 'voltage', params: [
      { key: 'supplyMode', label: 'experiment_supply', type: 'select', initial: 'ac', options: ['ac', 'dc'] },
      { key: 'primaryVoltageRms', label: 'experiment_primaryVoltage', min: 1, max: 24, step: 0.5, unit: 'V RMS', initial: 12 },
      { key: 'primaryTurns', label: 'experiment_primaryTurns', min: 10, max: 2000, step: 10, unit: 'turns', initial: 200 },
      { key: 'secondaryTurns', label: 'experiment_secondaryTurns', min: 10, max: 2000, step: 10, unit: 'turns', initial: 100 },
      { key: 'loadResistance', label: 'experiment_loadResistance', min: 1, max: 1000, step: 1, unit: 'Ω', initial: 20 },
    ],
  },
  {
    id: 'motor', icon: '⚙', title: 'experiment_motor', summary: 'experiment_motorSummary', note: 'experiment_motorNote',
    chart: 'speed', params: [
      { key: 'voltage', label: 'experiment_motorVoltage', min: 1, max: 12, step: 0.5, unit: 'V', initial: 6 },
      { key: 'resistance', label: 'experiment_resistance', min: 0.5, max: 20, step: 0.5, unit: 'Ω', initial: 3 },
      { key: 'inertia', label: 'experiment_inertia', min: 0.002, max: 0.1, step: 0.002, unit: 'kg·m²', initial: 0.01 },
      { key: 'friction', label: 'experiment_friction', min: 0.0005, max: 0.02, step: 0.0005, unit: 'N·m·s', initial: 0.002 },
      { key: 'loadTorque', label: 'experiment_loadTorque', min: 0, max: 0.2, step: 0.005, unit: 'N·m', initial: 0.02 },
    ],
  },
  {
    id: 'storage', icon: '▰', title: 'experiment_storage', summary: 'experiment_storageSummary', note: 'experiment_storageNote',
    chart: 'charge', params: [
      { key: 'capacityWh', label: 'experiment_capacity', min: 100, max: 10000, step: 100, unit: 'Wh', initial: 2000 },
      { key: 'chargePercent', label: 'experiment_initialCharge', min: 0, max: 100, step: 1, unit: '%', initial: 45 },
      { key: 'solarW', label: 'experiment_solarInput', min: 0, max: 2000, step: 25, unit: 'W', initial: 700 },
      { key: 'loadW', label: 'experiment_load', min: 0, max: 2000, step: 25, unit: 'W', initial: 500 },
      { key: 'timeScale', label: 'experiment_timeScale', type: 'select', initial: 600, options: [1, 60, 600], optionLabels: ['experiment_timeNormal', 'experiment_timeMinute', 'experiment_timeHour'] },
    ],
  },
];

const definitions = new Map(EXPERIMENTS.map(item => [item.id, item]));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const safeRatio = (numerator, denominator) => denominator > 0 ? numerator / denominator : 0;

function initialValues(kind, params) {
  if (kind === 'capacitor') return { capacitorVoltage: 0 };
  if (kind === 'coil') return { coilCurrent: 0 };
  if (kind === 'induction') return { angle: 0 };
  if (kind === 'transformer') return { phase: 0 };
  if (kind === 'motor') return { angularSpeed: 0 };
  if (kind === 'storage') return { chargeWh: params.capacityWh * params.chargePercent / 100 };
  return {};
}

function readValues(state) {
  const { kind, params: p, values: v } = state;
  if (kind === 'capacitor') {
    const capacitance = p.capacitanceMilliF / 1000;
    const voltage = v.capacitorVoltage;
    const current = p.charging ? (p.sourceVoltage - voltage) / p.resistance : -voltage / p.resistance;
    return { chartValue: voltage, voltage, current, energy: 0.5 * capacitance * voltage ** 2, timeConstant: p.resistance * capacitance };
  }
  if (kind === 'coil') {
    const current = v.coilCurrent;
    const coilVoltage = p.connected ? p.sourceVoltage - current * p.resistance : -current * p.resistance;
    return { chartValue: current, current, voltage: coilVoltage, energy: 0.5 * p.inductance * current ** 2, timeConstant: p.inductance / p.resistance };
  }
  if (kind === 'induction') {
    const angularSpeed = p.rotationRpm * TAU / 60;
    const peakVoltage = p.turns * p.fieldTesla * (p.areaCm2 / 10_000) * angularSpeed;
    const voltage = peakVoltage * Math.sin(v.angle);
    const current = voltage / p.loadResistance;
    return { chartValue: voltage, voltage, current, power: voltage * current, peakVoltage, rmsVoltage: peakVoltage / Math.sqrt(2), frequency: p.rotationRpm / 60, flux: p.fieldTesla * (p.areaCm2 / 10_000) * Math.cos(v.angle) };
  }
  if (kind === 'transformer') {
    const ratio = p.secondaryTurns / p.primaryTurns;
    const rmsVoltage = p.supplyMode === 'ac' ? p.primaryVoltageRms * ratio : 0;
    const voltage = p.supplyMode === 'ac' ? rmsVoltage * Math.sqrt(2) * Math.sin(v.phase) : 0;
    const current = safeRatio(rmsVoltage, p.loadResistance);
    const power = rmsVoltage * current;
    return { chartValue: voltage, voltage, rmsVoltage, turnsRatio: ratio, current, primaryCurrent: p.supplyMode === 'ac' ? safeRatio(power, p.primaryVoltageRms) : null, power, frequency: p.supplyMode === 'ac' ? 50 : 0 };
  }
  if (kind === 'motor') {
    const current = Math.max(0, (p.voltage - 0.05 * v.angularSpeed) / p.resistance);
    const torque = 0.05 * current;
    const outputTorque = Math.min(p.loadTorque, torque);
    const mechanicalPower = outputTorque * v.angularSpeed;
    return { chartValue: v.angularSpeed * 60 / TAU, speedRpm: v.angularSpeed * 60 / TAU, angularSpeed: v.angularSpeed, current, torque, mechanicalPower, electricalPower: p.voltage * current };
  }
  if (kind === 'storage') {
    const chargeWh = clamp(v.chargeWh, 0, p.capacityWh);
    return { chartValue: 100 * safeRatio(chargeWh, p.capacityWh), chargeWh, chargePercent: 100 * safeRatio(chargeWh, p.capacityWh), solarW: p.solarW, loadW: p.loadW, batteryPower: 0, gridPower: Math.max(0, p.loadW - p.solarW), curtailedSolar: Math.max(0, p.solarW - p.loadW) };
  }
  return { chartValue: 0 };
}

function record(state) {
  state.readings = readValues(state);
  state.samples.push({ time: state.time, value: state.readings.chartValue });
  if (state.samples.length > MAX_SAMPLES) state.samples.splice(0, state.samples.length - MAX_SAMPLES);
  return state;
}

export function createExperiment(kind) {
  const definition = definitions.get(kind);
  if (!definition) throw new RangeError(`Unknown experiment: ${kind}`);
  const params = Object.fromEntries(definition.params.map(parameter => [parameter.key, parameter.initial]));
  return record({ kind, params, values: initialValues(kind, params), time: 0, running: false, samples: [], readings: {} });
}

export function setExperimentParameter(state, key, value) {
  const definition = definitions.get(state?.kind);
  const parameter = definition?.params.find(item => item.key === key);
  if (!parameter) return state;
  const next = { ...state, params: { ...state.params }, values: { ...state.values }, samples: [...state.samples] };
  if (parameter.type === 'boolean') next.params[key] = Boolean(value);
  else if (parameter.type === 'select') {
    const option = parameter.options.find(item => String(item) === String(value));
    if (option === undefined) return state;
    next.params[key] = option;
  } else {
    if (typeof value === 'string' && value.trim() === '') return state;
    const number = Number(value);
    if (!Number.isFinite(number)) return state;
    next.params[key] = clamp(number, parameter.min, parameter.max);
  }
  if (state.kind === 'storage') {
    if (key === 'chargePercent') next.values.chargeWh = next.params.capacityWh * next.params.chargePercent / 100;
    if (key === 'capacityWh') next.values.chargeWh = clamp(next.values.chargeWh, 0, next.params.capacityWh);
  }
  return record(next);
}

export function setExperimentRunning(state, running) {
  return { ...state, running: Boolean(running) };
}

export function resetExperiment(state) {
  return createExperiment(state?.kind);
}

export function advanceExperiment(state, elapsedSeconds) {
  if (!state?.running) return state;
  const dt = clamp(finite(elapsedSeconds), 0, 60);
  if (dt <= 0 || state.time >= MAX_TIME) return { ...state, running: false };
  const next = { ...state, time: Math.min(MAX_TIME, state.time + dt), values: { ...state.values }, samples: [...state.samples] };
  const p = next.params;
  if (next.kind === 'capacitor') {
    const tau = p.resistance * p.capacitanceMilliF / 1000;
    const decay = Math.exp(-dt / tau);
    next.values.capacitorVoltage = p.charging
      ? p.sourceVoltage + (next.values.capacitorVoltage - p.sourceVoltage) * decay
      : next.values.capacitorVoltage * decay;
  } else if (next.kind === 'coil') {
    const tau = p.inductance / p.resistance;
    const decay = Math.exp(-dt / tau);
    const target = p.connected ? p.sourceVoltage / p.resistance : 0;
    next.values.coilCurrent = target + (next.values.coilCurrent - target) * decay;
  } else if (next.kind === 'induction') {
    next.values.angle = (next.values.angle + p.rotationRpm * TAU / 60 * dt) % TAU;
  } else if (next.kind === 'transformer') {
    next.values.phase = (next.values.phase + TAU * 50 * dt) % TAU;
  } else if (next.kind === 'motor') {
    const electricalDamping = 0.05 * 0.05 / p.resistance + p.friction;
    const forcing = 0.05 * p.voltage / p.resistance - p.loadTorque;
    const equilibrium = Math.max(0, forcing / electricalDamping);
    const timeConstant = p.inertia / electricalDamping;
    next.values.angularSpeed = Math.max(0, equilibrium + (next.values.angularSpeed - equilibrium) * Math.exp(-dt / timeConstant));
  } else if (next.kind === 'storage') {
    const hours = dt / 3600;
    const surplus = Math.max(0, p.solarW - p.loadW);
    const deficit = Math.max(0, p.loadW - p.solarW);
    const maxChargeInput = Math.max(0, (p.capacityWh - next.values.chargeWh) / (hours * 0.9));
    const chargeInput = Math.min(surplus, 500, maxChargeInput);
    const maxBatteryOutput = Math.min(500, next.values.chargeWh * 0.9 / hours);
    const batteryOutput = Math.min(deficit, maxBatteryOutput);
    next.values.chargeWh = clamp(next.values.chargeWh + chargeInput * hours * 0.9 - batteryOutput * hours / 0.9, 0, p.capacityWh);
    next.lastStorage = {
      batteryPower: batteryOutput > 0 ? batteryOutput : -chargeInput,
      gridPower: Math.max(0, deficit - batteryOutput),
      curtailedSolar: Math.max(0, surplus - chargeInput),
      unmetLoad: Math.max(0, deficit - batteryOutput),
      chargedInput: chargeInput,
    };
  }
  record(next);
  if (next.kind === 'storage' && next.lastStorage) {
    next.readings = { ...next.readings, ...next.lastStorage };
  }
  if (next.time >= MAX_TIME) next.running = false;
  return next;
}

export function experimentDefinition(kind) {
  return definitions.get(kind) || null;
}