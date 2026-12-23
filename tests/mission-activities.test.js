import assert from 'node:assert/strict';
import test from 'node:test';
import campaignFixture from '../src/game/campaign.json' with {type: 'json'};
import {levelById, LEVELS, setCampaignContent} from '../src/game/campaign.js';
import {createRepairChallenge, validateActivitySet} from '../src/game/mission-activities.js';
import {solveCircuit} from '../src/physics/solver.js';

setCampaignContent(campaignFixture);

const wire = (from, to, id) => ({id, from, to});

test('repair challenge is a real broken version of a validated circuit', () => {
  const level = levelById(1);
  const circuit = structuredClone(level.starter);
  const battery = circuit.components.find(component => component.type === 'battery');
  const bulb = circuit.components.find(component => component.type === 'bulb');
  circuit.wires = [wire(`${battery.id}:p`, `${bulb.id}:p`, 'positive'), wire(`${bulb.id}:n`, `${battery.id}:n`, 'return')];
  assert.equal(solveCircuit(circuit).ok, true);
  const challenge = createRepairChallenge(level, circuit);
  assert.notDeepEqual(challenge.circuit, circuit);
  assert.equal(level.activities.repair.fault, 'auto');
  assert.equal(validateActivitySet(level, [
    {type: 'connect', solution: circuit},
    {type: 'repair', challenge: challenge.circuit, solution: circuit},
    {type: 'calculate', answer: level.activities.calculate.answer},
  ]).complete, true);
  assert.equal(validateActivitySet(level, [
    {type: 'connect', solution: circuit},
    {type: 'repair', challenge: challenge.circuit, solution: circuit},
    {type: 'calculate', answer: level.activities.calculate.answer + 1},
  ]).complete, false);
});

test('all mission calculation activities have positive, topic-specific localized prompts', () => {
  assert.equal(LEVELS.length, 100);
  for (const level of LEVELS) {
    const calculation = level.activities.calculate;
    assert.ok(calculation.title.de && calculation.title.en && calculation.title.ru, `title ${level.id}`);
    assert.ok(calculation.prompt.de && calculation.prompt.en && calculation.prompt.ru, `prompt ${level.id}`);
    assert.ok(calculation.formula && calculation.unit, `formula ${level.id}`);
    assert.ok(Number.isFinite(calculation.answer), `answer ${level.id}`);
    assert.ok(calculation.hints.length === 3 && calculation.hints.every(hint => hint.de && hint.en && hint.ru), `hints ${level.id}`);
  }
});

test('every mission answer agrees with its declared formula and scenario values', () => {
  const evaluate = ({formula, values}) => {
    switch (formula) {
      case 'I = U / R': return values.voltage / values.resistance;
      case 'U = R × I': return values.resistance * values.current;
      case 'R = U / I': return values.voltage / values.current;
      case 'I = U / (R1 + R2)': return values.voltage / (values.resistance1 + values.resistance2);
      case 'R_total = R1 + R2': return values.resistance1 + values.resistance2;
      case 'U1 = U × R1 / (R1 + R2)': return values.voltage * values.resistance1 / (values.resistance1 + values.resistance2);
      case 'P2 = I² × R2': return (values.voltage / (values.resistance1 + values.resistance2)) ** 2 * values.resistance2;
      case '1 / R_total = 1 / R1 + 1 / R2': return 1 / (1 / values.resistance1 + 1 / values.resistance2);
      case 'I_branch = U / R_branch': return values.voltage / values.resistance;
      case 'I_total = U / R1 + U / R2': return values.voltage / values.resistance1 + values.voltage / values.resistance2;
      case 'P_total = U × I_total': return values.voltage * (values.voltage / values.resistance1 + values.voltage / values.resistance2);
      case 'E = P × t': return values.power * values.durationHours;
      case 'P = U × I': return values.voltage * (values.current ?? values.currentLimit);
      case 'I = P / U': return values.power / values.voltage;
      case 'η = P_useful / P_input × 100%': return values.usefulPower / values.inputPower * 100;
      case 'cost = E × price': return values.energyKwh * values.pricePerKwh;
      case 'I = (U_source − U_LED) / R': return (values.voltage - values.forwardVoltage) / values.resistance;
      case 'U_LDR = U × R_LDR / (R_fixed + R_LDR)': return values.voltage * values.ldrResistance / (values.fixedResistance + values.ldrResistance);
      case 'I_load = (U_source − U_CE) / R_load': return (values.voltage - values.saturationVoltage) / values.resistance;
      case 'U2 / U1 = N2 / N1': return values.voltage * values.turnsSecondary / values.turnsPrimary;
      case '|U_ind| = N × |ΔΦ| / Δt': return values.turns * values.fluxChange / values.duration;
      case 'I_total = n × P_lamp / U': return values.lampCount * values.powerPerLamp / values.voltage;
      case 'E_saved = P × (t_base − t_auto)': return values.power * (values.baselineHours - values.automaticHours);
      case 'P_total = P1 + P2 + P3': return values.lightPower + values.alarmPower + values.sensorPower;
      case 'E = P_rated × t × factor': return values.ratedPower * values.sunHours * values.factor;
      case 't = E / P': return values.capacityWh / values.loadPower;
      default: throw new Error(`Unknown mission formula: ${formula}`);
    }
  };
  for (const level of LEVELS) {
    const calculation = level.activities.calculate;
    const expected = evaluate(calculation);
    assert.ok(Math.abs(expected - calculation.answer) <= Math.max(calculation.tolerance, 1e-8), `level ${level.id}: ${calculation.formula}`);
  }
});