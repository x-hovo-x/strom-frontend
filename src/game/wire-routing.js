const CARD_HALF_WIDTH = 62;
const CARD_HALF_HEIGHT = 49;
const CLEARANCE = 12;
const EXIT_LENGTH = 28;
const MAX_TRACKS = 16;

function finitePoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function componentForEndpoint(circuit, endpoint) {
  const [id, terminal] = String(endpoint || '').split(':');
  return {component: circuit.components.find(item => item.id === id), terminal};
}

function localTerminalOffset(component, terminal, componentByType) {
  const names = componentByType(component.type)?.terminals || ['p', 'n'];
  const index = names.indexOf(terminal);
  if (index < 0) return null;
  let dx = index === 0 ? -70 : 70;
  let dy = 0;
  if (names.length === 3) {
    dx = index === 0 ? -70 : 70;
    dy = index === 0 ? 0 : (index === 1 ? -28 : 28);
  }
  if (names.length === 4) {
    dx = index < 2 ? -70 : 70;
    dy = index % 2 ? 28 : -28;
  }
  return {x: dx, y: dy};
}

function unitDirection(component, terminal, componentByType) {
  const offset = localTerminalOffset(component, terminal, componentByType);
  if (!offset) return null;
  const length = Math.hypot(offset.x, offset.y) || 1;
  const radians = (component.rotation || 0) * Math.PI / 180;
  return {
    x: (offset.x * Math.cos(radians) - offset.y * Math.sin(radians)) / length,
    y: (offset.x * Math.sin(radians) + offset.y * Math.cos(radians)) / length,
  };
}

function componentBounds(component) {
  const radians = (component.rotation || 0) * Math.PI / 180;
  const width = Math.abs(Math.cos(radians)) * CARD_HALF_WIDTH + Math.abs(Math.sin(radians)) * CARD_HALF_HEIGHT;
  const height = Math.abs(Math.sin(radians)) * CARD_HALF_WIDTH + Math.abs(Math.cos(radians)) * CARD_HALF_HEIGHT;
  return {left: component.x - width, right: component.x + width, top: component.y - height, bottom: component.y + height};
}

function segmentIntersectsRectangle(start, end, left, top, right, bottom) {
  let lower = 0;
  let upper = 1;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  for (const [p, q] of [[-dx, start.x - left], [dx, right - start.x], [-dy, start.y - top], [dy, bottom - start.y]]) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
      continue;
    }
    const ratio = q / p;
    if (p < 0) lower = Math.max(lower, ratio);
    else upper = Math.min(upper, ratio);
    if (lower > upper) return false;
  }
  return true;
}

function segmentHitsComponent(start, end, component) {
  const radians = -(component.rotation || 0) * Math.PI / 180;
  const transform = point => {
    const x = point.x - component.x;
    const y = point.y - component.y;
    return {x: x * Math.cos(radians) - y * Math.sin(radians), y: x * Math.sin(radians) + y * Math.cos(radians)};
  };
  const localStart = transform(start);
  const localEnd = transform(end);
  return segmentIntersectsRectangle(localStart, localEnd,
    -CARD_HALF_WIDTH - CLEARANCE, -CARD_HALF_HEIGHT - CLEARANCE,
    CARD_HALF_WIDTH + CLEARANCE, CARD_HALF_HEIGHT + CLEARANCE);
}

function routeCollisions(vertices, components, fromId, toId) {
  let collisions = 0;
  for (let index = 0; index < vertices.length - 1; index++) {
    for (const component of components) {
      if ((index === 0 && component.id === fromId) || (index === vertices.length - 2 && component.id === toId)) continue;
      if (segmentHitsComponent(vertices[index], vertices[index + 1], component)) collisions++;
    }
  }
  return collisions;
}

function routeLength(vertices) {
  let length = 0;
  for (let index = 1; index < vertices.length; index++) {
    length += Math.hypot(vertices[index].x - vertices[index - 1].x, vertices[index].y - vertices[index - 1].y);
  }
  return length;
}

function simplify(points) {
  return points.filter((point, index) => index === 0 || Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 1e-6);
}

function candidateTracks(components, from, to) {
  const bounds = components.map(componentBounds);
  if (!bounds.length) return {x: [], y: []};
  const left = Math.min(...bounds.map(item => item.left)) - CLEARANCE * 2;
  const right = Math.max(...bounds.map(item => item.right)) + CLEARANCE * 2;
  const top = Math.min(...bounds.map(item => item.top)) - CLEARANCE * 2;
  const bottom = Math.max(...bounds.map(item => item.bottom)) + CLEARANCE * 2;
  const x = [left, right];
  const y = [top, bottom];
  for (const item of bounds) {
    x.push(item.left - CLEARANCE * 2, item.right + CLEARANCE * 2);
    y.push(item.top - CLEARANCE * 2, item.bottom + CLEARANCE * 2);
  }
  const select = (values, center) => {
    const sorted = [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b);
    const nearest = [...sorted].sort((a, b) => Math.abs(a - center) - Math.abs(b - center)).slice(0, MAX_TRACKS - 2);
    return [...new Set([sorted[0], sorted.at(-1), ...nearest])].sort((a, b) => a - b);
  };
  return {x: select(x, (from.x + to.x) / 2), y: select(y, (from.y + to.y) / 2)};
}

/**
 * Returns a visible polyline as endpoint-inclusive points. Stored bend points
 * are returned verbatim; automatic detours are generated only for rendering.
 */
export function routeWire(circuit, wire, terminalPosition, componentByType) {
  if (!circuit || !Array.isArray(circuit.components) || !wire || typeof terminalPosition !== 'function') return [];
  const fromEndpoint = componentForEndpoint(circuit, wire.from);
  const toEndpoint = componentForEndpoint(circuit, wire.to);
  if (!fromEndpoint.component || !toEndpoint.component) return [];
  const from = terminalPosition(fromEndpoint.component, fromEndpoint.terminal);
  const to = terminalPosition(toEndpoint.component, toEndpoint.terminal);
  if (!finitePoint(from) || !finitePoint(to)) return [];
  if (Array.isArray(wire.points) && wire.points.length) {
    if (wire.points.some(point => !finitePoint(point))) return [];
    return [from, ...wire.points, to];
  }
  const fromDirection = unitDirection(fromEndpoint.component, fromEndpoint.terminal, componentByType);
  const toDirection = unitDirection(toEndpoint.component, toEndpoint.terminal, componentByType);
  if (!fromDirection || !toDirection) return [];
  const fromExit = {x: from.x + fromDirection.x * EXIT_LENGTH, y: from.y + fromDirection.y * EXIT_LENGTH};
  const toExit = {x: to.x + toDirection.x * EXIT_LENGTH, y: to.y + toDirection.y * EXIT_LENGTH};
  const tracks = candidateTracks(circuit.components, fromExit, toExit);
  const middleCandidates = [
    [fromExit, toExit],
    [fromExit, {x: toExit.x, y: fromExit.y}, toExit],
    [fromExit, {x: fromExit.x, y: toExit.y}, toExit],
    ...tracks.y.map(y => [fromExit, {x: fromExit.x, y}, {x: toExit.x, y}, toExit]),
    ...tracks.x.map(x => [fromExit, {x, y: fromExit.y}, {x, y: toExit.y}, toExit]),
  ];
  let best = null;
  let bestScore = Infinity;
  for (const middle of middleCandidates) {
    const vertices = simplify([from, ...middle, to]);
    const collisions = routeCollisions(vertices, circuit.components, fromEndpoint.component.id, toEndpoint.component.id);
    const score = collisions * 100000 + routeLength(vertices) + Math.max(0, vertices.length - 2) * 24;
    if (score < bestScore) {
      best = vertices;
      bestScore = score;
      if (collisions === 0 && score < routeLength([from, fromExit, toExit, to]) + 25) break;
    }
  }
  return best || [from, fromExit, toExit, to];
}