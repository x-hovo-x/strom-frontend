import test from 'node:test';
import assert from 'node:assert/strict';
import {access} from 'node:fs/promises';
import {componentByType, COMPONENTS, createComponent} from '../src/game/catalog.js';
import campaignFixture from '../src/game/campaign.json' with {type: 'json'};
import {CHAPTERS, isUnlocked, levelById, LEVELS, scoreLevel, setCampaignContent, validateLevel} from '../src/game/campaign.js';
import {createRepairChallenge, validateActivitySet} from '../src/game/mission-activities.js';

assert.equal(setCampaignContent(campaignFixture), true);

const languages = ['de', 'en', 'ru'];
const localized = (value) => {
  assert.deepEqual(Object.keys(value).sort(), [...languages].sort());
  for (const language of languages) assert.ok(typeof value[language] === 'string' && value[language].trim());
};
const clone = (value) => structuredClone(value);
const wire = (from, to, id = `${from}-${to}`) => ({id, from, to});

test('catalog contains every supported type with SI defaults and isolated instances', () => {
  const types = 'battery bulb switch resistor ammeter voltmeter fuse breaker multimeter potentiometer capacitor diode led ldr ntc transistor relay motor generator solar storage motion temperature door controller coil transformer heater alarm blinds'.split(' ');
  assert.deepEqual(COMPONENTS.map(({type}) => type).sort(), types.sort());
  for (const item of COMPONENTS) {
    localized(item.name);
    localized(item.description);
    assert.ok(item.symbol && item.unlockLevel >= 1 && item.unlockLevel <= 100);
    assert.ok(item.terminals.length >= 2);
    const first = createComponent(item.type, 'first');
    const second = createComponent(item.type, 'second', 11, 22);
    assert.deepEqual(first.params, item.params);
    assert.equal(first.rotation, 0);
    assert.equal(second.x, 11);
    assert.equal(second.y, 22);
    first.params.test = true;
    assert.equal(second.params.test, undefined);
    assert.equal(item.params.test, undefined);
  }
  assert.equal(componentByType('battery').params.voltage, 9);
  assert.equal(componentByType('resistor').params.resistance, 100);
  assert.equal(componentByType('switch').params.closed, true);
  assert.equal(componentByType('led').params.maxCurrent, 0.02);
  assert.equal(componentByType('transistor').params.thresholdVoltage, 0.7);
  assert.equal(componentByType('relay').params.pickupVoltage, 3);
  assert.deepEqual(componentByType('transformer').terminals, ['p', 'n', 's1', 's2']);
  assert.equal(componentByType('missing'), undefined);
  assert.throws(() => createComponent('missing', 'x'), RangeError);
});

test('100 authored levels, ten chapters, complete translations and valid prerequisite DAG', () => {
  assert.equal(LEVELS.length, 100);
  assert.equal(CHAPTERS.length, 10);
  const titles = new Set();
  for (const chapter of CHAPTERS) {
    localized(chapter.title);
    localized(chapter.description);
    assert.equal(LEVELS.filter((level) => level.chapterId === chapter.id).length, 10);
  }
  for (const [index, level] of LEVELS.entries()) {
    assert.equal(level.id, index + 1);
    assert.equal(levelById(level.id), level);
    assert.equal(level.chapterId, Math.ceil(level.id / 10));
    for (const key of ['title', 'description', 'instructions', 'objectives']) localized(level[key]);
    assert.ok(level.hints.length >= 1);
    level.hints.forEach(localized);
    assert.ok(!titles.has(level.title.de));
    titles.add(level.title.de);
    assert.ok(level.xpReward > 0);
    assert.ok(level.difficulty >= 1 && level.difficulty <= 5);
    assert.ok(level.validationRules.length);
    assert.ok(level.prerequisites.every((id) => Number.isInteger(id) && id > 0 && id < level.id));
    assert.equal(isUnlocked(level, {}), level.prerequisites.length === 0);
    assert.equal(isUnlocked(level, Object.fromEntries(level.prerequisites.map((id) => [id, {completed: true}]))), true);
    assert.deepEqual(Object.keys(level.activities || {}).sort(), ['calculate', 'connect', 'repair']);
    for (const activity of Object.values(level.activities)) {
      localized(activity.title);
      activity.hints.forEach(localized);
      assert.equal(activity.hints.length, 3);
    }
    localized(level.activities.connect.instructions);
    localized(level.activities.repair.instructions);
    localized(level.activities.calculate.prompt);
    assert.ok(Number.isFinite(level.activities.calculate.answer));
    assert.ok(Number.isFinite(level.activities.calculate.tolerance) && level.activities.calculate.tolerance >= 0);
    for (const type of level.availableComponents) assert.ok(componentByType(type));
    for (const [type, count] of Object.entries(level.requiredComponents)) {
      assert.ok(level.availableComponents.includes(type));
      assert.ok(Number.isInteger(count) && count > 0);
      assert.ok(level.starter.components.filter((component) => component.type === type).length >= count);
    }
    const ids = new Set();
    for (const component of level.starter.components) {
      assert.ok(!ids.has(component.id));
      ids.add(component.id);
      assert.ok(componentByType(component.type));
      assert.ok(Number.isFinite(component.x) && Number.isFinite(component.y));
    }
    for (const connection of level.starter.wires) {
      for (const terminal of [connection.from, connection.to]) {
        const [id, pin] = terminal.split(':');
        const component = level.starter.components.find((entry) => entry.id === id);
        assert.ok(component && componentByType(component.type).terminals.includes(pin));
      }
    }
    if (level.id <= 90) {
      assert.equal(level.kind, 'circuit');
      const supportedRules = new Set(['powered', 'componentCount', 'sourceCurrent', 'equivalentResistance', 'branchCurrent', 'voltage',
        'series', 'parallel', 'parameter', 'power', 'meterPlacement', 'meterInRange', 'protectionTrip', 'protectionState',
        'warningPresent', 'terminalConnection', 'switchControl']);
      assert.ok(level.validationRules.every((rule) => supportedRules.has(rule.kind)), `level ${level.id} has unsupported rule`);
      assert.equal(validateLevel(level, level.starter, {ok: true, components: {}, sourceCurrent: 0}).complete, false);
    } else {
      assert.equal(level.kind, 'home');
      assert.deepEqual(level.validationRules, [{kind: 'homeMission', mission: level.id - 90}]);
    }
    if (level.calculation) {
      assert.ok(Number.isFinite(level.calculation.answer));
      assert.ok(level.calculation.tolerance >= 0);
      assert.ok(level.calculation.quantity && level.calculation.unit);
    }
  }
  assert.equal(levelById(101), undefined);
  assert.equal(levelById('23').id, 23);
});

test('progress never unlocks on a failed or empty result', () => {
  const level = LEVELS[1];
  for (const progress of [{1: {}}, {1: false}, {1: {completed: false}}, {1: {stars: 0}}, null]) {
    assert.equal(isUnlocked(level, progress), false);
  }
  assert.equal(isUnlocked(level, {1: {stars: 1}}), true);
  assert.equal(isUnlocked(level, [1]), true);
  assert.equal(isUnlocked(level, new Set([1])), true);
});

test('validation accepts equivalent wiring, checks topology and fails closed on bad results', () => {
  const circuit = {components: [createComponent('battery', 's'), createComponent('resistor', 'a'), createComponent('resistor', 'b')], wires: [wire('s:p', 'a:p'), wire('a:n', 'b:p'), wire('b:n', 's:n')]};
  const result = {ok: true, components: {a: {current: 0.045, voltage: 4.5, power: 0.2025}, b: {current: -0.045, voltage: -4.5, power: 0.2025}}, sourceCurrent: 0.045, equivalentResistance: 200};
  const level = {kind: 'circuit', validationRules: [{kind: 'series', componentIds: ['a', 'b']}, {kind: 'powered', type: 'resistor', count: 2}, {kind: 'componentCount', type: 'resistor', count: 2}, {kind: 'sourceCurrent', value: 0.045, tolerance: 0.0001}, {kind: 'equivalentResistance', value: 200, tolerance: 0.1}, {kind: 'branchCurrent', componentId: 'b', value: 0.045, tolerance: 0.0001}, {kind: 'voltage', componentId: 'b', value: 4.5, tolerance: 0.01}]};
  assert.equal(validateLevel(level, circuit, result).complete, true);
  assert.equal(validateLevel(level, circuit, {...result, fault: 'shortCircuit'}).complete, false);
  assert.equal(validateLevel(level, circuit, {...result, ok: false}).complete, false);
  assert.equal(validateLevel(level, circuit, null).complete, false);
  assert.equal(validateLevel({...level, validationRules: [{kind: 'unknown'}]}, circuit, result).complete, false);
  assert.equal(validateLevel({...level, validationRules: []}, circuit, result).complete, false);
  const bypass = clone(circuit);
  bypass.wires.push(wire('a:p', 'a:n'));
  assert.equal(validateLevel(level, bypass, result).complete, false);
  const parallel = {...circuit, wires: [wire('s:p', 'a:p'), wire('a:p', 'b:n'), wire('s:n', 'a:n'), wire('a:n', 'b:p')]};
  const parallelLevel = {...level, validationRules: [{kind: 'parallel', componentIds: ['a', 'b']}]};
  assert.equal(validateLevel(parallelLevel, parallel, result).complete, true);
  assert.equal(validateLevel(parallelLevel, circuit, result).complete, false);
  assert.equal(validateLevel(level, circuit, {...result, sourceCurrent: NaN}).complete, false);
});

test('scoring is deterministic and bounded; hints and calculation affect stars', () => {
  const level = LEVELS[22];
  const before = clone(level.starter);
  const score = scoreLevel(level, before);
  assert.equal(score.stars, 3);
  assert.equal(score.xp, level.xpReward);
  assert.equal(score.efficient, true);
  assert.equal(score.efficiency.efficient, true);
  assert.equal(score.efficiency.extraComponents, 0);
  assert.equal(scoreLevel(level, before, {hintsUsed: 1}).stars, 2);
  assert.equal(scoreLevel(level, before, {hintsUsed: 20, calculationCorrect: false}).stars, 2);
  assert.equal(scoreLevel(level, before, {calculationCorrect: false}).stars, 2);
  assert.deepEqual(before, level.starter);
});

test('home missions are declarative and require the parent home validator', () => {
  for (const level of LEVELS.filter(({kind}) => kind === 'home')) {
    assert.deepEqual(level.validationRules, [{kind: 'homeMission', mission: level.id - 90}]);
    assert.deepEqual(validateLevel(level), {complete: false, failures: [{code: 'homeValidationRequired'}]});
  }
});

// The solver is owned by a separate module; campaign validation uses its actual result contract.
let solveCircuit;
try {
  await access(new URL('../src/physics/solver.js', import.meta.url));
  ({solveCircuit} = await import('../src/physics/solver.js'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

test('real solver fixtures meet current, series, parallel and combined campaign targets', {skip: !solveCircuit && 'solver.js not yet supplied by the solver agent'}, () => {
  for (const id of [1, 23, 34, 44, 51]) {
    const level = levelById(id);
    const circuit = clone(level.starter);
    const source = circuit.components.find((component) => component.type === 'battery');
    const loads = circuit.components.filter((component) => component.id !== source.id);
    circuit.wires = [];
    const connect = (a, b) => circuit.wires.push(wire(a, b));
    if (id === 44) {
      for (const load of loads) {
        connect(`${source.id}:p`, `${load.id}:p`);
        connect(`${load.id}:n`, `${source.id}:n`);
      }
    } else if (id === 51) {
      connect(`${source.id}:p`, `${loads[0].id}:p`);
      for (const load of loads.slice(1)) {
        connect(`${loads[0].id}:n`, `${load.id}:p`);
        connect(`${load.id}:n`, `${source.id}:n`);
      }
    } else {
      connect(`${source.id}:p`, `${loads[0].id}:p`);
      for (let index = 1; index < loads.length; index++) connect(`${loads[index - 1].id}:n`, `${loads[index].id}:p`);
      connect(`${loads.at(-1).id}:n`, `${source.id}:n`);
    }
    const result = solveCircuit(circuit);
    const validation = validateLevel(level, circuit, result, level.calculation?.answer ?? null);
    assert.equal(validation.complete, true, `level ${id}: ${JSON.stringify(validation.failures)}`);
    assert.equal(validateLevel(level, level.starter, solveCircuit(level.starter)).complete, false, `starter ${id} is not solved`);
  }
});

test('all 90 authored circuit starters run through the real solver and remain incomplete', {skip: !solveCircuit && 'solver not supplied'}, () => {
  for (const level of LEVELS.filter(({kind}) => kind === 'circuit')) {
    const result = solveCircuit(level.starter);
    const validation = validateLevel(level, level.starter, result);
    assert.equal(validation.complete, false, `starter ${level.id} unexpectedly completes: ${JSON.stringify(result)}`);
  }
});

test('opening missions progress from repair and switching to prediction, measurement and design', () => {
  assert.deepEqual(LEVELS.slice(0, 6).map(level => level.title.en), [
    'First light', 'Repair the circuit', 'Switch the light on and off', 'Predict first: current', 'Measure the current', 'Design for a target current',
  ]);
  assert.equal(LEVELS[1].starter.wires.length, 1);
  assert.equal(LEVELS[2].validationRules.some(rule => rule.kind === 'switchControl'), true);
  assert.equal(LEVELS[3].activities.calculate.answer, 0.06);
  assert.equal(LEVELS[4].requiredComponents.ammeter, 1);
  assert.equal(LEVELS[5].activities.calculate.answer, 325);
  assert.ok(LEVELS.slice(6, 10).every(level => level.optionalPractice === true && level.prerequisites.includes(6)));
  assert.ok(LEVELS[10].prerequisites.includes(6));
});

test('server campaign evaluator requires a correct prediction and verifies switch control', {skip: !solveCircuit && 'solver not supplied'}, () => {
  const switchLevel = levelById(3);
  const switched = clone(switchLevel.starter);
  switched.components.find(component => component.id === 'control').params.closed = true;
  switched.wires = [wire('source:p', 'control:p'), wire('control:n', 'load:p'), wire('load:n', 'source:n')];
  const switchedResult = solveCircuit(switched);
  assert.equal(validateLevel(switchLevel, switched, switchedResult).complete, true);
  const bypass = clone(switched);
  bypass.wires.push(wire('source:p', 'load:p', 'bypass'));
  assert.equal(validateLevel(switchLevel, bypass, solveCircuit(bypass)).complete, false);

  const calculationLevel = levelById(4);
  const calculationCircuit = clone(calculationLevel.starter);
  calculationCircuit.components.find(component => component.id === 'control').params.closed = true;
  calculationCircuit.wires = [wire('source:p', 'control:p'), wire('control:n', 'load:p'), wire('load:n', 'source:n')];
  const calculationResult = solveCircuit(calculationCircuit);
  const calculationChallenge = createRepairChallenge(calculationLevel, calculationCircuit);
  const activityEvidence = answer => [
    {type: 'connect', solution: calculationCircuit},
    {type: 'repair', challenge: calculationChallenge.circuit, solution: calculationCircuit},
    {type: 'calculate', answer},
  ];
  assert.equal(validateActivitySet(calculationLevel, activityEvidence(calculationLevel.activities.calculate.answer)).complete, true);
  assert.equal(validateActivitySet(calculationLevel, activityEvidence(calculationLevel.activities.calculate.answer + 1)).complete, false);

  const targetLevel = levelById(6);
  const targetCircuit = clone(targetLevel.starter);
  targetCircuit.components.find(component => component.id === 'load').params.resistance = 300;
  targetCircuit.wires = [wire('source:p', 'load:p'), wire('load:n', 'source:n')];
  const targetResult = solveCircuit(targetCircuit);
  assert.equal(validateLevel(targetLevel, targetCircuit, targetResult).complete, true);
  const targetChallenge = createRepairChallenge(targetLevel, targetCircuit);
  const targetEvidence = answer => [
    {type: 'connect', solution: targetCircuit},
    {type: 'repair', challenge: targetChallenge.circuit, solution: targetCircuit},
    {type: 'calculate', answer},
  ];
  assert.equal(validateActivitySet(targetLevel, targetEvidence(targetLevel.activities.calculate.answer)).complete, true);
  assert.equal(validateActivitySet(targetLevel, targetEvidence(200)).complete, false);
});