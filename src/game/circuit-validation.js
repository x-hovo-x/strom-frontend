export const MAX_WIRE_POINTS = 32;
export const WIRE_POINT_LIMIT = 9000;

export function validCircuit(value, catalog) {
  if (!value || !Array.isArray(value.components) || !Array.isArray(value.wires) || value.components.length > 150 || value.wires.length > 400) return false;
  const ids = new Set();
  const terminals = new Set();
  for (const component of value.components) {
    if (!component || typeof component !== 'object') return false;
    const definition = catalog.find(item => item.type === component.type);
    if (!definition || typeof component.id !== 'string' || !/^[\w-]{1,80}$/.test(component.id) || ids.has(component.id)) return false;
    if (!Number.isFinite(component.x) || !Number.isFinite(component.y) || Math.abs(component.x) > 10000 || Math.abs(component.y) > 10000) return false;
    if (!Number.isFinite(component.rotation) || !component.params || typeof component.params !== 'object' || Array.isArray(component.params)) return false;
    if (Object.entries(component.params).some(([key, item]) => typeof item === 'string'
      ? component.type !== 'multimeter' || key !== 'mode' || !['voltage', 'current'].includes(item)
      : typeof item !== 'boolean' && (typeof item !== 'number' || !Number.isFinite(item)))) return false;
    ids.add(component.id);
    for (const name of definition.terminals) terminals.add(`${component.id}:${name}`);
  }
  const wireIds = new Set();
  return value.wires.every(wire => {
    if (!wire || typeof wire.id !== 'string' || !/^[\w-]{1,80}$/.test(wire.id) || wireIds.has(wire.id) || !terminals.has(wire.from) || !terminals.has(wire.to) || wire.from === wire.to) return false;
    if (wire.points !== undefined && wire.points !== null && (!Array.isArray(wire.points) || wire.points.length > MAX_WIRE_POINTS
      || wire.points.some(point => !point || typeof point !== 'object' || Array.isArray(point)
        || !Number.isFinite(point.x) || !Number.isFinite(point.y)
        || Math.abs(point.x) > WIRE_POINT_LIMIT || Math.abs(point.y) > WIRE_POINT_LIMIT))) return false;
    wireIds.add(wire.id);
    return true;
  });
}