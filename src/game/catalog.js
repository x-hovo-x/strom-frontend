import catalog from './catalog.json' with {type: 'json'};

export const COMPONENTS = catalog;

export function componentByType(type) {
  return COMPONENTS.find((component) => component.type === type);
}

export function createComponent(type, id, x = 160, y = 160) {
  const definition = componentByType(type);
  if (!definition) throw new RangeError(`Unknown component type: ${type}`);
  return {id, type, x, y, rotation: 0, params: structuredClone(definition.params)};
}