import {upgradeHome, validHome as modelValidHome} from './home.js';

export const clone = value => structuredClone(value);

export function createHistory(initial, limit = 60) {
  let present = clone(initial);
  let past = [];
  let future = [];
  return {
    get value() { return present; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    replace(value) { present = clone(value); past = []; future = []; },
    commit(value) {
      if (JSON.stringify(value) === JSON.stringify(present)) return;
      past = [...past.slice(-(limit - 1)), clone(present)];
      present = clone(value);
      future = [];
    },
    undo() {
      if (!past.length) return present;
      future.push(clone(present));
      present = past.pop();
      return present;
    },
    redo() {
      if (!future.length) return present;
      past.push(clone(present));
      present = future.pop();
      return present;
    },
  };
}

export function readStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const accountKey = user => `electrician_v1_${user?.userId || 'guest'}`;
export const blankProgress = () => ({ levels: [], pending: [], circuits: [], deletedCircuits: [], guestDesignIds: [] });

export function loadProgress(user) {
  const value = readStorage(accountKey(user), null);
  if (!value || !Array.isArray(value.levels) || !Array.isArray(value.pending) || !Array.isArray(value.circuits)) return blankProgress();
  value.levels = value.levels.filter(item => item && Number.isInteger(item.levelId) && item.levelId >= 1 && item.levelId <= 100 && Number.isInteger(item.stars) && item.stars >= 0 && item.stars <= 3);
  value.levels = value.levels.map(item => {
    const recentAttempts = Array.isArray(item.recentAttempts) ? item.recentAttempts.slice(-30).filter(attempt => attempt
      && typeof attempt === 'object' && typeof attempt.attemptedAt === 'string').map((attempt, index) => ({
      submissionId: typeof attempt.submissionId === 'string' ? attempt.submissionId.slice(0, 80) : `history_${item.levelId}_${index}_${attempt.attemptedAt.slice(0, 30)}`,
      completed: attempt.completed === true,
      stars: Math.max(0, Math.min(3, Math.floor(Number(attempt.stars) || 0))),
      xp: Math.max(0, Math.min(10000000, Math.floor(Number(attempt.xp) || 0))),
      efficient: attempt.efficient === true,
      hintsUsed: Math.max(0, Math.min(1000, Math.floor(Number(attempt.hintsUsed) || 0))),
      timeSec: Math.max(0, Math.min(604800, Math.floor(Number(attempt.timeSec) || 0))),
      attemptedAt: attempt.attemptedAt.slice(0, 40),
      failures: Array.isArray(attempt.failures) ? attempt.failures.slice(0, 8).filter(code => typeof code === 'string').map(code => code.slice(0, 80)) : [],
    })) : [];
    return {
      ...item,
      completed: item.completed === true,
      stars: Math.max(0, Math.min(3, item.stars)),
      xp: Math.max(0, Math.min(10000000, Math.floor(Number(item.xp) || 0))),
      attempts: Math.max(0, Math.min(1000000, Math.floor(Number(item.attempts) || 0))),
      totalHintsUsed: Math.max(0, Math.min(1000000, Math.floor(Number(item.totalHintsUsed) || 0))),
      totalHintsKnown: item.totalHintsKnown === true,
      hintsUsed: Number.isFinite(item.hintsUsed) ? Math.max(0, Math.min(1000, item.hintsUsed)) : undefined,
      bestHintsKnown: item.bestHintsKnown === true,
      bestHintsUsed: item.bestHintsKnown === true && Number.isFinite(item.bestHintsUsed) ? Math.max(0, Math.min(1000, item.bestHintsUsed)) : undefined,
      bestTimeSec: Number.isFinite(item.bestTimeSec) ? Math.max(0, Math.min(604800, item.bestTimeSec)) : undefined,
      completedAt: typeof item.completedAt === 'string' ? item.completedAt.slice(0, 40) : undefined,
      recentAttempts,
    };
  });
  value.pending = value.pending.filter(item => item && Number.isInteger(item.levelId) && item.circuit).slice(-100);
  value.circuits = value.circuits.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && item.circuit);
  value.deletedCircuits = Array.isArray(value.deletedCircuits) ? value.deletedCircuits.filter(id => typeof id === 'string').slice(-100) : [];
  value.guestDesignIds = Array.isArray(value.guestDesignIds) ? value.guestDesignIds.filter(id => typeof id === 'string') : [];
  if (!value.drafts || typeof value.drafts !== 'object' || Array.isArray(value.drafts)) value.drafts = {};
  const upgradeDesign = design => {
    if (!design || typeof design !== 'object' || !design.circuit || typeof design.circuit !== 'object') return design;
    const storedHome = design.home ?? design.circuit.home;
    if (!storedHome || typeof storedHome !== 'object') return design;
    const home = upgradeHome(storedHome);
    return {...design, home: design.home ? home : design.home, circuit: {...design.circuit, home}};
  };
  value.circuits = value.circuits.map(upgradeDesign);
  value.pending = value.pending.map(item => item?.circuit ? {...item, circuit: upgradeDesign({circuit: item.circuit}).circuit} : item);
  for (const [key, draft] of Object.entries(value.drafts)) {
    if (draft?.circuit) value.drafts[key] = upgradeDesign(draft);
  }
  return value;
}

export function validHome(value) {
  return modelValidHome(value);
}

export function recordAttempt(progress, level, attempt = {}) {
  const next = clone(progress);
  const previous = next.levels.find(item => item.levelId === level.id);
  const submissionId = typeof attempt.submissionId === 'string' ? attempt.submissionId : crypto.randomUUID();
  const recentAttempts = Array.isArray(previous?.recentAttempts) ? previous.recentAttempts : [];
  if (recentAttempts.some(item => item.submissionId === submissionId)) return next;
  const completed = attempt.completed === true;
  const score = completed && attempt.score ? attempt.score : null;
  const attemptedAt = attempt.attemptedAt || new Date().toISOString();
  const entryAttempt = {
    submissionId,
    completed,
    stars: score?.stars || 0,
    xp: score?.xp || 0,
    efficient: score?.efficient === true,
    hintsUsed: Math.max(0, Math.min(1000, Number(attempt.hintsUsed) || 0)),
    timeSec: Math.max(1, Math.min(604800, Number(attempt.timeSec) || 1)),
    attemptedAt,
    failures: completed ? [] : (Array.isArray(attempt.failures) ? attempt.failures.slice(0, 8)
      .map(item => typeof item === 'string' ? item : item?.code).filter(code => typeof code === 'string').slice(0, 8) : []),
  };
  const entry = {
    ...previous,
    levelId: level.id,
    completed: Boolean(previous?.completed || completed),
    stars: Math.max(previous?.stars || 0, score?.stars || 0),
    xp: Math.max(previous?.xp || 0, score?.xp || 0),
    attempts: Math.max(0, Number(previous?.attempts) || 0) + 1,
    totalHintsUsed: Math.max(0, Number(previous?.totalHintsUsed) || 0) + entryAttempt.hintsUsed,
    totalHintsKnown: previous ? previous.totalHintsKnown === true || !(previous.attempts > 0) : true,
    hintsUsed: completed ? entryAttempt.hintsUsed : previous?.hintsUsed,
    bestHintsKnown: previous?.bestHintsKnown === true || completed,
    bestHintsUsed: completed ? Math.min(previous?.bestHintsKnown === true ? previous.bestHintsUsed ?? Infinity : Infinity, entryAttempt.hintsUsed) : previous?.bestHintsUsed,
    bestTimeSec: completed ? Math.min(previous?.completed ? previous.bestTimeSec ?? Infinity : Infinity, entryAttempt.timeSec) : previous?.bestTimeSec,
    completedAt: previous?.completedAt || (completed ? attemptedAt : undefined),
    recentAttempts: [...recentAttempts, entryAttempt].slice(-30),
  };
  next.levels = [...next.levels.filter(item => item.levelId !== level.id), entry];
  return next;
}

export function recordCompletion(progress, level, score, attempt = {}) {
  return recordAttempt(progress, level, {...attempt, completed: true, score});
}

export function mergeProgressEntry(local, remote, {combineAttempts = false} = {}) {
  if (!local) return clone(remote);
  if (!remote) return clone(local);
  const attempts = [...(Array.isArray(local.recentAttempts) ? local.recentAttempts : []),
    ...(Array.isArray(remote.recentAttempts) ? remote.recentAttempts : [])];
  const unique = new Map();
  for (const attempt of attempts) unique.set(attempt.submissionId || `${attempt.attemptedAt}:${attempt.levelId}`, attempt);
  const shared = attempts.length - unique.size;
  const recentAttempts = [...unique.values()].sort((a, b) => String(a.attemptedAt).localeCompare(String(b.attemptedAt))).slice(-30);
  const best = values => values.filter(Number.isFinite).length ? Math.min(...values.filter(Number.isFinite)) : undefined;
  const bestHintsKnown = local.bestHintsKnown === true || remote.bestHintsKnown === true;
  const completedAt = [local.completedAt, remote.completedAt].filter(Boolean).sort()[0];
  return {
    ...remote,
    ...local,
    completed: Boolean(local.completed || remote.completed),
    stars: Math.max(local.stars || 0, remote.stars || 0),
    xp: Math.max(local.xp || 0, remote.xp || 0),
    attempts: combineAttempts && !shared ? (local.attempts || 0) + (remote.attempts || 0) : Math.max(local.attempts || 0, remote.attempts || 0),
    totalHintsUsed: combineAttempts && !shared ? (local.totalHintsUsed || 0) + (remote.totalHintsUsed || 0) : Math.max(local.totalHintsUsed || 0, remote.totalHintsUsed || 0),
    totalHintsKnown: (local.totalHintsKnown === true || !(local.attempts > 0))
      && (remote.totalHintsKnown === true || !(remote.attempts > 0)),
    bestHintsKnown,
    bestHintsUsed: bestHintsKnown ? best([local.bestHintsKnown ? local.bestHintsUsed : undefined, remote.bestHintsKnown ? remote.bestHintsUsed : undefined]) : undefined,
    bestTimeSec: best([local.bestTimeSec, remote.bestTimeSec]),
    completedAt,
    recentAttempts,
  };
}

export function reconcileProgressSnapshot(remoteLevels, localProgress, pending, levels) {
  const attempts = new Map();
  for (const entry of localProgress.levels || []) {
    for (const attempt of entry.recentAttempts || []) {
      if (attempt.submissionId) attempts.set(attempt.submissionId, attempt);
    }
  }

  let queued = blankProgress();
  for (const submission of pending || []) {
    const level = levels.find(item => item.id === submission.levelId);
    if (!level) continue;
    const localAttempt = submission.localAttempt || attempts.get(submission.submissionId) || {
      submissionId: submission.submissionId,
      completed: false,
      hintsUsed: submission.hintsUsed,
      timeSec: submission.timeSec,
      failures: [],
    };
    const score = localAttempt.completed ? {
      stars: localAttempt.stars || 0,
      xp: localAttempt.xp || 0,
      efficient: localAttempt.efficient === true,
    } : null;
    queued = recordAttempt(queued, level, {...localAttempt, submissionId: submission.submissionId, score});
  }

  const merged = new Map((Array.isArray(remoteLevels) ? remoteLevels : []).map(item => [item.levelId, clone(item)]));
  for (const entry of queued.levels) {
    merged.set(entry.levelId, mergeProgressEntry(entry, merged.get(entry.levelId), {combineAttempts: true}));
  }
  return [...merged.values()].sort((a, b) => a.levelId - b.levelId);
}

export function progressSummary(progress) {
  const completed = progress.levels.filter(item => item.completed);
  const stars = completed.reduce((sum, item) => sum + (item.stars || 0), 0);
  return {
    completed: completed.length,
    stars,
    xp: completed.reduce((sum, item) => sum + (item.xp || 0), 0),
    attempts: progress.levels.reduce((sum, item) => sum + (Number(item.attempts) || 0), 0),
    hintsUsed: progress.levels.some(item => item.attempts > 0 && item.totalHintsKnown !== true) ? null
      : progress.levels.reduce((sum, item) => sum + (Number(item.totalHintsUsed) || 0), 0),
    bestTimeSec: bestTime(completed.map(item => item.bestTimeSec)),
    achievements: [completed.length > 0, stars >= 30, completed.some(item => item.levelId === 100)],
  };
}

function bestTime(times) {
  const values = times.filter(value => Number.isFinite(value) && value > 0);
  return values.length ? Math.min(...values) : null;
}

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
    wireIds.add(wire.id);
    return true;
  });
}