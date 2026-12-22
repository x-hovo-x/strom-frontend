import {clone, validCircuit, validHome} from './state.js';
import {createHome, upgradeHome} from './home.js';
import {COMPONENTS} from './catalog.js';

export const designMode = design => design.mode ?? (design.home || design.levelId >= 91
  || design.circuit?.home?.devices?.length || design.circuit?.home?.rules?.length ? 'home' : 'circuit');

export function readDesign(design) {
  if (!design || !validCircuit(design.circuit, COMPONENTS)) return null;
  const home = upgradeHome(design.home ?? design.circuit.home ?? createHome());
  const mode = designMode(design);
  if (!validHome(home) || !['circuit', 'home'].includes(mode)) return null;
  if (design.levelId != null && (!Number.isInteger(design.levelId) || design.levelId < 1 || design.levelId > 100
    || (design.levelId >= 91) !== (mode === 'home'))) return null;
  return { ...clone(design), mode, circuit: { ...clone(design.circuit), home: clone(home) } };
}

export function mergeDesigns(local, remote, deleted = []) {
  const pending = local.filter(design => design.dirty || design.id.startsWith('local_'));
  return [...pending, ...remote.filter(design => !deleted.includes(design.id)
    && !pending.some(item => item.id === design.id || (item.clientId && item.clientId === design.clientId)))];
}

export function designPayload(design) {
  return {
    id: design.id.startsWith('local_') ? null : design.id,
    clientId: design.clientId || (design.id.startsWith('local_') ? design.id : null),
    title: design.title, levelId: design.levelId ?? null, mode: designMode(design),
    circuit: design.circuit, home: designMode(design) === 'home' ? design.circuit.home : null,
  };
}