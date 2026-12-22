export const ROOMS = Object.freeze(['living', 'kitchen', 'bedroom', 'bathroom', 'hallway', 'garage', 'garden']);

const DEFAULT_ENVIRONMENT = Object.freeze({motion: false, dark: false, temperature: 18, door: false, security: true, solar: 0.7});
const LOAD_POWER = Object.freeze({light: 10, heater: 1000, alarm: 15, blinds: 5});
const ACTIONS = Object.keys(LOAD_POWER);
const TYPES = [...ACTIONS, 'solar', 'storage'];
const SENSORS = ['motion', 'dark', 'temperature', 'door'];
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const bounded = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const identifier = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 80;
const key = (room, action) => `${room}:${action}`;

/* Standalone, instantaneous model; powers are positive W. Rules OR per room/action
 * and replace enabled (the manual fallback: lights on, other loads off). Alarms
 * and door rules require security. Blinds on means closed, off means open.
 * Temperature uses threshold, defaulting to targetTemperature. No time, DOM or
 * localization is involved. Solar/storage default enabled; each panel yields
 * 200 W * solar (0..1), each battery supplies up to 100 W of the solar deficit.
 * totalPower is load demand, solarPower is gross generation, batteryPower is
 * discharge, gridPower is nonnegative import. Solar surplus is unused, not sold.
 * Storage has a fixed reserve: no charging, depletion or persistence of energy;
 * warnings contain {code, params?}, including storageFixedReserve when installed.
 * Inputs are bounded to 128 devices, 256 rules, 80-character IDs, temperatures
 * -50..60 °C and targetTemperature 5..35 °C. Invalid entries are warned/ignored;
 * invalid structures and disconnected rules cannot complete missions.
 */
function legacyCreateHome() {
  return {devices: [], rules: [], environment: {...DEFAULT_ENVIRONMENT}, targetTemperature: 21};
}

function readEnvironment(input, fallback, warnings) {
  const environment = {...fallback};
  if (input === undefined) return environment;
  if (!object(input)) {
    warnings.push({code: 'invalidEnvironment'});
    return environment;
  }
  for (const field of Object.keys(DEFAULT_ENVIRONMENT)) {
    const value = input[field];
    if (value === undefined) continue;
    const valid = field === 'temperature' ? bounded(value, -50, 60)
      : field === 'solar' ? bounded(value, 0, 1) : typeof value === 'boolean';
    if (valid) environment[field] = value;
    else {
      warnings.push({code: 'invalidEnvironment', params: {field}});
      if (field === 'solar' && Number.isFinite(value)) environment.solar = Math.max(0, Math.min(1, value));
    }
  }
  return environment;
}

function normalize(home, override) {
  const warnings = [];
  if (!object(home)) {
    warnings.push({code: 'invalidHome'});
    home = {};
  }
  let targetTemperature = home.targetTemperature === undefined ? 21 : home.targetTemperature;
  if (!bounded(targetTemperature, 5, 35)) {
    warnings.push({code: 'invalidTargetTemperature'});
    targetTemperature = 21;
  }
  const environment = readEnvironment(override, readEnvironment(home.environment, DEFAULT_ENVIRONMENT, warnings), warnings);
  const readList = (name, limit, accepts) => {
    if (!Array.isArray(home[name])) {
      warnings.push({code: 'invalidHome', params: {field: name}});
      return [];
    }
    if (home[name].length > limit) warnings.push({code: 'homeLimit', params: {field: name, limit}});
    const ids = new Set();
    const entries = [];
    for (let index = 0; index < Math.min(home[name].length, limit); index++) {
      const entry = home[name][index];
      if (!object(entry) || !identifier(entry.id) || ids.has(entry.id) || !ROOMS.includes(entry.room) || !accepts(entry)) {
        warnings.push({code: name === 'devices' ? 'invalidDevice' : 'invalidRule', params: {index}});
        continue;
      }
      ids.add(entry.id);
      entries.push({...entry});
    }
    return entries;
  };
  const devices = readList('devices', 128, (entry) => TYPES.includes(entry.type)
    && (entry.enabled === undefined || typeof entry.enabled === 'boolean'));
  const rules = readList('rules', 256, (entry) => SENSORS.includes(entry.sensor) && ACTIONS.includes(entry.action)
    && (entry.andDark === undefined || typeof entry.andDark === 'boolean')
    && (entry.threshold === undefined || bounded(entry.threshold, -50, 60)));
  const installed = new Set(devices.map(({room, type}) => key(room, type)));
  const grouped = new Map();
  for (const rule of rules) {
    const target = key(rule.room, rule.action);
    if (!installed.has(target)) {
      warnings.push({code: 'disconnectedRule', params: {id: rule.id}});
      continue;
    }
    if (!grouped.has(target)) grouped.set(target, []);
    grouped.get(target).push({...rule, threshold: rule.threshold ?? targetTemperature});
  }
  const valid = warnings.length === 0;
  if (devices.some(({type}) => type === 'storage')) warnings.push({code: 'storageFixedReserve'});
  return {devices, rules, grouped, environment, targetTemperature, warnings, valid};
}

function condition(rule, environment) {
  if (rule.andDark && !environment.dark) return false;
  if (rule.sensor === 'temperature') return environment.temperature < rule.threshold;
  if (rule.sensor === 'door') return environment.door && environment.security;
  return environment[rule.sensor];
}

function loadOn(device, state, environment) {
  if (device.type === 'alarm' && !environment.security) return false;
  const rules = state.grouped.get(key(device.room, device.type));
  return rules ? rules.some((rule) => condition(rule, environment)) : device.enabled ?? device.type === 'light';
}

function simulate(state, environment = state.environment) {
  let totalPower = 0;
  let solarPower = 0;
  let batteryPower = 0;
  const ruleStatuses = state.rules.map((rule) => {
    const connected = state.devices.some((device) => device.room === rule.room && device.type === rule.action);
    const matched = connected && condition({...rule, threshold: rule.threshold ?? state.targetTemperature}, environment)
      && (rule.action !== 'alarm' || environment.security);
    return {id: rule.id, room: rule.room, action: rule.action, connected, matched};
  });
  const devices = state.devices.map((device) => {
    let power = 0;
    let on = false;
    if (ACTIONS.includes(device.type)) {
      on = loadOn(device, state, environment);
      power = on ? LOAD_POWER[device.type] : 0;
      totalPower += power;
    } else if (device.type === 'solar') {
      power = device.enabled === false ? 0 : 200 * environment.solar;
      on = power > 0;
      solarPower += power;
    }
    return {...device, on, power};
  });
  let deficit = Math.max(0, totalPower - solarPower);
  for (const device of devices) {
    if (device.type !== 'storage' || device.enabled === false) continue;
    device.power = Math.min(100, deficit);
    device.on = device.power > 0;
    batteryPower += device.power;
    deficit -= device.power;
  }
  return {devices, ruleStatuses, totalPower, solarPower, batteryPower, gridPower: deficit, warnings: [...state.warnings]};
}

function legacyEvaluateHome(home, environmentOverride = {}) {
  return simulate(normalize(home, environmentOverride));
}

function missionNumber(level) {
  let mission;
  if (typeof level === 'number') mission = level >= 91 && level <= 100 ? level - 90 : level;
  else if (object(level)) {
    if ('validationRules' in level) {
      if (!Array.isArray(level.validationRules) || level.validationRules.length > 32) return 0;
      const rules = level.validationRules.filter((rule) => object(rule) && rule.kind === 'homeMission');
      if (rules.length !== 1) return 0;
      mission = rules[0].mission;
    } else if (Number.isInteger(level.id)) mission = level.id - 90;
  }
  return Number.isInteger(mission) && mission >= 1 && mission <= 10 ? mission : 0;
}

function manualRooms(state) {
  const current = simulate(state);
  const rooms = ROOMS.filter((room) => !state.grouped.has(key(room, 'light'))
    && current.devices.some((device) => device.room === room && device.type === 'light' && device.on));
  return rooms.filter((room) => {
    const switched = (enabled) => simulate({...state, devices: state.devices.map((device) =>
      device.type === 'light' && rooms.includes(device.room) ? {...device, enabled: enabled && device.room === room} : device)});
    return [false, true].every((enabled) => switched(enabled).devices
      .filter((device) => device.type === 'light' && rooms.includes(device.room))
      .every((device) => device.on === (enabled && device.room === room)));
  });
}

function scenarios(state) {
  // Conditions are piecewise constant: test every threshold and every interval
  // between them, so even a narrow temperature rule cannot mask another sensor.
  const boundaries = [...new Set([-50, 18, state.targetTemperature - 1, state.targetTemperature,
    state.targetTemperature + 1, 23, 60,
    ...state.rules.filter(({sensor}) => sensor === 'temperature').map(({threshold}) => threshold ?? state.targetTemperature)])]
    .sort((a, b) => a - b);
  const temperatures = boundaries.flatMap((value, index) => index ? [(boundaries[index - 1] + value) / 2, value] : [value]);
  const environments = [];
  for (const temperature of temperatures) {
    for (let mask = 0; mask < 16; mask++) {
      environments.push({temperature, motion: Boolean(mask & 1), dark: Boolean(mask & 2),
        door: Boolean(mask & 4), security: Boolean(mask & 8), solar: 1});
    }
  }
  return environments;
}

function sourceSavings(state, type) {
  const environment = {motion: true, dark: true, door: true, security: true,
    temperature: state.targetTemperature - 1, solar: type === 'solar' ? 1 : 0};
  const baseline = {...state, devices: state.devices.map((device) =>
    device.type === type || device.type === 'storage' ? {...device, enabled: false} : device)};
  const active = type === 'solar' ? {...state, devices: state.devices.map((device) =>
    device.type === 'storage' ? {...device, enabled: false} : device)} : state;
  const result = simulate(active, environment);
  return result[type === 'solar' ? 'solarPower' : 'batteryPower'] > 0
    && result.gridPower < simulate(baseline, environment).gridPower;
}

function invalidConfigurationFailures(state) {
  const failures = [];
  for (const warning of state.warnings) {
    if (warning.code === 'storageFixedReserve') continue;
    if (warning.code === 'disconnectedRule') {
      const rule = state.rules.find((entry) => entry.id === warning.params?.id);
      failures.push({code: 'homeDisconnectedRule', params: {room: rule?.room, action: rule?.action}});
    } else failures.push({code: 'homeInvalidConfiguration'});
  }
  return failures.length ? failures : [{code: 'homeInvalidConfiguration'}];
}

function manualLightingFailures(state, mission, rooms) {
  if (mission === 1 && rooms.includes('living')) return [];
  if (mission === 2 && rooms.length >= 3) return [];
  if (mission === 1) {
    const lights = state.devices.filter((device) => device.room === 'living' && device.type === 'light');
    if (!lights.length) return [{code: 'homeRoomDeviceMissing', params: {action: 'light', room: 'living'}}];
    if (state.grouped.has(key('living', 'light'))) return [{code: 'homeManualControl', params: {room: 'living'}}];
    return [{code: 'homeManualLighting', params: {room: 'living'}}];
  }
  const missingRooms = ROOMS.filter((room) => !rooms.includes(room)).slice(0, 3 - rooms.length);
  return missingRooms.map((room) => {
    const hasLight = state.devices.some((device) => device.room === room && device.type === 'light');
    return {code: hasLight ? state.grouped.has(key(room, 'light')) ? 'homeManualControl' : 'homeManualLighting' : 'homeRoomDeviceMissing', params: {action: 'light', room}};
  });
}

function scenarioFor(capability, environment) {
  if (capability === 'motion') return environment.motion ? 'motion' : 'still';
  if (capability === 'night') {
    if (!environment.dark) return environment.motion ? 'dayMotion' : 'day';
    return environment.motion ? 'nightMotion' : 'nightStill';
  }
  if (capability === 'heat') return environment.temperature < environment.targetTemperature ? 'cold' : 'warm';
  if (capability === 'security') {
    if (!environment.door) return 'doorClosed';
    return environment.security ? 'doorArmed' : 'doorDisarmed';
  }
  return environment.dark ? 'dark' : 'bright';
}

function capabilityFailures(state, environments, capability, action, expected) {
  const devices = state.devices.filter((device) => device.type === action);
  if (!devices.length) return [{code: 'homeDeviceMissing', params: {action}}];
  for (const device of devices) {
    const mismatch = environments.find((environment) => {
      const scenario = {...environment, targetTemperature: state.targetTemperature};
      return loadOn(device, state, environment) !== expected(scenario);
    });
    if (!mismatch) return [];
  }
  const device = devices[0];
  const mismatch = environments.find((environment) => {
    const scenario = {...environment, targetTemperature: state.targetTemperature};
    return loadOn(device, state, environment) !== expected(scenario);
  });
  const scenario = {...mismatch, targetTemperature: state.targetTemperature};
  return [{code: 'homeBehaviorMismatch', params: {
    action, room: device.room, scenario: scenarioFor(capability, scenario),
    expected: expected(scenario) ? 'on' : 'off', actual: loadOn(device, state, mismatch) ? 'on' : 'off',
  }}];
}

/* Missions 1..10 correspond to levels 91..100. Thermostats must track the home
 * target, not merely be on in the current weather. Mission 9 combines night
 * lighting, thermostat, door security and real solar savings; storage is only
 * required in mission 10, together with blinds and lights in all seven rooms.
 */
function legacyValidateHomeMission(level, home) {
  const mission = missionNumber(level);
  const failure = {complete: false, failures: [{code: 'homeMission', params: {mission}}]};
  const state = normalize(home);
  if (!mission) return failure;
  if (!state.valid) return {complete: false, failures: invalidConfigurationFailures(state)};
  if (mission <= 2) {
    const rooms = manualRooms(state);
    const failures = manualLightingFailures(state, mission, rooms);
    return failures.length ? {complete: false, failures} : {complete: true, failures: []};
  }
  const environments = scenarios(state);
  const checks = {
    motion: ['light', ({motion}) => motion],
    night: ['light', ({motion, dark}) => motion && dark],
    heat: ['heater', ({temperature, targetTemperature}) => temperature < targetTemperature],
    security: ['alarm', ({door, security}) => door && security],
    blinds: ['blinds', ({dark}) => dark],
  };
  const required = {
    3: ['motion'], 4: ['night'], 5: ['heat'], 6: ['security'], 7: ['blinds'],
    8: ['motion', 'security'], 9: ['night', 'heat', 'security'], 10: ['night', 'heat', 'security', 'blinds'],
  }[mission];
  const failures = required.flatMap((capability) => {
    const [action, expected] = checks[capability];
    return capabilityFailures(state, environments, capability, action, expected);
  });
  if (mission >= 9 && !sourceSavings(state, 'solar')) failures.push({code: 'homeEnergyContribution', params: {action: 'solar'}});
  if (mission === 10 && !sourceSavings(state, 'storage')) failures.push({code: 'homeEnergyContribution', params: {action: 'storage'}});
  if (mission === 10) {
    for (const room of ROOMS) {
      if (!state.devices.some((device) => device.room === room && device.type === 'light')) {
        failures.push({code: 'homeRoomLightingMissing', params: {room}});
      }
    }
  }
  return failures.length ? {complete: false, failures} : {complete: true, failures: []};
}

export {createHome, upgradeHome, evaluateHome, validateHomeMission, assessHomeEfficiency, validHome} from './home-model.js';