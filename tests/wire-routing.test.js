import assert from 'node:assert/strict';
import test from 'node:test';
import {routeWire} from '../src/game/wire-routing.js';

const catalog = new Map([
  ['battery', ['p', 'n']],
  ['bulb', ['p', 'n']],
  ['resistor', ['p', 'n']],
  ['transistor', ['b', 'c', 'e']],
]);
const componentByType = type => ({terminals: catalog.get(type) || ['p', 'n']});

function terminalPosition(component, terminal) {
  const names = componentByType(component.type).terminals;
  const index = names.indexOf(terminal);
  let dx = index === 0 ? -70 : 70;
  let dy = 0;
  if (names.length === 3) {
    dx = index === 0 ? -70 : 70;
    dy = index === 0 ? 0 : (index === 1 ? -28 : 28);
  }
  const radians = (component.rotation || 0) * Math.PI / 180;
  return {x: component.x + dx * Math.cos(radians) - dy * Math.sin(radians), y: component.y + dx * Math.sin(radians) + dy * Math.cos(radians)};
}

function route(circuit, wire) {
  return routeWire(circuit, wire, terminalPosition, componentByType);
}

function segmentIntersectsRect(start, end, left, top, right, bottom) {
  let min = 0;
  let max = 1;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  for (const [p, q] of [[-dx, start.x - left], [dx, right - start.x], [-dy, start.y - top], [dy, bottom - start.y]]) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const ratio = q / p;
      if (p < 0) min = Math.max(min, ratio);
      else max = Math.min(max, ratio);
      if (min > max) return false;
    }
  }
  return true;
}

function crossesCard(points, component) {
  const radians = -(component.rotation || 0) * Math.PI / 180;
  const local = point => {
    const x = point.x - component.x;
    const y = point.y - component.y;
    return {x: x * Math.cos(radians) - y * Math.sin(radians), y: x * Math.sin(radians) + y * Math.cos(radians)};
  };
  for (let index = 1; index < points.length - 2; index++) {
    const start = local(points[index]);
    const end = local(points[index + 1]);
    if (segmentIntersectsRect(start, end, -74, -61, 74, 61)) return true;
  }
  return false;
}

test('routes a battery self-connection visibly around the card', () => {
  const battery = {id: 'battery', type: 'battery', x: 300, y: 240, rotation: 0};
  const circuit = {components: [battery], wires: []};
  const points = route(circuit, {from: 'battery:p', to: 'battery:n'});
  assert.deepEqual(points[0], terminalPosition(battery, 'p'));
  assert.deepEqual(points.at(-1), terminalPosition(battery, 'n'));
  assert.ok(points.length >= 5, 'self-connection needs an outward detour');
  assert.equal(crossesCard(points, battery), false);
});

test('reverse endpoint order produces the same visible route in reverse', () => {
  const battery = {id: 'battery', type: 'battery', x: 300, y: 240, rotation: 0};
  const forward = route({components: [battery], wires: []}, {from: 'battery:p', to: 'battery:n'});
  const reversed = route({components: [battery], wires: []}, {from: 'battery:n', to: 'battery:p'});
  assert.deepEqual(reversed, [...forward].reverse());
});

test('routes around an intervening rotated component without crossing its card', () => {
  const circuit = {components: [
    {id: 'source', type: 'battery', x: 100, y: 220, rotation: 0},
    {id: 'obstacle', type: 'resistor', x: 300, y: 220, rotation: 45},
    {id: 'load', type: 'bulb', x: 500, y: 220, rotation: 0},
  ], wires: []};
  const points = route(circuit, {from: 'source:p', to: 'load:n'});
  assert.equal(crossesCard(points, circuit.components[1]), false);
  assert.deepEqual(points[0], terminalPosition(circuit.components[0], 'p'));
  assert.deepEqual(points.at(-1), terminalPosition(circuit.components[2], 'n'));
});

test('rotated terminal directions and manual bend coordinates remain intact', () => {
  const battery = {id: 'battery', type: 'battery', x: 280, y: 180, rotation: 90};
  const circuit = {components: [battery], wires: []};
  const generated = route(circuit, {from: 'battery:p', to: 'battery:n'});
  assert.deepEqual(generated[0], terminalPosition(battery, 'p'));
  assert.deepEqual(generated.at(-1), terminalPosition(battery, 'n'));

  const manual = [{x: 340, y: 120}, {x: 370, y: 130}];
  const wire = {from: 'battery:p', to: 'battery:n', points: manual};
  const routedManual = route(circuit, wire);
  assert.deepEqual(routedManual, [terminalPosition(battery, 'p'), ...manual, terminalPosition(battery, 'n')]);
  assert.deepEqual(wire.points, manual);
});

test('returns no route for invalid or missing endpoints', () => {
  const circuit = {components: [{id: 'battery', type: 'battery', x: 0, y: 0, rotation: 0}], wires: []};
  assert.deepEqual(route(circuit, {from: 'missing:p', to: 'battery:n'}), []);
  assert.deepEqual(route(circuit, {from: 'battery:unknown', to: 'battery:n'}), []);
});