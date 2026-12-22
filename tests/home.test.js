import test from 'node:test';
import assert from 'node:assert/strict';
import {
    assessHomeEfficiency,
    createHome,
    evaluateHome,
    hasDisconnectedHomeSignals,
    ROOMS,
    upgradeHome,
    validateHomeMission,
    validHome
} from '../src/game/home-model.js';

const level = mission => ({id: mission + 90, validationRules: [{kind: 'homeMission', mission}]});
const device = (home, type, room, id, extra = {}) => {
  const entry = {id, room, type, ...extra};
  home.devices.push(entry);
  return entry;
};
const sensor = (home, kind, room, id) => device(home, 'sensor', room, id, {sensor: kind});
const resultDevice = (home, id, environment) => evaluateHome(home, environment).devices.find(entry => entry.id === id);
const passes = (mission, home) => assert.deepEqual(validateHomeMission(level(mission), home), {complete: true, failures: []});
const fails = (mission, home) => assert.equal(validateHomeMission(level(mission), home).complete, false);

let nextRule = 0;
function addRule(home, kind, action, room, {actuatorId, darkRoom = room, threshold} = {}) {
  const index = nextRule++;
  const primary = sensor(home, kind, room, `sensor_${index}`);
  const dark = darkRoom === null ? null : kind === 'motion' && darkRoom !== undefined
    ? sensor(home, 'dark', darkRoom, `dark_${index}`) : null;
  const controller = device(home, 'controller', room, `controller_${index}`);
  const actuator = actuatorId
    ? home.devices.find(item => item.id === actuatorId)
    : device(home, action, room, `actuator_${index}`, {enabled: action === 'light'});
  assert.ok(actuator, `missing actuator ${actuatorId}`);
  const rule = {id: `rule_${index}`, sensorId: primary.id, darkSensorId: dark?.id || '', controllerId: controller.id, actuatorId: actuator.id};
  if (threshold !== undefined) rule.threshold = threshold;
  home.connections.push({id: `signal_${index}_sensor`, from: primary.id, to: controller.id});
  if (dark) home.connections.push({id: `signal_${index}_dark`, from: dark.id, to: controller.id});
  home.connections.push({id: `signal_${index}_actuator`, from: controller.id, to: actuator.id});
  home.rules.push(rule);
  return {primary, dark, controller, actuator, rule};
}

function missionHome(mission) {
  const home = createHome();
  if (mission === 1) device(home, 'light', 'living', 'living-light', {enabled: true});
  if (mission === 2) ROOMS.slice(0, 3).forEach((room, index) => device(home, 'light', room, `light-${index}`, {enabled: true}));
  if (mission === 3) addRule(home, 'motion', 'light', 'living', {darkRoom: null});
  if (mission === 4) addRule(home, 'motion', 'light', 'living');
  if (mission === 5) addRule(home, 'temperature', 'heater', 'bedroom', {darkRoom: null});
  if (mission === 6) addRule(home, 'door', 'alarm', 'hallway', {darkRoom: null});
  if (mission === 7) addRule(home, 'dark', 'blinds', 'bedroom', {darkRoom: null});
  if (mission === 8) {
    addRule(home, 'motion', 'light', 'living', {darkRoom: null});
    addRule(home, 'door', 'alarm', 'hallway', {darkRoom: null});
  }
  if (mission === 9 || mission === 10) {
    const lightingRooms = mission === 10 ? ROOMS : ['living'];
    for (const room of lightingRooms) {
      const light = device(home, 'light', room, `light-${room}`, {enabled: true});
      addRule(home, 'motion', 'light', room, {actuatorId: light.id});
    }
    addRule(home, 'temperature', 'heater', 'bedroom', {darkRoom: null});
    addRule(home, 'door', 'alarm', 'hallway', {darkRoom: null});
    if (mission === 10) addRule(home, 'dark', 'blinds', 'bedroom', {darkRoom: null});
    device(home, 'solar', 'garden', 'solar');
    if (mission === 10) device(home, 'storage', 'garage', 'storage');
  }
  return home;
}

test('version-2 home defaults are isolated, bounded and room-specific', () => {
  assert.deepEqual(ROOMS, ['living', 'kitchen', 'bedroom', 'bathroom', 'hallway', 'garage', 'garden']);
  const home = createHome();
  assert.equal(home.version, 2);
  assert.deepEqual(home.devices, []);
  assert.deepEqual(home.connections, []);
  assert.deepEqual(home.rules, []);
  assert.deepEqual(home.environment.rooms.living, {motion: false, dark: false, temperature: 18, door: false, window: false});
  assert.equal(Object.keys(home.environment.rooms).length, 7);
  home.environment.rooms.living.motion = true;
  assert.equal(createHome().environment.rooms.living.motion, false);
  assert.deepEqual(evaluateHome(createHome()).devices, []);
  assert.deepEqual(evaluateHome(createHome()).warnings, []);
  assert.equal(validHome(home), true);
});

test('old implicit rules upgrade deterministically to sensor-controller-actuator links', () => {
  const old = {
    devices: [{id: 'lamp', room: 'living', type: 'light', enabled: true}],
    rules: [{id: 'motion-rule', room: 'living', sensor: 'motion', action: 'light'}],
    environment: {motion: true, dark: false, temperature: 18, door: false, security: true, solar: 0.5},
  };
  const before = structuredClone(old);
  const first = upgradeHome(old);
  assert.equal(first.version, 2);
  assert.equal(first.rules[0].sensorId, 'legacy_sensor_living_motion');
  assert.equal(first.connections.length, 2);
  assert.equal(resultDevice(first, 'lamp').on, true);
  assert.deepEqual(upgradeHome(old), first);
  assert.deepEqual(old, before);
});

test('only a connected rule controls its addressed actuator; manual devices remain independent', () => {
  const home = createHome();
  const controlled = device(home, 'light', 'living', 'controlled', {enabled: true});
  const manual = device(home, 'light', 'kitchen', 'manual', {enabled: true});
  addRule(home, 'motion', 'light', 'living', {actuatorId: controlled.id, darkRoom: null});
  assert.equal(resultDevice(home, 'controlled', {rooms: {living: {motion: false}}}).on, false);
  assert.equal(resultDevice(home, 'manual', {rooms: {living: {motion: false}}}).on, true);
  assert.equal(resultDevice(home, 'controlled', {rooms: {living: {motion: true}}}).on, true);
  assert.equal(resultDevice(home, 'manual', {rooms: {kitchen: {motion: false}}}).on, true);
  assert.equal(evaluateHome(home).ruleStatuses[0].connected, true);
});

test('AND-dark automation requires both live signal paths and both room conditions', () => {
  const home = createHome();
  const {actuator} = addRule(home, 'motion', 'light', 'living');
  for (const motion of [false, true]) for (const dark of [false, true]) {
    assert.equal(resultDevice(home, actuator.id, {rooms: {living: {motion, dark}}}).on, motion && dark);
  }
  assert.equal(home.devices.find(item => item.id === home.rules[0].darkSensorId)?.sensor, 'dark');
  home.devices.find(item => item.id === actuator.id).enabled = false;
  home.connections = home.connections.filter(link => link.from !== home.rules[0].darkSensorId);
  assert.equal(resultDevice(home, actuator.id, {rooms: {living: {motion: true, dark: true}}}).on, false);
  assert.ok(evaluateHome(home).warnings.some(warning => warning.code === 'disconnectedRule'));
});

test('environment inputs are independent by room and evaluated from the sensor room', () => {
  const home = createHome();
  const {actuator} = addRule(home, 'motion', 'light', 'bedroom', {darkRoom: null});
  const result = evaluateHome(home, {rooms: {living: {motion: true}, bedroom: {motion: false}}});
  assert.equal(result.devices.find(item => item.id === actuator.id).on, false);
  assert.equal(evaluateHome(home, {rooms: {bedroom: {motion: true}}}).devices.find(item => item.id === actuator.id).on, true);
});

test('thermostat follows home target by default and uses a strict threshold when customized', () => {
  const home = createHome();
  const {actuator, rule} = addRule(home, 'temperature', 'heater', 'bedroom', {darkRoom: null});
  assert.equal(resultDevice(home, actuator.id, {rooms: {bedroom: {temperature: 20}}}).on, true);
  assert.equal(resultDevice(home, actuator.id, {rooms: {bedroom: {temperature: 21}}}).on, false);
  home.targetTemperature = 24;
  assert.equal(resultDevice(home, actuator.id, {rooms: {bedroom: {temperature: 23.9}}}).on, true);
  rule.threshold = 19;
  assert.equal(resultDevice(home, actuator.id, {rooms: {bedroom: {temperature: 19}}}).on, false);
  assert.equal(resultDevice(home, actuator.id, {rooms: {bedroom: {temperature: 18}}}).on, true);
});

test('security alarms require arming and blinds close on a dark-room signal', () => {
  const home = createHome();
  const alarm = addRule(home, 'door', 'alarm', 'hallway', {darkRoom: null}).actuator;
  const blinds = addRule(home, 'dark', 'blinds', 'bedroom', {darkRoom: null}).actuator;
  assert.equal(resultDevice(home, alarm.id, {rooms: {hallway: {door: true}}, security: true}).on, true);
  assert.equal(resultDevice(home, alarm.id, {rooms: {hallway: {door: true}}, security: false}).on, false);
  assert.equal(resultDevice(home, alarm.id, {rooms: {hallway: {door: false}}, security: true}).on, false);
  assert.equal(resultDevice(home, blinds.id, {rooms: {bedroom: {dark: true}}}).on, true);
  assert.equal(resultDevice(home, blinds.id, {rooms: {bedroom: {dark: false}}}).on, false);
});

test('solar and storage accounting conserves power without inventing charging or surplus export', () => {
  const home = createHome();
  device(home, 'light', 'living', 'light', {enabled: true});
  device(home, 'heater', 'bedroom', 'heater', {enabled: true});
  device(home, 'solar', 'garden', 'solar');
  device(home, 'storage', 'garage', 'storage');
  const result = evaluateHome(home, {solar: 0.25});
  assert.equal(result.totalPower, 1010);
  assert.equal(result.solarPower, 50);
  assert.equal(result.batteryPower, 100);
  assert.equal(result.gridPower, 860);
  assert.ok(result.warnings.some(warning => warning.code === 'storageFixedReserve'));
  for (const solar of [0, 0.01, 0.5, 1]) {
    const sample = evaluateHome(home, {solar});
    assert.equal(sample.totalPower, sample.solarPower + sample.batteryPower + sample.gridPower);
    assert.ok(sample.gridPower >= 0);
  }
});

for (let mission = 1; mission <= 10; mission++) {
  test(`smart-home mission ${mission + 90} accepts a complete connected design and rejects an empty one`, () => {
    passes(mission, missionHome(mission));
    fails(mission, createHome());
  });
}

test('mission IDs accept numbers, campaign IDs and declarative home rules', () => {
  const home = missionHome(1);
  for (const input of [1, 91, {id: 91}, {validationRules: [{kind: 'homeMission', mission: 1}]}]) {
    assert.equal(validateHomeMission(input, home).complete, true);
  }
  for (const input of [null, undefined, {}, [], '91', 0, 90, 101,
    {validationRules: null}, {validationRules: [{kind: 'homeMission', mission: '1'}]}]) {
    assert.equal(validateHomeMission(input, home).complete, false);
  }
});

test('mission validation rejects disconnected signal paths and incorrect device behavior', () => {
  const home = missionHome(3);
  const original = home.connections.pop();
  assert.equal(validateHomeMission(level(3), home).complete, false);
  assert.ok(validateHomeMission(level(3), home).failures.some(failure => failure.code === 'homeDisconnectedRule'));
  home.connections.push(original);
  home.rules[0].sensorId = home.devices.find(item => item.type === 'controller').id;
  assert.equal(validateHomeMission(level(3), home).complete, false);
  const night = missionHome(4);
  const darkRule = night.rules[0];
  const darkSensor = night.devices.find(item => item.id === darkRule.darkSensorId);
  darkSensor.sensor = 'motion';
  assert.equal(validateHomeMission(level(4), night).complete, false);
});

test('mission 10 requires every room light, distinct from merely having a night rule', () => {
  const home = missionHome(10);
  passes(10, home);
  for (const room of ROOMS) {
    const missingRoom = structuredClone(home);
    const removed = missingRoom.devices.find(item => item.type === 'light' && item.room === room);
    missingRoom.devices = missingRoom.devices.filter(item => item.id !== removed.id);
    missingRoom.connections = missingRoom.connections.filter(link => link.from !== removed.id && link.to !== removed.id);
    missingRoom.rules = missingRoom.rules.filter(rule => rule.actuatorId !== removed.id);
    assert.equal(validateHomeMission(level(10), missingRoom).complete, false, `room ${room}`);
  }
});

test('efficiency reports removable devices and unused links rather than granting automatic credit', () => {
  const home = missionHome(3);
  const extra = device(home, 'solar', 'garden', 'unneeded-solar');
  const spareSensor = sensor(home, 'door', 'garden', 'spare-sensor');
  const spareController = device(home, 'controller', 'garden', 'spare-controller');
  home.connections.push({id: 'unused-link', from: spareSensor.id, to: spareController.id});
  const report = assessHomeEfficiency(level(3), home);
  assert.equal(report.efficient, false);
  assert.ok(report.removableDevices.some(item => item.id === extra.id));
  assert.ok(report.unusedConnections.includes('unused-link'));
});

test('input bounds and malformed structures fail safely with finite power values', () => {
  for (const invalid of [null, undefined, false, 1, '', [], {},
    {...createHome(), connections: {}}, {...createHome(), environment: null},
    {...createHome(), targetTemperature: Infinity},
    {...createHome(), devices: [{id: '', room: 'living', type: 'light'}]},
    {...createHome(), devices: [{id: 'wrong-room', room: 'attic', type: 'light'}]},
    {...createHome(), connections: [{id: 'bad-link', from: 'missing', to: 'also-missing'}]},
  ]) {
    const result = evaluateHome(invalid);
    assert.ok(result.warnings.length);
    for (const field of ['totalPower', 'solarPower', 'batteryPower', 'gridPower']) {
      assert.ok(Number.isFinite(result[field]) && result[field] >= 0, field);
    }
  }
  assert.equal(validHome(createHome()), true);
  assert.equal(hasDisconnectedHomeSignals(createHome()), false);
});

test('scenario evaluation and mission validation do not mutate a frozen home', () => {
  const home = missionHome(10);
  const expected = structuredClone(home);
  const freeze = value => {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  };
  freeze(home);
  evaluateHome(home, freeze({rooms: {living: {motion: true, dark: true}}, solar: 0}));
  passes(10, home);
  assert.deepEqual(home, expected);
});