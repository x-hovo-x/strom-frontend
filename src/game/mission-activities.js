import {clone} from './state.js';
import {solveCircuit} from '../physics/solver.js';
import {validateHomeMission} from './home-model.js';
import {validateLevel} from './campaign.js';

export const MISSION_ACTIVITY_TYPES = Object.freeze(['connect', 'repair', 'calculate']);

export function activityFor(level, type) {
  return MISSION_ACTIVITY_TYPES.includes(type) ? level?.activities?.[type] || null : null;
}

function circuitPasses(level, circuit) {
  const result = solveCircuit(circuit);
  return result.ok && validateLevel(level, circuit, result).complete;
}

function homePasses(level, home) {
  return validateHomeMission(level, home).complete;
}

export function createRepairChallenge(level, solutionInput) {
  const solution = clone(solutionInput);
  if (level.kind === 'home') {
    const home = clone(solution.home || solution);
    for (const connection of home.connections || []) {
      const challenge = clone(home);
      challenge.connections = challenge.connections.filter(item => item.id !== connection.id);
      if (!homePasses(level, challenge)) return {circuit: {...solution, home: challenge}, key: 'activityFault_signal'};
    }
    for (const rule of home.rules || []) {
      const challenge = clone(home);
      challenge.rules = challenge.rules.filter(item => item.id !== rule.id);
      challenge.connections = challenge.connections.filter(link => ![rule.sensorId, rule.darkSensorId, rule.controllerId, rule.actuatorId].includes(link.from)
        || ![rule.sensorId, rule.darkSensorId, rule.controllerId, rule.actuatorId].includes(link.to));
      if (!homePasses(level, challenge)) return {circuit: {...solution, home: challenge}, key: 'activityFault_rule'};
    }
    for (const device of home.devices || []) {
      const challenge = clone(home);
      challenge.devices = challenge.devices.filter(item => item.id !== device.id);
      challenge.connections = challenge.connections.filter(link => link.from !== device.id && link.to !== device.id);
      challenge.rules = challenge.rules.filter(rule => ![rule.sensorId, rule.darkSensorId, rule.controllerId, rule.actuatorId].includes(device.id));
      if (!homePasses(level, challenge)) return {circuit: {...solution, home: challenge}, key: 'activityFault_device'};
    }
    for (const device of home.devices || []) {
      if (device.enabled === false || !['light', 'heater', 'alarm', 'blinds'].includes(device.type)) continue;
      const challenge = clone(home);
      challenge.devices.find(item => item.id === device.id).enabled = false;
      if (!homePasses(level, challenge)) return {circuit: {...solution, home: challenge}, key: 'activityFault_device'};
    }
    throw new Error(`Could not create a mission-breaking repair challenge for level ${level.id}`);
  }

  for (const wire of solution.wires || []) {
    const challenge = clone(solution);
    challenge.wires = challenge.wires.filter(item => item.id !== wire.id);
    if (!circuitPasses(level, challenge)) return {circuit: challenge, key: 'activityFault_wire'};
  }
  for (const component of solution.components || []) {
    if (component.type !== 'switch') continue;
    const challenge = clone(solution);
    const candidate = challenge.components.find(item => item.id === component.id);
    candidate.params = {...candidate.params, closed: !candidate.params?.closed};
    if (!circuitPasses(level, challenge)) return {circuit: challenge, key: 'activityFault_switch'};
  }
  for (const component of solution.components || []) {
    const challenge = clone(solution);
    challenge.components = challenge.components.filter(item => item.id !== component.id);
    challenge.wires = challenge.wires.filter(wire => ![wire.from, wire.to].some(endpoint => endpoint.startsWith(`${component.id}:`)));
    if (!circuitPasses(level, challenge)) return {circuit: challenge, key: 'activityFault_component'};
  }
  for (const component of solution.components || []) {
    if (!component.params) continue;
    for (const [key, value] of Object.entries(component.params || {})) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      for (const replacement of [value > 0 ? value / 10 : 0.1, value * 10, 0.1]) {
        if (replacement === value) continue;
        const challenge = clone(solution);
        challenge.components.find(item => item.id === component.id).params[key] = replacement;
        if (!circuitPasses(level, challenge)) return {circuit: challenge, key: 'activityFault_parameter'};
      }
    }
  }
  throw new Error(`Could not create a mission-breaking repair challenge for level ${level.id}`);
}

export function validateActivitySet(level, evidence) {
  if (!level?.activities || !Array.isArray(evidence) || evidence.length !== 3) return {complete: false, code: 'activitiesRequired'};
  const byType = new Map(evidence.map(item => [item?.type, item]));
  if (byType.size !== 3 || MISSION_ACTIVITY_TYPES.some(type => !byType.has(type))) return {complete: false, code: 'activitiesRequired'};
  const connect = byType.get('connect');
  const repair = byType.get('repair');
  const calculate = byType.get('calculate');
  if (!connect.solution || !repair.challenge || !repair.solution || !Number.isFinite(calculate.answer)) return {complete: false, code: 'activitiesInvalid'};
  const expectedChallenge = createRepairChallenge(level, connect.solution);
  if (JSON.stringify(expectedChallenge.circuit) !== JSON.stringify(repair.challenge)) return {complete: false, code: 'repairChallengeChanged'};
  if (level.kind !== 'home' && (!circuitPasses(level, connect.solution) || !circuitPasses(level, repair.solution))) return {complete: false, code: 'circuitActivityIncomplete'};
  if (level.kind === 'home' && (!homePasses(level, connect.solution.home) || !homePasses(level, repair.solution.home))) return {complete: false, code: 'homeActivityIncomplete'};
  const calculation = level.activities.calculate;
  if (!Number.isFinite(calculation.answer) || Math.abs(calculate.answer - calculation.answer) > calculation.tolerance) return {complete: false, code: 'calculationAnswer'};
  return {complete: true, code: null};
}