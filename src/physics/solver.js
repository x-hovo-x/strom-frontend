/**
 * Pure, steady-state DC solver (SI units), not a transient, AC, or house-logic simulator.
 * Wires merge nets; each conductive island uses its first source's n terminal as 0 V.
 * Unsourced islands are assigned 0 V and flagged floatingIsland. Voltages between
 * separate islands are reference-dependent, not a prediction of stored charge.
 *
 * Voltage/current are signed p -> n (c -> e for a transistor); source current is
 * negative when delivering power. sourceCurrent sums absolute source currents,
 * including absorbing sources. totalPower sums positive component powers, including
 * absorbing sources. equivalentResistance is V / sourceCurrent for one loaded source,
 * otherwise null. Relay voltage/current describe its coil; power includes contacts.
 *
 * Resistive loads default to 100 ohms, including bulbs and two-terminal potentiometers.
 * LDR: R = resistance / max(light, .001), light defaults to 1. NTC: resistance at
 * 25 C, beta = 3950 K, temperature defaults to 25 C. No thermal/mechanical feedback.
 * Solar scales ideal voltage by light (default 1); other sources are ideal DC.
 * Switch/contact onResistance defaults to .001 ohm; ammeter/fuse/breaker resistance to .001.
 * Multimeter voltage mode uses a high finite input resistance, current mode a low shunt;
 * its selected range is checked for overrange, but accuracy and instrument fuses are absent.
 * Diodes/LEDs use I = max(0, (V - forwardVoltage) / onResistance), with no breakdown.
 * Transistor: infinite base impedance, c-e resistor (default 1 ohm) enabled by
 * Vbe >= thresholdVoltage (default .7 V), no gain/saturation model. An unrelated
 * base island cannot enable it (floatingControl warning). Relay: resistive coil,
 * normally-open contacts enabled by |Vcoil| >= pickupVoltage, no hysteresis/delay.
 * Fuse/breaker: instantaneous opening above rating (default .2 A), re-solved after tripping;
 * overloaded results contain post-trip values. Trip state does not persist across calls.
 * Capacitor/transformer are open (dcOpen warning); no initial charge/AC coupling.
 * motion/temperature/door/controller only obey params.closed (default true).
 *
 * simplifiedModels warnings identify approximations. Ideal-source loops fail as
 * conflictingSources or singularCircuit; wire shorts / source currents >20 A as
 * shortCircuit. Nonlinear active-set cycles or 128 iterations fail nonConvergence.
 * Numerically singular/ill-conditioned systems fail singularCircuit, never NaN.
 * Unsolvable results contain zero placeholders, not a partial solution. Overcurrent
 * faults retain solved values (except fuses, which open before final reporting).
 * Inputs are bounded to 150 components / 400 wires. Known electrical parameters
 * must be finite and positive, except light [0,1] and temperature > absolute zero.
 * Position/rotation are optional finite metadata and do not affect connectivity.
 */

const SOURCES = new Set(['battery', 'generator', 'solar', 'storage']);
const RESISTIVE = new Set([
  'resistor', 'bulb', 'potentiometer', 'ldr', 'ntc', 'motor', 'coil', 'heater', 'alarm', 'blinds',
]);
const CONTROLLED = new Set(['switch', 'motion', 'temperature', 'door', 'controller']);
const DIODES = new Set(['diode', 'led']);
const OPEN = new Set(['capacitor', 'voltmeter', 'transformer']);
const SIMPLIFIED = new Set([
  'generator', 'solar', 'storage', 'bulb', 'ldr', 'ntc', 'motor', 'coil', 'heater', 'alarm',
  'blinds', 'diode', 'led', 'transistor', 'relay', 'fuse', 'breaker', 'multimeter', 'transformer',
  'motion', 'temperature', 'door', 'controller',
]);
const TYPES = new Set([
  ...SOURCES, ...RESISTIVE, ...CONTROLLED, ...DIODES, ...OPEN,
  'ammeter', 'fuse', 'breaker', 'multimeter', 'transistor', 'relay',
]);
const POSITIVE_PARAMS = [
  'voltage', 'resistance', 'forwardVoltage', 'maxCurrent', 'onResistance',
  'rating', 'pickupVoltage', 'thresholdVoltage', 'range', 'inputResistance', 'shuntResistance',
];
const EPSILON = 1e-10;

class CircuitFault extends Error {
  constructor(code, componentId) {
    super(code);
    this.fault = componentId === undefined ? { code } : { code, componentId };
  }
}

class UnionFind {
  constructor(size) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Uint8Array(size);
  }

  find(value) {
    if (this.parent[value] !== value) this.parent[value] = this.find(this.parent[value]);
    return this.parent[value];
  }

  union(a, b) {
    let left = this.find(a);
    let right = this.find(b);
    if (left === right) return false;
    if (this.rank[left] < this.rank[right]) [left, right] = [right, left];
    this.parent[right] = left;
    if (this.rank[left] === this.rank[right]) this.rank[left] += 1;
    return true;
  }
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => typeof value === 'string' && value.trim().length > 0;
const clean = (value) => value === 0 ? 0 : value;

function validate(circuit) {
  if (!isRecord(circuit) || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)
    || circuit.components.length > 150 || circuit.wires.length > 400) {
    throw new CircuitFault('invalidCircuit');
  }
  const ids = new Set();
  const terminals = new Map();
  const models = [];
  for (const component of circuit.components) {
    if (!isRecord(component) || !isId(component.id)) throw new CircuitFault('invalidCircuit');
    const { id, type } = component;
    const invalid = () => { throw new CircuitFault('invalidCircuit', id); };
    if (ids.has(id) || !TYPES.has(type)) invalid();
    ids.add(id);
    for (const key of ['x', 'y', 'rotation']) {
      if (component[key] !== undefined && !Number.isFinite(component[key])) invalid();
    }
    const params = component.params === undefined ? {} : component.params;
    if (!isRecord(params)) invalid();
    for (const key of POSITIVE_PARAMS) {
      if (key in params && (!Number.isFinite(params[key]) || params[key] <= 0)) invalid();
    }
    if ('light' in params && (!Number.isFinite(params.light) || params.light < 0 || params.light > 1)) invalid();
    if ('temperature' in params && (!Number.isFinite(params.temperature) || params.temperature <= -273.15)) invalid();
    if ('closed' in params && typeof params.closed !== 'boolean') invalid();
    if (type === 'multimeter' && !['voltage', 'current'].includes(params.mode ?? 'voltage')) invalid();
    let resistance = type === 'multimeter'
      ? (params.mode ?? 'voltage') === 'current' ? params.shuntResistance ?? 0.01 : params.inputResistance ?? 10000000
      : params.resistance ?? (type === 'ammeter' || type === 'fuse' || type === 'breaker' ? 0.001 : 100);
    if (type === 'ldr') resistance /= Math.max(params.light ?? 1, 0.001);
    if (type === 'ntc') resistance *= Math.exp(3950 * (1 / ((params.temperature ?? 25) + 273.15) - 1 / 298.15));
    if (!Number.isFinite(resistance) || resistance <= 0 || !Number.isFinite(1 / resistance)) invalid();
    const names = type === 'transistor' ? ['b', 'c', 'e']
      : type === 'relay' ? ['p', 'n', 'com', 'no']
      : type === 'transformer' ? ['p', 'n', 's1', 's2'] : ['p', 'n'];
    const pins = {};
    for (const name of names) {
      const terminal = `${id}:${name}`;
      if (terminals.has(terminal)) invalid();
      pins[name] = terminals.size;
      terminals.set(terminal, terminals.size);
    }
    models.push({ id, type, params: { ...params }, resistance, pins,
      nonlinear: DIODES.has(type) || type === 'transistor' || type === 'relay',
      on: DIODES.has(type), tripped: false });
  }
  const nets = new UnionFind(terminals.size);
  const wireIds = new Set();
  for (const wire of circuit.wires) {
    if (!isRecord(wire) || !isId(wire.id) || wireIds.has(wire.id)
      || !terminals.has(wire.from) || !terminals.has(wire.to)) {
      throw new CircuitFault('invalidCircuit');
    }
    wireIds.add(wire.id);
    nets.union(terminals.get(wire.from), terminals.get(wire.to));
  }
  for (const [terminal, index] of terminals) terminals.set(terminal, nets.find(index));
  for (const model of models) {
    for (const name of Object.keys(model.pins)) model.pins[name] = nets.find(model.pins[name]);
  }
  return { models, terminals, roots: [...new Set(terminals.values())], size: terminals.size };
}

function makeBranches(models) {
  const branches = [];
  for (const model of models) {
    const { type, params, pins } = model;
    const source = SOURCES.has(type);
    let resistance = model.resistance;
    let offset = 0;
    if (OPEN.has(type) || ((type === 'fuse' || type === 'breaker') && model.tripped)) resistance = null;
    if (CONTROLLED.has(type)) resistance = (params.closed ?? true) ? (params.onResistance ?? 0.001) : null;
    if (DIODES.has(type)) {
      resistance = model.on ? (params.onResistance ?? 1) : null;
      offset = model.on ? (params.forwardVoltage ?? (type === 'led' ? 2 : 0.7)) : 0;
    }
    if (type === 'transistor') resistance = model.on ? (params.onResistance ?? 1) : null;
    const main = {
      model, source, a: type === 'transistor' ? pins.c : pins.p,
      b: type === 'transistor' ? pins.e : pins.n, resistance, offset,
      voltage: source ? (params.voltage ?? 9) * (type === 'solar' ? (params.light ?? 1) : 1) : 0,
    };
    model.main = main;
    model.contact = null;
    branches.push(main);
    if (type === 'relay') {
      model.contact = { model, source: false, a: pins.com, b: pins.no, offset: 0,
        resistance: model.on ? (params.onResistance ?? 0.001) : null };
      branches.push(model.contact);
    }
  }
  return branches;
}

function checkSources(branches, size) {
  const graph = new Map();
  const forest = new UnionFind(size);
  let redundant;
  for (const branch of branches.filter((entry) => entry.source)) {
    const { a, b, voltage, model } = branch;
    if (a === b) throw new CircuitFault('shortCircuit', model.id);
    if (!forest.union(a, b)) redundant = model.id;
    if (!graph.has(a)) graph.set(a, []);
    if (!graph.has(b)) graph.set(b, []);
    graph.get(a).push({ to: b, delta: -voltage, id: model.id });
    graph.get(b).push({ to: a, delta: voltage, id: model.id });
  }
  const potentials = new Map();
  for (const root of graph.keys()) {
    if (potentials.has(root)) continue;
    potentials.set(root, 0);
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      for (const { to, delta, id } of graph.get(node)) {
        const value = potentials.get(node) + delta;
        if (!Number.isFinite(value)) throw new CircuitFault('singularCircuit', id);
        if (!potentials.has(to)) {
          potentials.set(to, value);
          stack.push(to);
        } else if (Math.abs(value - potentials.get(to)) > 1e-9 * Math.max(1, Math.abs(value), Math.abs(potentials.get(to)))) {
          throw new CircuitFault('conflictingSources', id);
        }
      }
    }
  }
  if (redundant !== undefined) throw new CircuitFault('singularCircuit', redundant);
}

function solveLinear(matrix, rhs) {
  const original = matrix.map((row) => row.slice());
  const originalRhs = rhs.slice();
  const size = rhs.length;
  const scales = matrix.map((row) => Math.max(...row.map(Math.abs)));
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(matrix[row][column]) / scales[row] > Math.abs(matrix[pivot][column]) / scales[pivot]) pivot = row;
    }
    if (!scales[pivot] || Math.abs(matrix[pivot][column]) / scales[pivot] < 1e-12) {
      throw new CircuitFault('singularCircuit');
    }
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    [rhs[column], rhs[pivot]] = [rhs[pivot], rhs[column]];
    [scales[column], scales[pivot]] = [scales[pivot], scales[column]];
    for (let row = column + 1; row < size; row += 1) {
      const factor = matrix[row][column] / matrix[column][column];
      matrix[row][column] = 0;
      for (let k = column + 1; k < size; k += 1) matrix[row][k] -= factor * matrix[column][k];
      rhs[row] -= factor * rhs[column];
    }
  }
  const solution = new Float64Array(size);
  for (let row = size - 1; row >= 0; row -= 1) {
    let value = rhs[row];
    for (let column = row + 1; column < size; column += 1) value -= matrix[row][column] * solution[column];
    solution[row] = value / matrix[row][row];
    if (!Number.isFinite(solution[row])) throw new CircuitFault('singularCircuit');
  }
  for (let row = 0; row < size; row += 1) {
    let sum = 0;
    let magnitude = Math.abs(originalRhs[row]);
    for (let column = 0; column < size; column += 1) {
      const value = original[row][column] * solution[column];
      sum += value;
      magnitude += Math.abs(value);
    }
    if (!Number.isFinite(sum) || Math.abs(sum - originalRhs[row]) > 1e-8 * Math.max(1, magnitude)) {
      throw new CircuitFault('singularCircuit');
    }
  }
  return solution;
}

function solveNetwork(data) {
  const { models, roots, size } = data;
  const branches = makeBranches(models);
  const active = branches.filter((branch) => branch.source || branch.resistance !== null);
  const groups = new UnionFind(size);
  for (const branch of active) groups.union(branch.a, branch.b);
  const islands = new Map();
  for (const root of roots) {
    const group = groups.find(root);
    if (!islands.has(group)) islands.set(group, { nodes: [], branches: [], sources: [] });
    islands.get(group).nodes.push(root);
  }
  for (const branch of active) {
    const island = islands.get(groups.find(branch.a));
    island.branches.push(branch);
    if (branch.source) island.sources.push(branch);
  }
  const voltages = new Float64Array(size);
  const currents = new Map();
  const sourcedGroups = new Set();
  for (const [group, island] of islands) {
    if (!island.sources.length) continue;
    sourcedGroups.add(group);
    const ground = island.sources[0].b;
    const unknowns = island.nodes.filter((node) => node !== ground);
    const indexes = new Map(unknowns.map((node, index) => [node, index]));
    const dimension = unknowns.length + island.sources.length;
    const matrix = Array.from({ length: dimension }, () => new Float64Array(dimension));
    const rhs = new Float64Array(dimension);
    const stamp = (row, column, value) => {
      if (row !== undefined && column !== undefined) matrix[row][column] += value;
    };
    for (const branch of island.branches) {
      if (branch.source || branch.a === branch.b) continue;
      const a = indexes.get(branch.a);
      const b = indexes.get(branch.b);
      const conductance = 1 / branch.resistance;
      stamp(a, a, conductance);
      stamp(b, b, conductance);
      stamp(a, b, -conductance);
      stamp(b, a, -conductance);
      if (a !== undefined) rhs[a] += conductance * branch.offset;
      if (b !== undefined) rhs[b] -= conductance * branch.offset;
    }
    island.sources.forEach((branch, index) => {
      const sourceIndex = unknowns.length + index;
      const a = indexes.get(branch.a);
      const b = indexes.get(branch.b);
      stamp(a, sourceIndex, 1);
      stamp(b, sourceIndex, -1);
      stamp(sourceIndex, a, 1);
      stamp(sourceIndex, b, -1);
      rhs[sourceIndex] = branch.voltage;
    });
    const solution = solveLinear(matrix, rhs);
    unknowns.forEach((node, index) => { voltages[node] = solution[index]; });
    island.sources.forEach((branch, index) => { currents.set(branch, solution[unknowns.length + index]); });
  }
  for (const source of active.filter((branch) => branch.source)) {
    const alternatePaths = new UnionFind(size);
    for (const branch of active) {
      if (branch !== source) alternatePaths.union(branch.a, branch.b);
    }
    if (alternatePaths.find(source.a) !== alternatePaths.find(source.b)) currents.set(source, 0);
  }
  for (const branch of branches) {
    branch.voltage = voltages[branch.a] - voltages[branch.b];
    branch.current = branch.source ? currents.get(branch) : branch.resistance === null
      || !sourcedGroups.has(groups.find(branch.a)) ? 0 : (branch.voltage - branch.offset) / branch.resistance;
    if (DIODES.has(branch.model.type) && branch.current < 0 && branch.current >= -EPSILON) branch.current = 0;
    branch.power = branch.voltage * branch.current;
    if (![branch.voltage, branch.current, branch.power].every(Number.isFinite)) {
      throw new CircuitFault('singularCircuit', branch.model.id);
    }
  }
  return { voltages, groups, sourcedGroups };
}

function solveNonlinear(data) {
  const nonlinear = data.models.filter((model) => model.nonlinear);
  const seen = new Set();
  for (let iteration = 0; iteration < 128; iteration += 1) {
    const signature = nonlinear.map((model) => model.on ? '1' : '0').join('');
    if (seen.has(signature)) throw new CircuitFault('nonConvergence');
    seen.add(signature);
    const solution = solveNetwork(data);
    const next = nonlinear.map((model) => {
      const { type, main, pins, params } = model;
      if (DIODES.has(type)) {
        const threshold = params.forwardVoltage ?? (type === 'led' ? 2 : 0.7);
        const overdrive = (main.voltage - threshold) / (params.onResistance ?? 1);
        return model.on ? overdrive >= -EPSILON : overdrive > EPSILON;
      }
      if (type === 'relay') return Math.abs(main.voltage) >= (params.pickupVoltage ?? 3);
      return solution.groups.find(pins.b) === solution.groups.find(pins.e)
        && solution.voltages[pins.b] - solution.voltages[pins.e] >= (params.thresholdVoltage ?? 0.7);
    });
    if (next.every((on, index) => on === nonlinear[index].on)) return solution;
    nonlinear.forEach((model, index) => { model.on = next[index]; });
  }
  throw new CircuitFault('nonConvergence');
}

function warn(result, code, componentId) {
  if (!result.warnings.some((warning) => warning.code === code && warning.componentId === componentId)) {
    result.warnings.push({ code, componentId });
  }
}

function render(result, data, solution) {
  const entries = data.models.map((model) => {
    const { main, contact, type } = model;
    const values = { voltage: clean(main.voltage), current: clean(main.current),
      power: clean(main.power + (contact?.power ?? 0)) };
    values.terminalCurrents = Object.fromEntries(Object.keys(model.pins).map((pin) => [pin, 0]));
    if (type === 'transistor') Object.assign(values.terminalCurrents, {c: clean(main.current), e: clean(-main.current)});
    else Object.assign(values.terminalCurrents, {p: clean(main.current), n: clean(-main.current)});
    if (contact) Object.assign(values.terminalCurrents, {com: clean(contact.current), no: clean(-contact.current)});
    if (type === 'led' || type === 'bulb') values.lit = type === 'led' ? values.current > EPSILON : values.power > EPSILON;
    if (type === 'fuse' || type === 'breaker') values.tripped = model.tripped;
    if (type === 'multimeter') {
      values.meterMode = model.params.mode ?? 'voltage';
      values.meterRange = model.params.range ?? (values.meterMode === 'voltage' ? 20 : 0.2);
      values.meterReading = Math.abs(values.meterMode === 'current' ? values.current : values.voltage);
      values.overrange = values.meterReading > values.meterRange * (1 + EPSILON);
    }
    if (!Number.isFinite(values.power)) throw new CircuitFault('singularCircuit', model.id);
    return [model.id, values];
  });
  const sources = data.models.filter((model) => SOURCES.has(model.type));
  const sourceCurrent = sources.reduce((sum, source) => sum + Math.abs(source.main.current), 0);
  const totalPower = entries.reduce((sum, [, value]) => sum + Math.max(0, value.power), 0);
  const equivalentResistance = sources.length === 1 && sourceCurrent > 0
    ? sources[0].main.voltage / sourceCurrent : null;
  if (![sourceCurrent, totalPower].every(Number.isFinite)
    || (equivalentResistance !== null && !Number.isFinite(equivalentResistance))) {
    throw new CircuitFault('singularCircuit');
  }
  result.components = Object.fromEntries(entries);
  result.nodes = Object.fromEntries([...data.terminals].map(([terminal, root]) => [terminal, clean(solution.voltages[root])]));
  result.sourceCurrent = sourceCurrent;
  result.totalPower = totalPower;
  result.equivalentResistance = equivalentResistance;
  for (const model of data.models) {
    if (Object.values(model.pins).some((pin) => !solution.sourcedGroups.has(solution.groups.find(pin)))) {
      warn(result, 'floatingIsland', model.id);
    }
    if (model.type === 'transistor' && solution.groups.find(model.pins.b) !== solution.groups.find(model.pins.e)) {
      warn(result, 'floatingControl', model.id);
    }
  }
}

export function solveCircuit(circuit) {
  const result = { ok: false, fault: null, warnings: [], components: {}, nodes: {},
    sourceCurrent: 0, totalPower: 0, equivalentResistance: null };
  try {
    const data = validate(circuit);
    result.components = Object.fromEntries(data.models.map((model) => {
      const values = { voltage: 0, current: 0, power: 0 };
      if (model.type === 'led' || model.type === 'bulb') values.lit = false;
      if (model.type === 'fuse' || model.type === 'breaker') values.tripped = false;
      if (SIMPLIFIED.has(model.type)) warn(result, 'simplifiedModels', model.id);
      if (model.type === 'capacitor' || model.type === 'transformer') warn(result, 'dcOpen', model.id);
      return [model.id, values];
    }));
    result.nodes = Object.fromEntries([...data.terminals.keys()].map((terminal) => [terminal, 0]));
    checkSources(makeBranches(data.models), data.size);
    let overload = null;
    let solution;
    for (let pass = 0; pass <= data.models.length; pass += 1) {
      solution = solveNonlinear(data);
      const tripping = data.models.filter((model) => (model.type === 'fuse' || model.type === 'breaker') && !model.tripped
        && Math.abs(model.main.current) > (model.params.rating ?? 0.2) * (1 + EPSILON));
      if (!tripping.length) break;
      overload ??= { code: 'overloaded', componentId: tripping[0].id };
      tripping.forEach((model) => { model.tripped = true; });
    }
    render(result, data, solution);
    for (const model of data.models.filter((entry) => entry.type === 'multimeter')) {
      if (result.components[model.id]?.overrange) warn(result, 'measurementOverrange', model.id);
    }
    const unsafe = data.models.find((model) => SOURCES.has(model.type) && Math.abs(model.main.current) > 20 * (1 + EPSILON));
    const overdriven = data.models.find((model) => model.type === 'led'
      && model.main.current > (model.params.maxCurrent ?? 0.02) * (1 + EPSILON));
    result.fault = unsafe ? { code: 'shortCircuit', componentId: unsafe.id } : overload
      ?? (overdriven ? { code: 'ledOvercurrent', componentId: overdriven.id } : null);
    result.ok = result.fault === null;
  } catch (error) {
    if (!(error instanceof CircuitFault)) throw error;
    result.fault = error.fault;
  }
  return result;
}