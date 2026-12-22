import test from 'node:test';
import assert from 'node:assert/strict';
import {solveCircuit} from '../src/physics/solver.js';

const component = (id, type, params = {}) => ({ id, type, x: 0, y: 0, rotation: 0, params });
const circuit = (components, connections = []) => ({
  components,
  wires: connections.map(([from, to], index) => ({ id: `w${index}`, from, to })),
});
const close = (actual, expected, tolerance = 1e-8) => {
  assert.ok(Number.isFinite(actual), `Expected a finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `Expected ${actual} to equal ${expected}`);
};
const loadCircuit = (type = 'resistor', params = {}, voltage = 9, reverse = false) => circuit([
  component('source', 'battery', { voltage }), component('load', type, params),
], [['source:p', `load:${reverse ? 'n' : 'p'}`], ['source:n', `load:${reverse ? 'p' : 'n'}`]]);
const success = (input) => {
  const result = solveCircuit(input);
  assert.equal(result.ok, true, JSON.stringify(result.fault));
  assert.equal(result.fault, null);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  return result;
};
const fault = (input, code, id) => {
  const result = solveCircuit(input);
  assert.equal(result.ok, false);
  assert.equal(result.fault.code, code);
  if (id !== undefined) assert.equal(result.fault.componentId, id);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  return result;
};

test('closed circuit: Ohm law, signed source current, power, and terminal voltages', () => {
  const result = success(loadCircuit());
  close(result.components.load.voltage, 9);
  close(result.components.load.current, 0.09);
  close(result.components.load.power, 0.81);
  close(result.components.source.current, -0.09);
  close(result.components.source.power, -0.81);
  close(result.nodes['source:n'], 0);
  close(result.nodes['load:p'], 9);
  close(result.sourceCurrent, 0.09);
  close(result.totalPower, 0.81);
  close(result.equivalentResistance, 100);
});

test('reversing a resistor reverses its voltage and current, not its power', () => {
  const result = success(loadCircuit('resistor', {}, 9, true));
  close(result.components.load.voltage, -9);
  close(result.components.load.current, -0.09);
  close(result.components.load.power, 0.81);
});

test('open circuit has no current and a dangling resistor follows its connected source terminal', () => {
  const result = success(circuit([
    component('b', 'battery'), component('r', 'resistor'),
  ], [['b:p', 'r:p']]));
  close(result.components.r.current, 0);
  close(result.components.r.voltage, 0);
  close(result.nodes['r:n'], 9);
  close(result.sourceCurrent, 0);
  close(result.totalPower, 0);
  assert.equal(result.equivalentResistance, null);
});

test('series resistors split voltage and conserve power', () => {
  const result = success(circuit([
    component('b', 'battery'), component('r1', 'resistor'),
    component('r2', 'resistor', { resistance: 200 }),
  ], [['b:p', 'r1:p'], ['r1:n', 'r2:p'], ['r2:n', 'b:n']]));
  close(result.components.r1.current, 0.03);
  close(result.components.r2.current, 0.03);
  close(result.components.r1.voltage, 3);
  close(result.components.r2.voltage, 6);
  close(result.components.r1.power, 0.09);
  close(result.components.r2.power, 0.18);
  close(result.totalPower, 0.27);
  close(result.equivalentResistance, 300);
});

test('parallel branches have equal voltage and their currents add', () => {
  const result = success(circuit([
    component('b', 'battery'), component('r1', 'resistor'),
    component('r2', 'resistor', { resistance: 200 }),
  ], [['b:p', 'r1:p'], ['b:p', 'r2:p'], ['b:n', 'r1:n'], ['b:n', 'r2:n']]));
  close(result.components.r1.voltage, 9);
  close(result.components.r2.voltage, 9);
  close(result.components.r1.current, 0.09);
  close(result.components.r2.current, 0.045);
  close(result.sourceCurrent, 0.135);
  close(result.totalPower, 1.215);
  close(result.equivalentResistance, 200 / 3);
});

test('combined series/parallel circuit obeys KCL and power balance', () => {
  const result = success(circuit([
    component('b', 'battery', { voltage: 12 }), component('r1', 'resistor'),
    component('r2', 'resistor'), component('r3', 'resistor', { resistance: 200 }),
  ], [
    ['b:p', 'r1:p'], ['r1:n', 'r2:p'], ['r2:p', 'r3:p'],
    ['b:n', 'r2:n'], ['r2:n', 'r3:n'],
  ]));
  close(result.components.r1.current, 0.072);
  close(result.components.r1.voltage, 7.2);
  close(result.components.r2.voltage, 4.8);
  close(result.components.r2.current, 0.048);
  close(result.components.r3.current, 0.024);
  close(result.totalPower, 0.864);
  close(result.totalPower + result.components.b.power, 0);
  close(result.equivalentResistance, 500 / 3);
});

test('independent sourced islands solve separately; unsourced islands are zero and flagged', () => {
  const input = circuit([
    component('b1', 'battery'), component('r1', 'resistor'),
    component('b2', 'generator', { voltage: 6 }), component('r2', 'resistor', { resistance: 200 }),
    component('floating', 'resistor'),
  ], [['b1:p', 'r1:p'], ['b1:n', 'r1:n'], ['b2:p', 'r2:p'], ['b2:n', 'r2:n']]);
  const result = success(input);
  close(result.nodes['b1:n'], 0);
  close(result.nodes['b2:n'], 0);
  close(result.components.r1.current, 0.09);
  close(result.components.r2.current, 0.03);
  close(result.components.floating.voltage, 0);
  close(result.components.floating.current, 0);
  close(result.sourceCurrent, 0.12);
  close(result.totalPower, 0.99);
  assert.equal(result.equivalentResistance, null);
  assert.ok(result.warnings.some((w) => w.code === 'floatingIsland' && w.componentId === 'floating'));
});

test('empty circuits and circuits without sources are valid zero-current circuits', () => {
  const empty = success(circuit([]));
  assert.deepEqual(empty.nodes, {});
  assert.deepEqual(empty.components, {});
  assert.equal(empty.equivalentResistance, null);
  const result = success(circuit([component('r', 'resistor'), component('led', 'led')], [
    ['r:p', 'led:p'], ['r:n', 'led:n'],
  ]));
  close(result.totalPower, 0);
  close(result.components.led.voltage, 0);
  assert.equal(result.components.led.lit, false);
});

test('switches default closed and explicitly open without leakage', () => {
  const make = (params) => circuit([
    component('b', 'battery'), component('s', 'switch', params), component('r', 'resistor'),
  ], [['b:p', 's:p'], ['s:n', 'r:p'], ['r:n', 'b:n']]);
  const closed = success(make({}));
  close(closed.sourceCurrent, 9 / 100.001);
  close(closed.components.s.power, (9 / 100.001) ** 2 * 0.001);
  const open = success(make({ closed: false }));
  close(open.sourceCurrent, 0);
  close(open.components.s.voltage, 9);
  close(open.components.r.current, 0);
});

test('motion, temperature, door, and controller are externally controlled switches', () => {
  for (const type of ['motion', 'temperature', 'door', 'controller']) {
    const make = (closed) => circuit([
      component('b', 'battery'), component('s', type, { closed }), component('r', 'resistor'),
    ], [['b:p', 's:p'], ['s:n', 'r:p'], ['r:n', 'b:n']]);
    close(success(make(false)).sourceCurrent, 0);
    const result = success(make(true));
    close(result.sourceCurrent, 9 / 100.001);
    assert.ok(result.warnings.some((w) => w.code === 'simplifiedModels' && w.componentId === 's'));
  }
});

test('ammeter has low series resistance; voltmeter is an ideal open branch', () => {
  const result = success(circuit([
    component('b', 'battery'), component('a', 'ammeter'), component('r', 'resistor'),
    component('v', 'voltmeter'),
  ], [['b:p', 'a:p'], ['a:n', 'r:p'], ['r:n', 'b:n'], ['v:p', 'r:p'], ['v:n', 'r:n']]));
  close(result.components.a.current, 9 / 100.001);
  close(result.components.a.voltage, (9 / 100.001) * 0.001);
  close(result.components.v.voltage, result.components.r.voltage);
  close(result.components.v.current, 0);
  close(result.components.v.power, 0);
  close(result.equivalentResistance, 100.001);
});

test('direct and indirect ideal-source wire shorts fail visibly', () => {
  fault(circuit([component('b', 'battery')], [['b:p', 'b:n']]), 'shortCircuit', 'b');
  fault(circuit([component('b', 'battery'), component('r', 'resistor')], [
    ['b:p', 'r:p'], ['r:p', 'r:n'], ['r:n', 'b:n'],
  ]), 'shortCircuit', 'b');
});

test('unsafe source current above 20 A is a short circuit', () => {
  const result = fault(loadCircuit('resistor', { resistance: 0.1 }), 'shortCircuit', 'source');
  close(result.sourceCurrent, 90);
  close(result.components.load.power, 810);
  success(loadCircuit('resistor', { resistance: 0.45 }));
});

test('conflicting parallel sources and redundant ideal sources have distinct explicit faults', () => {
  const make = (voltage) => circuit([
    component('b1', 'battery'), component('b2', 'battery', { voltage }),
  ], [['b1:p', 'b2:p'], ['b1:n', 'b2:n']]);
  fault(make(6), 'conflictingSources');
  fault(make(9), 'singularCircuit');
});

test('ideal-source loops detect incompatible and underdetermined voltage constraints', () => {
  const make = (voltage) => circuit([
    component('a', 'battery', { voltage: 2 }), component('b', 'battery', { voltage: 3 }),
    component('c', 'battery', { voltage }),
  ], [['a:n', 'b:p'], ['a:p', 'c:p'], ['b:n', 'c:n']]);
  fault(make(6), 'conflictingSources');
  fault(make(5), 'singularCircuit');
});

test('series sources add voltage and report summed source-current magnitudes', () => {
  const result = success(circuit([
    component('b1', 'battery', { voltage: 3 }), component('b2', 'storage', { voltage: 6 }),
    component('r', 'resistor'),
  ], [['b1:n', 'b2:p'], ['b1:p', 'r:p'], ['b2:n', 'r:n']]));
  close(result.components.r.voltage, 9);
  close(result.components.b1.current, -0.09);
  close(result.components.b2.current, -0.09);
  close(result.sourceCurrent, 0.18);
  close(result.totalPower, 0.81);
  assert.equal(result.equivalentResistance, null);
});

test('a source absorbing power has positive signed power', () => {
  const result = success(circuit([
    component('b1', 'battery'), component('b2', 'battery', { voltage: 3 }),
    component('r', 'resistor'),
  ], [['b1:p', 'r:p'], ['r:n', 'b2:p'], ['b1:n', 'b2:n']]));
  close(result.components.r.current, 0.06);
  close(result.components.b1.power, -0.54);
  close(result.components.b2.power, 0.18);
  close(result.totalPower, 0.54);
  close(result.sourceCurrent, 0.12);
});

test('LED with a limiting resistor uses its forward drop and on resistance', () => {
  const result = success(circuit([
    component('b', 'battery'), component('r', 'resistor', { resistance: 1000 }), component('led', 'led'),
  ], [['b:p', 'r:p'], ['r:n', 'led:p'], ['led:n', 'b:n']]));
  const current = 7 / 1001;
  close(result.components.led.current, current);
  close(result.components.led.voltage, 2 + current);
  close(result.components.led.power, (2 + current) * current);
  close(result.components.r.voltage, 1000 * current);
  close(result.totalPower, 9 * current);
  assert.equal(result.components.led.lit, true);
});

test('reverse LED and below-threshold LED are off without reverse leakage', () => {
  const reverse = success(loadCircuit('led', {}, 9, true));
  close(reverse.components.load.voltage, -9);
  close(reverse.components.load.current, 0);
  assert.equal(reverse.components.load.lit, false);
  const low = success(loadCircuit('led', {}, 1));
  close(low.components.load.voltage, 1);
  close(low.sourceCurrent, 0);
  assert.equal(low.components.load.lit, false);
});

test('an LED connected without a limiting resistor faults on actual overcurrent', () => {
  const result = fault(loadCircuit('led'), 'ledOvercurrent', 'load');
  close(result.components.load.current, 7);
  close(result.components.load.power, 63);
  success(loadCircuit('led', { maxCurrent: 0.03, onResistance: 100 }, 3));
});

test('diodes support forward drop, reverse blocking, and series chains', () => {
  const forward = success(loadCircuit('diode', { onResistance: 100 }));
  close(forward.components.load.current, 0.083);
  close(forward.totalPower, 0.747);
  close(success(loadCircuit('diode', {}, 9, true)).sourceCurrent, 0);
  const chain = success(circuit([
    component('b', 'battery'), component('r', 'resistor'),
    component('d1', 'diode'), component('d2', 'diode'), component('d3', 'diode'),
  ], [
    ['b:p', 'r:p'], ['r:n', 'd1:p'], ['d1:n', 'd2:p'], ['d2:n', 'd3:p'], ['d3:n', 'b:n'],
  ]));
  close(chain.sourceCurrent, (9 - 2.1) / 103);
  close(chain.components.d2.voltage, 0.7 + chain.sourceCurrent);
});

test('fuses report normal current, then trip open and retain an overload fault', () => {
  const make = (resistance, params = {}) => circuit([
    component('b', 'battery'), component('f', 'fuse', params),
    component('r', 'resistor', { resistance }),
  ], [['b:p', 'f:p'], ['f:n', 'r:p'], ['r:n', 'b:n']]);
  const safe = success(make(100));
  close(safe.components.f.current, 9 / 100.001);
  assert.equal(safe.components.f.tripped, false);
  const overloaded = fault(make(10), 'overloaded', 'f');
  assert.equal(overloaded.components.f.tripped, true);
  close(overloaded.components.f.current, 0);
  close(overloaded.components.f.voltage, 9);
  close(overloaded.components.r.current, 0);
  close(overloaded.sourceCurrent, 0);
  success(make(10, { rating: 1 }));
});

test('all source types honor voltage defaults; solar scales voltage by normalized light', () => {
  for (const type of ['battery', 'generator', 'solar', 'storage']) {
    const input = loadCircuit();
    input.components[0].type = type;
    close(success(input).sourceCurrent, 0.09);
  }
  const input = loadCircuit();
  input.components[0] = component('source', 'solar', { voltage: 12, light: 0.25 });
  close(success(input).sourceCurrent, 0.03);
  input.components[0].params.light = 0;
  const dark = success(input);
  close(dark.sourceCurrent, 0);
  close(dark.components.source.voltage, 0);
  assert.equal(dark.equivalentResistance, null);
});

test('resistive loads use explicit resistance and bulb light follows dissipated power', () => {
  for (const type of ['resistor', 'bulb', 'potentiometer', 'motor', 'coil', 'heater', 'alarm', 'blinds']) {
    close(success(loadCircuit(type)).components.load.current, 0.09);
    close(success(loadCircuit(type, { resistance: 300 })).components.load.power, 0.27);
  }
  assert.equal(success(loadCircuit('bulb')).components.load.lit, true);
  const off = success(circuit([component('bulb', 'bulb')]));
  assert.equal(off.components.bulb.lit, false);
});

test('LDR and NTC models have documented, reproducible resistance curves', () => {
  close(success(loadCircuit('ldr', { light: 1 })).sourceCurrent, 0.09);
  close(success(loadCircuit('ldr', { light: 0.1 })).sourceCurrent, 0.009);
  close(success(loadCircuit('ldr', { light: 0 })).sourceCurrent, 0.00009);
  close(success(loadCircuit('ntc', { temperature: 25 })).sourceCurrent, 0.09);
  const resistance = 100 * Math.exp(3950 * (1 / 323.15 - 1 / 298.15));
  close(success(loadCircuit('ntc', { temperature: 50 })).sourceCurrent, 9 / resistance);
});

test('capacitor and transformer are open at DC, with explicit model warnings', () => {
  for (const type of ['capacitor', 'transformer']) {
    const result = success(loadCircuit(type));
    close(result.components.load.voltage, 9);
    close(result.components.load.current, 0);
    close(result.totalPower, 0);
    assert.ok(result.warnings.some((w) => w.code === 'dcOpen' && w.componentId === 'load'));
  }
});

test('transistor uses base-emitter threshold and a resistive collector-emitter path', () => {
  const make = (voltage) => circuit([
    component('b', 'battery'), component('control', 'battery', { voltage }),
    component('r', 'resistor'), component('q', 'transistor'),
  ], [
    ['b:p', 'r:p'], ['r:n', 'q:c'], ['q:e', 'b:n'],
    ['control:n', 'q:e'], ['control:p', 'q:b'],
  ]);
  const off = success(make(0.6));
  close(off.components.q.current, 0);
  close(off.components.q.voltage, 9);
  const on = success(make(0.8));
  close(on.components.q.current, 9 / 101);
  close(on.components.q.voltage, 9 / 101);
  close(on.components.q.power, (9 / 101) ** 2);
  close(on.components.control.current, 0);
  close(on.totalPower, 81 / 101);
  assert.ok(on.warnings.some((w) => w.code === 'simplifiedModels' && w.componentId === 'q'));
});

test('floating transistor controls do not turn on based on unrelated island reference voltages', () => {
  const result = success(circuit([
    component('b', 'battery'), component('control', 'battery'),
    component('r', 'resistor'), component('q', 'transistor'),
  ], [['b:p', 'r:p'], ['r:n', 'q:c'], ['q:e', 'b:n'], ['control:p', 'q:b']]));
  close(result.components.q.current, 0);
  assert.ok(result.warnings.some((w) => w.code === 'floatingControl' && w.componentId === 'q'));
});

test('relay coil controls normally-open isolated contacts, including their dissipated power', () => {
  const make = (voltage) => circuit([
    component('coilSupply', 'battery', { voltage }), component('b', 'battery', { voltage: 6 }),
    component('r', 'resistor'), component('relay', 'relay'),
  ], [
    ['coilSupply:p', 'relay:p'], ['coilSupply:n', 'relay:n'],
    ['b:p', 'relay:com'], ['relay:no', 'r:p'], ['r:n', 'b:n'],
  ]);
  const off = success(make(2));
  close(off.components.relay.current, 0.02);
  close(off.components.r.current, 0);
  const on = success(make(9));
  const contactCurrent = 6 / 100.001;
  close(on.components.relay.voltage, 9);
  close(on.components.relay.current, 0.09);
  close(on.components.r.current, contactCurrent);
  close(on.components.relay.power, 0.81 + contactCurrent ** 2 * 0.001);
  close(on.totalPower, 0.81 + 6 * contactCurrent);
});

test('oscillating ideal threshold models report nonConvergence instead of a fabricated solution', () => {
  fault(circuit([
    component('b', 'battery'), component('r', 'resistor'), component('q', 'transistor'),
  ], [['b:p', 'r:p'], ['r:n', 'q:c'], ['q:c', 'q:b'], ['q:e', 'b:n']]), 'nonConvergence');
});

test('input is not mutated and repeated solves do not retain fuse or nonlinear state', () => {
  const input = loadCircuit('led', { onResistance: 1000 });
  const original = structuredClone(input);
  const freeze = (value) => {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
  };
  freeze(input);
  const first = success(input);
  assert.deepEqual(success(input), first);
  assert.deepEqual(input, original);
  const fuse = loadCircuit('fuse');
  fault(fuse, 'overloaded');
  fuse.components[1].params.resistance = 100;
  assert.equal(success(fuse).components.load.tripped, false);
});

test('component IDs that are object prototype names remain ordinary own result keys', () => {
  const result = success(circuit([
    component('__proto__', 'battery'), component('constructor', 'resistor'),
  ], [['__proto__:p', 'constructor:p'], ['__proto__:n', 'constructor:n']]));
  assert.ok(Object.hasOwn(result.components, '__proto__'));
  close(result.components.constructor.current, 0.09);
});

test('invalid structures, identifiers, terminals, and parameters are rejected', async (t) => {
  const badInputs = [
    undefined, null, [], {}, { components: [], wires: null },
    circuit([null]), circuit([{}]), circuit([component('', 'resistor')]),
    circuit([component('r', 'unknown')]),
    circuit([component('r', 'resistor'), component('r', 'battery')]),
    { components: [], wires: [null] },
    circuit([component('r', 'resistor')], [['r:p', 'missing:n']]),
    circuit([component('r', 'resistor')], [['r:b', 'r:n']]),
    circuit([component('q', 'transistor')], [['q:p', 'q:e']]),
    { components: [component('r', 'resistor')], wires: [{ from: 'r:p', to: 'r:n' }] },
    { components: [component('r', 'resistor')], wires: [
      { id: 'w', from: 'r:p', to: 'r:n' }, { id: 'w', from: 'r:p', to: 'r:n' },
    ] },
    circuit([{ ...component('r', 'resistor'), params: null }]),
    circuit([{ ...component('r', 'resistor'), x: Infinity }]),
  ];
  for (const value of [0, -1, NaN, Infinity, '100', null]) {
    for (const key of ['resistance', 'voltage', 'forwardVoltage', 'onResistance', 'maxCurrent', 'rating', 'pickupVoltage']) {
      badInputs.push(circuit([component('r', 'resistor', { [key]: value })]));
    }
  }
  for (const value of [-0.1, 1.1, Infinity, NaN, '0.5', null]) {
    badInputs.push(loadCircuit('ldr', { light: value }));
  }
  for (const value of [-273.15, -300, NaN, Infinity, '25', null]) {
    badInputs.push(loadCircuit('ntc', { temperature: value }));
  }
  for (const closed of [0, 1, 'true', null]) badInputs.push(loadCircuit('switch', { closed }));
  for (const [index, input] of badInputs.entries()) {
    await t.test(`invalid input ${index + 1}`, () => fault(input, 'invalidCircuit'));
  }
});

test('component and wire bounds are enforced, including the exact allowed boundaries', () => {
  success(circuit(Array.from({ length: 150 }, (_, i) => component(`r${i}`, 'resistor'))));
  fault(circuit(Array.from({ length: 151 }, (_, i) => component(`r${i}`, 'resistor'))), 'invalidCircuit');
  const input = circuit([component('r', 'resistor')], Array.from({ length: 400 }, () => ['r:p', 'r:n']));
  success(input);
  input.wires.push({ id: 'extra', from: 'r:p', to: 'r:n' });
  fault(input, 'invalidCircuit');
});

test('a diode just below threshold never conducts appreciable reverse current with low on resistance', () => {
  const result = success(loadCircuit('diode', { onResistance: 0.000001 }, 0.7 - 1e-11));
  close(result.components.load.current, 0, 1e-12);
  close(result.sourceCurrent, 0, 1e-12);
});

test('a wire-bypassed resistor does not perturb KCL, even with very low resistance', () => {
  const input = loadCircuit();
  input.components.push(component('bypassed', 'resistor', { resistance: 1e-20 }));
  input.wires.push(
    { id: 'wa', from: 'source:p', to: 'bypassed:p' },
    { id: 'wb', from: 'source:p', to: 'bypassed:n' },
  );
  const result = success(input);
  close(result.components.bypassed.current, 0);
  close(result.sourceCurrent, 0.09);
  close(result.totalPower + result.components.source.power, 0);
});

test('maximum-size loaded series circuit solves numerically; opening it has null equivalent resistance', () => {
  const components = [component('b', 'battery')];
  const connections = [];
  for (let i = 0; i < 149; i += 1) {
    components.push(component(`r${i}`, 'resistor'));
    connections.push([i === 0 ? 'b:p' : `r${i - 1}:n`, `r${i}:p`]);
  }
  connections.push(['r148:n', 'b:n']);
  const closed = success(circuit(components, connections));
  close(closed.sourceCurrent, 9 / 14900);
  close(closed.equivalentResistance, 14900);
  close(closed.components.r74.voltage, 9 / 149);
  connections.pop();
  const open = success(circuit(components, connections));
  close(open.sourceCurrent, 0);
  assert.equal(open.equivalentResistance, null);
});

test('deterministic meshed resistor networks satisfy KCL, Ohm law, bounds, and energy conservation', () => {
  let seed = 20261221;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (let sample = 0; sample < 8; sample += 1) {
    const components = [component('b', 'battery')];
    const connections = [];
    const terminals = new Map([[0, 'b:p'], [11, 'b:n']]);
    const branches = [];
    const attach = (node, terminal) => {
      if (terminals.has(node)) connections.push([terminals.get(node), terminal]);
      else terminals.set(node, terminal);
    };
    const add = (a, b) => {
      const id = `r${branches.length}`;
      const resistance = 10 + Math.floor(990 * random());
      components.push(component(id, 'resistor', { resistance }));
      branches.push({ id, a, b, resistance });
      attach(a, `${id}:p`);
      attach(b, `${id}:n`);
    };
    for (let i = 0; i < 11; i += 1) add(i, i + 1);
    for (let i = 0; i < 25; i += 1) {
      const a = Math.floor(random() * 12);
      const b = (a + 1 + Math.floor(random() * 11)) % 12;
      add(a, b);
    }
    const input = circuit(components, connections);
    const result = success(input);
    const kcl = Array(12).fill(0);
    for (const { id, a, b, resistance } of branches) {
      const values = result.components[id];
      close(values.voltage, result.nodes[terminals.get(a)] - result.nodes[terminals.get(b)]);
      close(values.current, values.voltage / resistance);
      close(values.power, values.current ** 2 * resistance);
      kcl[a] += values.current;
      kcl[b] -= values.current;
    }
    kcl[0] += result.components.b.current;
    kcl[11] -= result.components.b.current;
    for (const residual of kcl) close(residual, 0);
    for (const voltage of Object.values(result.nodes)) assert.ok(voltage >= -1e-8 && voltage <= 9 + 1e-8);
    close(result.totalPower + result.components.b.power, 0);
    const reordered = success({ components: [...input.components].reverse(), wires: [...input.wires].reverse() });
    for (const { id } of components) {
      close(reordered.components[id].current, result.components[id].current);
      close(reordered.components[id].power, result.components[id].power);
    }
  }
});