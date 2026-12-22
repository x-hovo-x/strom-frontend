import {clone, createHistory} from './state.js';
import {createHome} from './home.js';

export function createAdminWorkspace(level) {
  const starter = clone(level.starter);
  if (level.kind === 'home' && !starter.home) starter.home = createHome();
  return {
    history: createHistory(starter),
    viewport: {x: 0, y: 0, width: 1000, height: 620},
    selected: null,
    selectedKind: null,
    pending: null,
    simulation: 'stopped',
    result: null,
  };
}