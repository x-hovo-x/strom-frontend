import {componentByType} from './catalog.js';
import {assessHomeEfficiency} from './home-model.js';
import {solveCircuit} from '../physics/solver.js';

export let CHAPTERS = [];
export let LEVELS = [];
export let CURRICULUM_REFERENCES = [];

export function setCampaignContent(content) {
  if (!content || !Array.isArray(content.chapters) || !Array.isArray(content.levels)
    || !Array.isArray(content.curriculumReferences)) return false;
  CHAPTERS = content.chapters;
  LEVELS = content.levels;
  CURRICULUM_REFERENCES = content.curriculumReferences;
  return true;
}

export function levelById(id) {
  return LEVELS.find((level) => level.id === Number(id));
}

// progress: IDs in an Array/Set, or an ID-keyed object/Map of true,
// {completed: true}, or {stars: 1..3}. Merely having a saved attempt is not enough.
export function isUnlocked(level, progress = {}) {
  return Boolean(level) && level.prerequisites.every((id) => {
    if (progress instanceof Set || Array.isArray(progress)) return [...progress].some((entry) => {
      if (entry && typeof entry === 'object') return Number(entry.levelId ?? entry.id) === id
        && (entry.completed === true || (entry.completed !== false && Number(entry.stars) > 0));
      return Number(entry) === id;
    });
    const entry = progress instanceof Map ? progress.get(id) ?? progress.get(String(id)) : progress?.[id];
    return entry === true || entry?.completed === true || (entry?.completed !== false && Number(entry?.stars) > 0);
  });
}

/* Validation contract v1 (JSON only; all rules ANDed):
 * powered {type?, componentId?, count=1, minCurrent=1e-6, maxCurrent?}
 *   At least count matching components carry |I| > minCurrent (A).
 * componentCount {type, count}: at least count components, not a wiring check.
 * sourceCurrent/equivalentResistance {value, tolerance}: |I| (A)/R (Ω).
 * branchCurrent/voltage {componentId, value, tolerance}: |I| (A)/|U| (V).
 * series/parallel {componentIds}: unordered two-terminal topology; wires are
 *   ideal nodes, orientation/coordinates/wire IDs do not matter. Parallel means
 *   the same two distinct nodes. Series permits intervening two-terminal parts
 *   but no intermediate branching, shorts or bypasses; voltmeters are ignored.
 * parameter {componentId, param, value, tolerance=0}: a numeric/boolean/string setting.
 * power {componentId?, value, tolerance}: a part or whole-circuit power in W.
 * meterPlacement {componentId, targetComponentId, mode}: an ammeter or current-mode
 *   multimeter is in series; a voltmeter or voltage-mode multimeter bridges the
 *   same two nodes. meterInRange rejects range warnings for configurable meters.
 * protectionTrip {componentId}: accepts only that device's expected overload trip.
 * protectionState {componentId, tripped}: verifies a fuse/breaker state.
 * warningPresent {code, componentId?}: requires a solver warning.
 * terminalConnection {from, to}: two named component terminals share a wire net.
 * homeMission {mission: 1..10}: parent routes to its home validator, not DC.
 * Numeric tolerance is absolute, inclusive, in the same SI unit as value.
 * Failures: {code: rule.kind, params: {...rule without kind}}, or codes
 * invalidLevel/invalidCircuit/solverFault/solverUnavailable/unknownRule/homeValidationRequired.
 * switchControl {componentId, targetComponentId}: re-solves with that switch
 * forced open and closed; only a target load controlled by the switch passes.
 * Calculation answers are required for completion when a level declares one.
 * Alternative valid circuits are welcome.
 */

function close(actual, expected, tolerance = 0) {
  return Number.isFinite(actual) && Number.isFinite(expected) && Number.isFinite(tolerance)
      && tolerance >= 0 && Math.abs(actual - expected) <= tolerance + Number.EPSILON * Math.max(1, Math.abs(expected));
}

function topology(circuit) {
  const parents = new Map();
  const find = (terminal) => {
    if (!parents.has(terminal)) parents.set(terminal, terminal);
    if (parents.get(terminal) !== terminal) parents.set(terminal, find(parents.get(terminal)));
    return parents.get(terminal);
  };
  for (const component of circuit.components) {
    for (const pin of componentByType(component.type)?.terminals ?? []) find(`${component.id}:${pin}`);
  }
  for (const wire of circuit.wires) {
    if (!parents.has(wire.from) || !parents.has(wire.to)) return null;
    parents.set(find(wire.from), find(wire.to));
  }
  const edges = new Map();
  const adjacent = new Map();
  for (const component of circuit.components) {
    const pins = componentByType(component.type)?.terminals;
    if (pins?.length !== 2 || component.type === 'voltmeter' || component.type === 'capacitor'
      || (component.type === 'multimeter' && component.params?.mode !== 'current')) continue;
    const nodes = pins.map((pin) => find(`${component.id}:${pin}`));
    edges.set(component.id, nodes);
    for (const node of nodes) {
      if (!adjacent.has(node)) adjacent.set(node, []);
      adjacent.get(node).push(component.id);
    }
  }
  return {edges, adjacent, nodeFor: find};
}

function connectedInSeries(graph, ids) {
  if (!graph || !Array.isArray(ids) || ids.length < 2 || new Set(ids).size !== ids.length) return false;
  const {edges, adjacent} = graph;
  if (ids.some((id) => !edges.has(id) || edges.get(id)[0] === edges.get(id)[1])) return false;
  const reached = new Set([ids[0]]);
  for (const start of edges.get(ids[0])) {
    let node = start;
    let previous = ids[0];
    const visited = new Set([previous]);
    while (adjacent.get(node)?.length === 2) {
      const next = adjacent.get(node).find((id) => id !== previous);
      if (!next || visited.has(next)) break;
      visited.add(next);
      reached.add(next);
      const pair = edges.get(next);
      node = pair[0] === node ? pair[1] : pair[0];
      previous = next;
    }
  }
  return ids.every((id) => reached.has(id));
}

function connectedInParallel(graph, ids) {
  if (!graph || !Array.isArray(ids) || ids.length < 2 || new Set(ids).size !== ids.length) return false;
  const pair = graph.edges.get(ids[0]);
  if (!pair || pair[0] === pair[1]) return false;
  return ids.every((id) => {
    const other = graph.edges.get(id);
    return other && ((pair[0] === other[0] && pair[1] === other[1]) || (pair[0] === other[1] && pair[1] === other[0]));
  });
}

export function validateLevel(level, circuit, result, calculationAnswer = null) {
  const failures = [];
  const fail = (code, params) => failures.push(params ? {code, params} : {code});
  if (!level || !Array.isArray(level.validationRules) || !level.validationRules.length) {
    return {complete: false, failures: [{code: 'invalidLevel'}]};
  }
  if (level.kind === 'home') return {complete: false, failures: [{code: 'homeValidationRequired'}]};
  if (!circuit || !Array.isArray(circuit.components) || !Array.isArray(circuit.wires)
      || circuit.components.some((component) => !component || typeof component.id !== 'string' || !component.id || !componentByType(component.type))
      || circuit.wires.some((wire) => !wire || typeof wire.from !== 'string' || typeof wire.to !== 'string')
      || new Set(circuit.components.map(({id}) => id)).size !== circuit.components.length
      || new Set(circuit.wires.map(({id}) => id)).size !== circuit.wires.length) {
    return {complete: false, failures: [{code: 'invalidCircuit'}]};
  }
  const protectionRule = level.validationRules.find(rule => rule?.kind === 'protectionTrip');
  const expectedProtectionTrip = result?.ok !== true && result?.fault?.code === 'overloaded'
    && result.fault.componentId === protectionRule?.componentId
    && result.components?.[protectionRule?.componentId]?.tripped === true
    && circuit.components.some(component => component.id === protectionRule?.componentId
      && (component.type === 'breaker' || component.type === 'fuse'));
  if (!result || (result.ok !== true && !expectedProtectionTrip) || (result.fault && !expectedProtectionTrip)) {
    return {complete: false, failures: [{code: result?.fault ? 'solverFault' : 'solverUnavailable'}]};
  }
  if (Array.isArray(level.availableComponents) && circuit.components.some(({type}) => !level.availableComponents.includes(type))) {
    fail('componentUnavailable');
  }
  if (level.calculation && !close(calculationAnswer, level.calculation.answer, level.calculation.tolerance)) {
    fail('calculationAnswer', {quantity: level.calculation.quantity, unit: level.calculation.unit});
  }
  for (const [type, count] of Object.entries(level.requiredComponents || {})) {
    if (circuit.components.filter((component) => component.type === type).length < count) fail('componentCount', {type, count});
  }
  const graph = topology(circuit);
  if (!graph) return {complete: false, failures: [{code: 'invalidCircuit'}]};
  for (const rule of level.validationRules) {
    if (!rule || typeof rule.kind !== 'string') {
      fail('unknownRule');
      continue;
    }
    const {kind, ...params} = rule;
    let passed = false;
    const reading = circuit.components.some(({id}) => id === rule.componentId) ? result.components?.[rule.componentId] : undefined;
    switch (kind) {
      case 'powered': {
        const matching = circuit.components.filter((component) => (!rule.type || component.type === rule.type)
            && (!rule.componentId || component.id === rule.componentId));
        passed = matching.filter(({id}) => {
          const current = Math.abs(result.components?.[id]?.current);
          return Number.isFinite(current) && current > (rule.minCurrent ?? 0.000001)
              && (rule.maxCurrent === undefined || current <= rule.maxCurrent);
        }).length >= (rule.count ?? 1);
        break;
      }
      case 'componentCount':
        passed = circuit.components.filter(({type}) => type === rule.type).length >= rule.count;
        break;
      case 'sourceCurrent':
        passed = close(Math.abs(result.sourceCurrent), rule.value, rule.tolerance);
        break;
      case 'equivalentResistance':
        passed = close(result.equivalentResistance, rule.value, rule.tolerance);
        break;
      case 'branchCurrent':
        passed = close(Math.abs(reading?.current), rule.value, rule.tolerance);
        break;
      case 'voltage':
        passed = close(Math.abs(reading?.voltage), rule.value, rule.tolerance);
        break;
      case 'series':
        passed = connectedInSeries(graph, rule.componentIds);
        break;
      case 'parallel':
        passed = connectedInParallel(graph, rule.componentIds);
        break;
      case 'parameter': {
        const actual = circuit.components.find(({id}) => id === rule.componentId)?.params?.[rule.param];
        passed = typeof rule.value === 'number' ? close(actual, rule.value, rule.tolerance) : actual === rule.value;
        break;
      }
      case 'power': {
        const actual = rule.componentId ? reading?.power : result.totalPower;
        passed = close(actual, rule.value, rule.tolerance);
        break;
      }
      case 'meterPlacement': {
        const meter = circuit.components.find(component => component.id === rule.componentId);
        const target = circuit.components.find(component => component.id === rule.targetComponentId);
        const pinsFor = component => componentByType(component?.type)?.terminals;
        const meterPins = pinsFor(meter);
        const targetPins = pinsFor(target);
        const meterMode = meter?.type === 'ammeter' ? 'current'
          : meter?.type === 'voltmeter' ? 'voltage'
            : meter?.type === 'multimeter' ? meter.params?.mode : null;
        if (meterMode !== rule.mode || meterPins?.length !== 2 || targetPins?.length !== 2) break;
        if (rule.mode === 'current') passed = connectedInSeries(graph, [meter.id, target.id]);
        else if (rule.mode === 'voltage') {
          const [a, b] = meterPins.map(pin => graph.nodeFor(`${meter.id}:${pin}`));
          const [c, d] = targetPins.map(pin => graph.nodeFor(`${target.id}:${pin}`));
          passed = a !== b && ((a === c && b === d) || (a === d && b === c));
        }
        break;
      }
      case 'meterInRange':
        passed = circuit.components.some(component => component.id === rule.componentId && component.type === 'multimeter')
          && result.components?.[rule.componentId]?.overrange === false;
        break;
      case 'protectionTrip':
        passed = expectedProtectionTrip && result.fault.componentId === rule.componentId;
        break;
      case 'protectionState':
        passed = circuit.components.some(component => component.id === rule.componentId
            && (component.type === 'breaker' || component.type === 'fuse'))
          && result.components?.[rule.componentId]?.tripped === rule.tripped;
        break;
      case 'warningPresent':
        passed = Array.isArray(result.warnings) && result.warnings.some(warning => warning.code === rule.code
          && (rule.componentId === undefined || warning.componentId === rule.componentId));
        break;
      case 'terminalConnection':
        passed = graph.nodeFor(rule.from) === graph.nodeFor(rule.to);
        break;
      case 'switchControl': {
        const control = circuit.components.find(component => component.id === rule.componentId && component.type === 'switch');
        const target = circuit.components.find(component => component.id === rule.targetComponentId);
        if (!control || !target || control.id === target.id) break;
        const currentForSwitchState = closed => {
          const variant = {
            ...circuit,
            components: circuit.components.map(component => component.id === control.id
              ? {...component, params: {...component.params, closed}}
              : component),
          };
          const solved = solveCircuit(variant);
          return solved.ok ? Math.abs(solved.components?.[target.id]?.current ?? 0) : null;
        };
        const closedCurrent = currentForSwitchState(true);
        const openCurrent = currentForSwitchState(false);
        passed = closedCurrent !== null && openCurrent !== null && closedCurrent > 1e-6 && openCurrent <= 1e-6;
        break;
      }
      default:
        fail('unknownRule', {kind});
        continue;
    }
    if (!passed) fail(kind, params);
  }
  return {complete: failures.length === 0, failures};
}

export function scoreLevel(level, circuit, {hintsUsed = 0, calculationCorrect = true, home = circuit.home} = {}) {
  const expected = Object.values(level.requiredComponents || {}).reduce((sum, count) => sum + count, 0);
  const efficiency = level.kind === 'home'
    ? assessHomeEfficiency(level, home)
    : {efficient: circuit.components.length <= Math.max(expected, level.starter?.components?.length || 0),
      extraComponents: Math.max(0, circuit.components.length - Math.max(expected, level.starter?.components?.length || 0))};
  const efficient = efficiency.efficient;
  const independent = hintsUsed === 0 && (!(level.calculation || level.activities?.calculate) || calculationCorrect);
  const stars = 1 + Number(efficient) + Number(efficient && independent);
  return {stars, xp: Math.round(level.xpReward * stars / 3), efficient, efficiency};
}