export const ROOMS = Object.freeze(['living', 'kitchen', 'bedroom', 'bathroom', 'hallway', 'garage', 'garden']);

const SENSOR_TYPES = Object.freeze(['motion', 'dark', 'temperature', 'door', 'window']);
const DEFAULT_ROOM = Object.freeze({motion: false, dark: false, temperature: 18, door: false, window: false});
const LOAD_POWER = Object.freeze({light: 10, heater: 1000, alarm: 15, blinds: 5});
const ACTIONS = Object.keys(LOAD_POWER);
const DEVICE_TYPES = [...ACTIONS, 'solar', 'storage', 'sensor', 'controller'];
const DISCONNECTION_WARNINGS = new Set(['disconnectedRule', 'disconnectedSignal', 'storageFixedReserve']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const bounded = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const identifier = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 80;

export function createHome() {
  return {
    version: 2,
    devices: [],
    connections: [],
    rules: [],
    environment: {
      rooms: Object.fromEntries(ROOMS.map(room => [room, {...DEFAULT_ROOM}])),
      security: true,
      solar: 0.7,
    },
    targetTemperature: 21,
  };
}

function uniqueId(base, used) {
  let value = base.slice(0, 80);
  let suffix = 1;
  while (used.has(value)) {
    const tail = `_${suffix++}`;
    value = `${base.slice(0, 80 - tail.length)}${tail}`;
  }
  used.add(value);
  return value;
}

function environmentForRoom(environment, room) {
  const roomEnvironment = object(environment?.rooms?.[room]) ? environment.rooms[room] : {};
  return {
    motion: roomEnvironment.motion !== undefined ? roomEnvironment.motion : environment?.motion ?? DEFAULT_ROOM.motion,
    dark: roomEnvironment.dark !== undefined ? roomEnvironment.dark : environment?.dark ?? DEFAULT_ROOM.dark,
    temperature: roomEnvironment.temperature !== undefined ? roomEnvironment.temperature : environment?.temperature ?? DEFAULT_ROOM.temperature,
    door: roomEnvironment.door !== undefined ? roomEnvironment.door : environment?.door ?? DEFAULT_ROOM.door,
    window: roomEnvironment.window !== undefined ? roomEnvironment.window : DEFAULT_ROOM.window,
  };
}

function hasCurrentSchema(home) {
  return object(home) && Array.isArray(home.devices) && Array.isArray(home.rules)
    && object(home.environment) && (home.version === undefined || home.version === 2)
    && (home.version !== 2 || (Array.isArray(home.connections) && object(home.environment.rooms)));
}

/* Convert the former shared-environment, room/action rules to explicit devices
 * and directed signal links. IDs are deterministic; stored source objects are
 * never mutated. New data is version 2: sensors -> controller -> actuator. */
export function upgradeHome(home) {
  if (!object(home)) return createHome();
  const devices = Array.isArray(home.devices) ? home.devices.map(device => object(device) ? {...device} : device) : [];
  const rules = Array.isArray(home.rules) ? home.rules.map(rule => object(rule) ? {...rule} : rule) : [];
  const connections = Array.isArray(home.connections)
    ? home.connections.map(connection => object(connection) ? {...connection} : connection) : [];
  const usedDevices = new Set(devices.filter(object).map(device => device.id).filter(identifier));
  const usedRuleIds = new Set(rules.filter(object).map(rule => rule.id).filter(identifier));
  const usedLinks = new Set(connections.filter(object).map(link => `${link.from}>${link.to}`));
  const usedLinkIds = new Set(connections.filter(object).map(link => link.id).filter(identifier));

  const addDevice = (room, type, sensor = undefined) => {
    const existing = devices.find(device => object(device) && device.room === room && device.type === type
      && (type !== 'sensor' || device.sensor === sensor));
    if (existing) return existing;
    if (devices.length >= 128) return null;
    const id = uniqueId(`legacy_${type}_${room}${sensor ? `_${sensor}` : ''}`, usedDevices);
    const device = {id, room, type};
    if (sensor) device.sensor = sensor;
    devices.push(device);
    return device;
  };
  const addLink = (from, to, ruleId, index) => {
    if (!from || !to || usedLinks.has(`${from}>${to}`) || connections.length >= 256) return;
    usedLinks.add(`${from}>${to}`);
    const id = uniqueId(`${String(ruleId || 'legacy').slice(0, 55)}_link_${index}`, usedLinkIds);
    connections.push({id, from, to});
  };

  const additionalRules = [];
  rules.forEach((rule, index) => {
    if (!object(rule) || (identifier(rule.sensorId) && identifier(rule.controllerId) && identifier(rule.actuatorId))) return;
    if (!ROOMS.includes(rule.room) || !SENSOR_TYPES.includes(rule.sensor) || !ACTIONS.includes(rule.action)) return;
    const sensor = addDevice(rule.room, 'sensor', rule.sensor);
    const darkSensor = rule.andDark ? addDevice(rule.room, 'sensor', 'dark') : null;
    const controller = addDevice(rule.room, 'controller');
    const actuators = devices.filter(device => object(device) && device.room === rule.room && device.type === rule.action);
    const targets = actuators.length ? actuators : [{id: uniqueId(`missing_${rule.action}_${rule.room}`, usedDevices)}];
    targets.forEach((actuator, targetIndex) => {
      const ruleId = targetIndex === 0 ? rule.id : uniqueId(`${String(rule.id || 'legacy').slice(0, 60)}_device_${targetIndex}`, usedRuleIds);
      const next = {...rule, id: ruleId, sensorId: sensor?.id || '', darkSensorId: darkSensor?.id || '',
        controllerId: controller?.id || '', actuatorId: actuator.id};
      if (targetIndex === 0) rules[index] = next;
      else additionalRules.push(next);
      addLink(sensor?.id, controller?.id, ruleId, 0);
      addLink(darkSensor?.id, controller?.id, ruleId, 1);
      addLink(controller?.id, actuator.id, ruleId, 2);
    });
  });
  rules.push(...additionalRules);

  const oldEnvironment = object(home.environment) ? home.environment : {};
  const rooms = Object.fromEntries(ROOMS.map(room => [room, home.version === 2
    ? {...DEFAULT_ROOM, ...(object(oldEnvironment.rooms?.[room]) ? oldEnvironment.rooms[room] : {})}
    : environmentForRoom(oldEnvironment, room)]));
  return {
    ...home,
    version: 2,
    devices,
    connections,
    rules,
    environment: {
      rooms,
      security: oldEnvironment.security === undefined ? true : oldEnvironment.security,
      solar: oldEnvironment.solar === undefined ? 0.7 : oldEnvironment.solar,
    },
    targetTemperature: home.targetTemperature === undefined ? 21 : home.targetTemperature,
  };
}

function readEnvironment(input, fallback, warnings) {
  const environment = {
    rooms: Object.fromEntries(ROOMS.map(room => [room, {...fallback.rooms[room]}])),
    security: fallback.security,
    solar: fallback.solar,
  };
  if (input === undefined) return environment;
  if (!object(input)) {
    warnings.push({code: 'invalidEnvironment'});
    return environment;
  }
  if (input.rooms !== undefined && !object(input.rooms)) warnings.push({code: 'invalidEnvironment', params: {field: 'rooms'}});
  for (const room of ROOMS) {
    const source = object(input.rooms?.[room]) ? input.rooms[room] : {};
    for (const field of Object.keys(DEFAULT_ROOM)) {
      const value = source[field] !== undefined ? source[field] : input.rooms === undefined ? input[field] : undefined;
      if (value === undefined) continue;
      const valid = field === 'temperature' ? bounded(value, -50, 60) : typeof value === 'boolean';
      if (valid) environment.rooms[room][field] = value;
      else warnings.push({code: 'invalidEnvironment', params: {room, field}});
    }
  }
  for (const field of ['security', 'solar']) {
    const value = input[field];
    if (value === undefined) continue;
    const valid = field === 'solar' ? bounded(value, 0, 1) : typeof value === 'boolean';
    if (valid) environment[field] = value;
    else warnings.push({code: 'invalidEnvironment', params: {field}});
  }
  return environment;
}

function applyEnvironmentOverride(environment, override, warnings) {
  if (override === undefined) return environment;
  if (!object(override)) {
    warnings.push({code: 'invalidEnvironment'});
    return environment;
  }
  const applyRoom = (room, source) => {
    for (const field of Object.keys(DEFAULT_ROOM)) {
      const value = source[field];
      if (value === undefined) continue;
      const valid = field === 'temperature' ? bounded(value, -50, 60) : typeof value === 'boolean';
      if (valid) environment.rooms[room][field] = value;
      else warnings.push({code: 'invalidEnvironment', params: {room, field}});
    }
  };
  const hasSharedSignal = Object.keys(DEFAULT_ROOM).some(field => override[field] !== undefined);
  if (hasSharedSignal) for (const room of ROOMS) applyRoom(room, override);
  if (object(override.rooms)) {
    for (const room of ROOMS) if (object(override.rooms[room])) applyRoom(room, override.rooms[room]);
  } else if (override.rooms !== undefined) warnings.push({code: 'invalidEnvironment', params: {field: 'rooms'}});
  for (const field of ['security', 'solar']) {
    const value = override[field];
    if (value === undefined) continue;
    const valid = field === 'solar' ? bounded(value, 0, 1) : typeof value === 'boolean';
    if (valid) environment[field] = value;
    else warnings.push({code: 'invalidEnvironment', params: {field}});
  }
  return environment;
}

function normalize(homeInput, override) {
  const warnings = [];
  if (!hasCurrentSchema(homeInput)) warnings.push({code: 'invalidHome'});
  const home = upgradeHome(object(homeInput) ? homeInput : createHome());
  let targetTemperature = home.targetTemperature === undefined ? 21 : home.targetTemperature;
  if (!bounded(targetTemperature, 5, 35)) {
    warnings.push({code: 'invalidTargetTemperature'});
    targetTemperature = 21;
  }
  const environment = applyEnvironmentOverride(
    readEnvironment(home.environment, {rooms: Object.fromEntries(ROOMS.map(room => [room, {...DEFAULT_ROOM}])), security: true, solar: 0.7}, warnings),
    override, warnings);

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
      if (!object(entry) || !identifier(entry.id) || ids.has(entry.id)
        || (name === 'devices' && !ROOMS.includes(entry.room)) || !accepts(entry)) {
        warnings.push({code: name === 'devices' ? 'invalidDevice' : name === 'rules' ? 'invalidRule' : 'invalidConnection', params: {index}});
        continue;
      }
      ids.add(entry.id);
      entries.push({...entry});
    }
    return entries;
  };
  const devices = readList('devices', 128, entry => DEVICE_TYPES.includes(entry.type)
    && (entry.enabled === undefined || typeof entry.enabled === 'boolean')
    && (entry.type !== 'sensor' || SENSOR_TYPES.includes(entry.sensor)));
  const connections = readList('connections', 256, entry => identifier(entry.from) && identifier(entry.to) && entry.from !== entry.to);
  const rules = readList('rules', 256, entry => identifier(entry.sensorId) && identifier(entry.controllerId)
    && identifier(entry.actuatorId) && (entry.darkSensorId === undefined || entry.darkSensorId === '' || identifier(entry.darkSensorId))
    && (entry.threshold === undefined || bounded(entry.threshold, -50, 60)));

  const devicesById = new Map(devices.map(device => [device.id, device]));
  const links = new Set();
  const seenConnections = new Set();
  for (const connection of connections) {
    const pair = `${connection.from}>${connection.to}`;
    if (seenConnections.has(pair)) {
      warnings.push({code: 'invalidConnection', params: {id: connection.id}});
      continue;
    }
    seenConnections.add(pair);
    const from = devicesById.get(connection.from);
    const to = devicesById.get(connection.to);
    const validSignal = from && to && ((from.type === 'sensor' && to.type === 'controller')
      || (from.type === 'controller' && ACTIONS.includes(to.type)));
    if (!validSignal) {
      warnings.push({code: from && to ? 'invalidConnection' : 'disconnectedSignal', params: {id: connection.id}});
      continue;
    }
    links.add(pair);
  }

  const ruleStatuses = rules.map(rule => {
    const sensor = devicesById.get(rule.sensorId);
    const darkSensor = rule.darkSensorId ? devicesById.get(rule.darkSensorId) : null;
    const controller = devicesById.get(rule.controllerId);
    const actuator = devicesById.get(rule.actuatorId);
    let reason = null;
    if (!sensor || sensor.type !== 'sensor') reason = 'missingSensor';
    else if (!controller || controller.type !== 'controller') reason = 'missingController';
    else if (!actuator || !ACTIONS.includes(actuator.type)) reason = 'missingActuator';
    else if (darkSensor && (darkSensor.type !== 'sensor' || darkSensor.sensor !== 'dark')) reason = 'invalidDarkSensor';
    else if (!links.has(`${sensor.id}>${controller.id}`) || (darkSensor && !links.has(`${darkSensor.id}>${controller.id}`))
      || !links.has(`${controller.id}>${actuator.id}`)) reason = 'missingLink';
    const connected = reason === null;
    if (!connected) warnings.push({code: 'disconnectedRule', params: {id: rule.id, reason}});
    return {id: rule.id, sensorId: rule.sensorId, darkSensorId: rule.darkSensorId || null,
      controllerId: rule.controllerId, actuatorId: rule.actuatorId, room: actuator?.room || sensor?.room || rule.room,
      action: actuator?.type || rule.action, connected, matched: false, reason};
  });
  const ruleStatusById = new Map(ruleStatuses.map(status => [status.id, status]));
  const ruleById = new Map(rules.map(rule => [rule.id, rule]));
  const fatalWarnings = warnings.some(warning => !DISCONNECTION_WARNINGS.has(warning.code));
  if (devices.some(device => device.type === 'storage')) warnings.push({code: 'storageFixedReserve'});
  return {devices, devicesById, connections, rules, ruleById, links, ruleStatuses, ruleStatusById,
    environment, targetTemperature, warnings, valid: !fatalWarnings};
}

function sensorValue(sensor, environment) {
  const room = environment.rooms[sensor.room];
  return sensor.sensor === 'temperature' ? room.temperature : room[sensor.sensor];
}

function ruleCondition(rule, state, environment) {
  const sensor = state.devicesById.get(rule.sensorId);
  const darkSensor = rule.darkSensorId ? state.devicesById.get(rule.darkSensorId) : null;
  if (!sensor || !state.ruleStatusById.get(rule.id)?.connected) return false;
  const primary = sensor.sensor === 'temperature'
    ? sensorValue(sensor, environment) < (rule.threshold ?? state.targetTemperature)
    : Boolean(sensorValue(sensor, environment));
  return primary && (!darkSensor || Boolean(sensorValue(darkSensor, environment)));
}

function simulate(state, environment = state.environment) {
  let totalPower = 0;
  let solarPower = 0;
  let batteryPower = 0;
  const ruleStatuses = state.ruleStatuses.map(status => {
    const rule = state.ruleById.get(status.id);
    return {...status, matched: status.connected && ruleCondition(rule, state, environment)
      && (state.devicesById.get(status.actuatorId)?.type !== 'alarm' || environment.security)};
  });
  const statusById = new Map(ruleStatuses.map(status => [status.id, status]));
  const rulesByActuator = new Map();
  for (const rule of state.rules) {
    if (!rulesByActuator.has(rule.actuatorId)) rulesByActuator.set(rule.actuatorId, []);
    rulesByActuator.get(rule.actuatorId).push(rule);
  }
  const devices = state.devices.map(device => {
    let power = 0;
    let on = false;
    if (ACTIONS.includes(device.type)) {
      const connectedRules = (rulesByActuator.get(device.id) || []).filter(rule => statusById.get(rule.id)?.connected);
      if (device.type === 'alarm' && !environment.security) on = false;
      else on = connectedRules.length
        ? connectedRules.some(rule => statusById.get(rule.id)?.matched)
        : device.enabled ?? device.type === 'light';
      power = on ? LOAD_POWER[device.type] : 0;
      totalPower += power;
    } else if (device.type === 'sensor') {
      const value = sensorValue(device, environment);
      on = device.sensor === 'temperature' ? value < state.targetTemperature : Boolean(value);
    } else if (device.type === 'controller') {
      on = ruleStatuses.some(status => status.controllerId === device.id && status.matched);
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

export function evaluateHome(home, environmentOverride = {}) {
  const state = normalize(home, environmentOverride);
  return simulate(state, state.environment);
}

function missionNumber(level) {
  let mission;
  if (typeof level === 'number') mission = level >= 91 && level <= 100 ? level - 90 : level;
  else if (object(level)) {
    if ('validationRules' in level) {
      if (!Array.isArray(level.validationRules) || level.validationRules.length > 32) return 0;
      const rules = level.validationRules.filter(rule => object(rule) && rule.kind === 'homeMission');
      if (rules.length !== 1) return 0;
      mission = rules[0].mission;
    } else if (Number.isInteger(level.id)) mission = level.id - 90;
  }
  return Number.isInteger(mission) && mission >= 1 && mission <= 10 ? mission : 0;
}

function manualRooms(state) {
  const current = simulate(state);
  return ROOMS.filter(room => {
    const lights = state.devices.filter(device => device.room === room && device.type === 'light');
    if (!lights.length || lights.some(device => state.ruleStatuses.some(status => status.connected && status.actuatorId === device.id))
      || !lights.every(light => current.devices.find(device => device.id === light.id)?.on)) return false;
    const switched = enabled => simulate({...state, devices: state.devices.map(device =>
      lights.some(light => light.id === device.id) ? {...device, enabled} : device)});
    return [false, true].every(enabled => switched(enabled).devices.filter(device => lights.some(light => light.id === device.id))
      .every(device => device.on === enabled));
  });
}

function temperatureSamples(state, rules) {
  const points = new Set([-50, state.targetTemperature - 1, state.targetTemperature, state.targetTemperature + 1, 60]);
  for (const rule of rules) if (Number.isFinite(rule.threshold)) points.add(rule.threshold);
  const sorted = [...points].filter(value => bounded(value, -50, 60)).sort((a, b) => a - b);
  return [...new Set(sorted.flatMap((value, index) => index ? [(sorted[index - 1] + value) / 2, value] : [value]))];
}

function environmentScenarios(state, rules) {
  const sensorRooms = [...new Set(rules.flatMap(rule => [rule.sensorId, rule.darkSensorId].filter(Boolean)
    .map(id => state.devicesById.get(id)?.room).filter(Boolean)))];
  const environments = [];
  const temperatures = temperatureSamples(state, rules);
  const baseRooms = Object.fromEntries(ROOMS.map(room => [room, {...DEFAULT_ROOM, temperature: 22}]));
  const variedRooms = sensorRooms.length ? sensorRooms : [ROOMS[0]];
  for (const temperature of temperatures) {
    for (let mask = 0; mask < 32; mask++) {
      const inputs = {motion: Boolean(mask & 1), dark: Boolean(mask & 2), door: Boolean(mask & 4), window: Boolean(mask & 8), temperature};
      for (const room of variedRooms) {
        const rooms = Object.fromEntries(ROOMS.map(name => [name, {...baseRooms[name]}]));
        rooms[room] = {...rooms[room], ...inputs};
        for (const security of [false, true]) environments.push({rooms, security, solar: 1});
      }
      if (sensorRooms.length > 1) {
        const rooms = Object.fromEntries(ROOMS.map(name => [name, {...baseRooms[name]}]));
        for (const room of sensorRooms) rooms[room] = {...rooms[room], ...inputs};
        for (const security of [false, true]) environments.push({rooms, security, solar: 1});
      }
    }
  }
  return environments;
}

function supportsCapability(rule, state, capability) {
  const sensor = state.devicesById.get(rule.sensorId);
  const darkSensor = state.devicesById.get(rule.darkSensorId);
  if (!sensor || sensor.type !== 'sensor') return false;
  if (capability === 'motion') return sensor.sensor === 'motion' && !darkSensor;
  if (capability === 'night') return sensor.sensor === 'motion' && darkSensor?.sensor === 'dark';
  if (capability === 'heat') return sensor.sensor === 'temperature'
    && (rule.threshold === undefined || Math.abs(rule.threshold - state.targetTemperature) < 1e-9) && !darkSensor;
  if (capability === 'security') return ['door', 'window'].includes(sensor.sensor) && !darkSensor;
  if (capability === 'blinds') return sensor.sensor === 'dark' && !darkSensor;
  return false;
}

function expectedCapability(capability, rules, state, environment) {
  return rules.some(rule => ruleCondition(rule, state, environment)
    && (state.devicesById.get(rule.actuatorId)?.type !== 'alarm' || environment.security));
}

function includesRequiredCapability(rules, state, capability) {
  return rules.some(rule => {
    if (!supportsCapability(rule, state, capability)) return false;
    if (capability !== 'security') return true;
    return state.devicesById.get(rule.sensorId)?.sensor === 'door';
  });
}

function scenarioFor(capability, environment, room, targetTemperature) {
  const local = environment.rooms[room];
  if (capability === 'motion') return local.motion ? 'motion' : 'still';
  if (capability === 'night') return local.dark ? local.motion ? 'nightMotion' : 'nightStill' : local.motion ? 'dayMotion' : 'day';
  if (capability === 'heat') return local.temperature < targetTemperature ? 'cold' : 'warm';
  if (capability === 'security') return !local.door ? 'doorClosed' : environment.security ? 'doorArmed' : 'doorDisarmed';
  return local.dark ? 'dark' : 'bright';
}

function capabilityFailures(state, environments, scenarioResults, capability, action) {
  const devices = state.devices.filter(device => device.type === action);
  if (!devices.length) return [{code: 'homeDeviceMissing', params: {action}}];
  const statusById = new Map(state.ruleStatuses.map(status => [status.id, status]));
  let firstMismatch = null;
  for (const device of devices) {
    const rules = state.rules.filter(rule => rule.actuatorId === device.id && statusById.get(rule.id)?.connected);
    const supportedRules = rules.filter(rule => supportsCapability(rule, state, capability));
    const hasRequiredRule = includesRequiredCapability(rules, state, capability);
    const mismatchIndex = environments.findIndex((environment, index) => {
      const expected = expectedCapability(capability, supportedRules, state, environment);
      const actual = scenarioResults[index].get(device.id);
      return actual !== expected;
    });
    if (mismatchIndex < 0 && supportedRules.length && hasRequiredRule) return [];
    if (mismatchIndex >= 0 && !firstMismatch) {
      const mismatch = environments[mismatchIndex];
      const actualOn = scenarioResults[mismatchIndex].get(device.id);
      const room = rules.map(rule => state.devicesById.get(rule.sensorId)?.room).find(Boolean) || device.room;
      const scenario = {...mismatch, targetTemperature: state.targetTemperature};
      firstMismatch = {code: 'homeBehaviorMismatch', params: {
        action, room: device.room, scenario: scenarioFor(capability, scenario, room, state.targetTemperature),
        expected: expectedCapability(capability, supportedRules, state, mismatch) ? 'on' : 'off',
        actual: actualOn ? 'on' : 'off',
      }};
    }
  }
  return [firstMismatch || {code: 'homeBehaviorMismatch', params: {action, room: devices[0].room, scenario: 'still', expected: 'on', actual: 'off'}}];
}

function sourceSavings(state, type) {
  const rooms = Object.fromEntries(ROOMS.map(room => [room, {...DEFAULT_ROOM, motion: true, dark: true,
    door: true, window: true, temperature: state.targetTemperature - 1}]));
  const environment = {rooms, security: true, solar: type === 'solar' ? 1 : 0};
  const baseline = {...state, devices: state.devices.map(device =>
    device.type === type || device.type === 'storage' ? {...device, enabled: false} : device)};
  const active = type === 'solar' ? {...state, devices: state.devices.map(device =>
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
      const status = state.ruleStatuses.find(entry => entry.id === warning.params?.id);
      failures.push({code: 'homeDisconnectedRule', params: {room: status?.room, action: status?.action, reason: status?.reason}});
    } else if (warning.code === 'disconnectedSignal') {
      failures.push({code: 'homeDisconnectedSignal'});
    } else failures.push({code: 'homeInvalidConfiguration'});
  }
  return failures.length ? failures : [{code: 'homeInvalidConfiguration'}];
}

function manualLightingFailures(state, mission, rooms) {
  if (mission === 1 && rooms.includes('living')) return [];
  if (mission === 2 && rooms.length >= 3) return [];
  if (mission === 1) {
    const lights = state.devices.filter(device => device.room === 'living' && device.type === 'light');
    if (!lights.length) return [{code: 'homeRoomDeviceMissing', params: {action: 'light', room: 'living'}}];
    if (lights.some(device => state.ruleStatuses.some(status => status.connected && status.actuatorId === device.id))) return [{code: 'homeManualControl', params: {room: 'living'}}];
    return [{code: 'homeManualLighting', params: {room: 'living'}}];
  }
  const missingRooms = ROOMS.filter(room => !rooms.includes(room)).slice(0, 3 - rooms.length);
  return missingRooms.map(room => {
    const lights = state.devices.filter(device => device.room === room && device.type === 'light');
    const controlled = lights.some(device => state.ruleStatuses.some(status => status.connected && status.actuatorId === device.id));
    return {code: lights.length ? controlled ? 'homeManualControl' : 'homeManualLighting' : 'homeRoomDeviceMissing', params: {action: 'light', room}};
  });
}

export function validateHomeMission(level, homeInput) {
  const mission = missionNumber(level);
  const failure = {complete: false, failures: [{code: 'homeMission', params: {mission}}]};
  const state = normalize(homeInput);
  if (!mission) return failure;
  if (!state.valid) return {complete: false, failures: invalidConfigurationFailures(state)};
  if (state.warnings.some(warning => warning.code === 'disconnectedRule' || warning.code === 'disconnectedSignal')) {
    return {complete: false, failures: invalidConfigurationFailures(state)};
  }
  if (mission <= 2) {
    const rooms = manualRooms(state);
    const failures = manualLightingFailures(state, mission, rooms);
    return failures.length ? {complete: false, failures} : {complete: true, failures: []};
  }
  const connectedRules = state.rules.filter(rule => state.ruleStatuses.some(status => status.id === rule.id && status.connected));
  const environments = environmentScenarios(state, connectedRules);
  const checks = {motion: ['light'], night: ['light'], heat: ['heater'], security: ['alarm'], blinds: ['blinds']};
  const required = {
    3: ['motion'], 4: ['night'], 5: ['heat'], 6: ['security'], 7: ['blinds'],
    8: ['motion', 'security'], 9: ['night', 'heat', 'security'], 10: ['night', 'heat', 'security', 'blinds'],
  }[mission];
  const targetIds = new Set(required.flatMap(capability => state.devices.filter(device => device.type === checks[capability][0]).map(device => device.id)));
  const scenarioResults = environments.map(environment => new Map(simulate(state, environment).devices
    .filter(device => targetIds.has(device.id)).map(device => [device.id, device.on])));
  const failures = required.flatMap(capability => capabilityFailures(state, environments, scenarioResults, capability, checks[capability][0]));
  if (mission >= 9 && !sourceSavings(state, 'solar')) failures.push({code: 'homeEnergyContribution', params: {action: 'solar'}});
  if (mission === 10 && !sourceSavings(state, 'storage')) failures.push({code: 'homeEnergyContribution', params: {action: 'storage'}});
  if (mission === 10) {
    for (const room of ROOMS) if (!state.devices.some(device => device.room === room && device.type === 'light')) {
      failures.push({code: 'homeRoomLightingMissing', params: {room}});
    }
  }
  return failures.length ? {complete: false, failures} : {complete: true, failures: []};
}

export function assessHomeEfficiency(level, homeInput) {
  const home = upgradeHome(homeInput);
  const report = {
    efficient: false,
    removableDevices: [],
    unusedConnections: [],
    redundantRules: [],
    limited: false,
  };
  if (!validateHomeMission(level, home).complete) return report;

  // Keep the scenario-based comparison bounded for imported or unusually large designs.
  if (home.devices.length > 32 || home.connections.length > 64 || home.rules.length > 16) {
    report.limited = true;
    return report;
  }

  for (const device of home.devices) {
    const candidate = {
      ...home,
      devices: home.devices.filter(item => item.id !== device.id),
      connections: home.connections.filter(link => link.from !== device.id && link.to !== device.id),
      rules: home.rules.filter(rule => ![rule.sensorId, rule.darkSensorId, rule.controllerId, rule.actuatorId].includes(device.id)),
    };
    if (validateHomeMission(level, candidate).complete) {
      report.removableDevices.push({id: device.id, type: device.type, room: device.room});
    }
  }
  const ruleLinks = new Set();
  for (const rule of home.rules) {
    ruleLinks.add(`${rule.sensorId}>${rule.controllerId}`);
    if (rule.darkSensorId) ruleLinks.add(`${rule.darkSensorId}>${rule.controllerId}`);
    ruleLinks.add(`${rule.controllerId}>${rule.actuatorId}`);
  }
  report.unusedConnections = home.connections.filter(link => !ruleLinks.has(`${link.from}>${link.to}`)).map(({id}) => id);

  const mission = missionNumber(level);
  const requiredActions = new Set(({3: ['light'], 4: ['light'], 5: ['heater'], 6: ['alarm'], 7: ['blinds'],
    8: ['light', 'alarm'], 9: ['light', 'heater', 'alarm'], 10: ['light', 'heater', 'alarm', 'blinds']}[mission]) || []);
  const actionByDevice = new Map(home.devices.map(device => [device.id, device.type]));
  const rulesByActuator = new Map();
  for (const rule of home.rules) {
    const type = actionByDevice.get(rule.actuatorId);
    if (!requiredActions.has(type)) {
      report.redundantRules.push(rule.id);
      continue;
    }
    if (!rulesByActuator.has(rule.actuatorId)) rulesByActuator.set(rule.actuatorId, []);
    rulesByActuator.get(rule.actuatorId).push(rule);
  }
  for (const rules of rulesByActuator.values()) {
    if (rules.length < 2) continue;
    for (const rule of rules) {
      if (validateHomeMission(level, {...home, rules: home.rules.filter(item => item.id !== rule.id)}).complete) {
        report.redundantRules.push(rule.id);
      }
    }
  }
  report.efficient = !report.removableDevices.length && !report.unusedConnections.length && !report.redundantRules.length;
  return report;
}

export function isValidHomeShape(home) {
  return hasCurrentSchema(home);
}

export function hasDisconnectedHomeSignals(home) {
  return normalize(home).warnings.some(warning => warning.code === 'disconnectedRule' || warning.code === 'disconnectedSignal');
}

export function validHome(home) {
  if (!isValidHomeShape(home)) return false;
  return normalize(home).warnings.every(warning => DISCONNECTION_WARNINGS.has(warning.code));
}