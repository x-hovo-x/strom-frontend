import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
    accountKey,
    blankProgress,
    createHistory,
    progressSummary,
    reconcileProgressSnapshot,
    recordCompletion,
    validCircuit
} from '../src/game/state.js';
import {COMPONENTS, createComponent} from '../src/game/catalog.js';
import {detectLanguage, getLanguage, LANGUAGES, MESSAGES, setLanguage, t} from '../src/game/locales.js';

test('history clones snapshots and supports undo, redo, and divergent edits', () => {
  const first = { components: [{ x: 1 }], wires: [] };
  const history = createHistory(first);
  first.components[0].x = 50;
  assert.equal(history.value.components[0].x, 1);
  history.commit({ components: [{ x: 2 }], wires: [] });
  assert.equal(history.canUndo, true);
  assert.equal(history.undo().components[0].x, 1);
  assert.equal(history.redo().components[0].x, 2);
  history.undo();
  history.commit({ components: [], wires: [] });
  assert.equal(history.canRedo, false);
  history.replace(first);
  assert.equal(history.canUndo, false);
});

test('scores retain best stars, time and XP without repeated XP farming', () => {
  const first = recordCompletion(blankProgress(), { id: 1 }, { stars: 3, xp: 100 }, { timeSec: 20 });
  const repeat = recordCompletion(first, { id: 1 }, { stars: 1, xp: 30 }, { timeSec: 40, hintsUsed: 2 });
  assert.equal(repeat.levels[0].stars, 3);
  assert.equal(repeat.levels[0].xp, 100);
  assert.equal(repeat.levels[0].bestTimeSec, 20);
  assert.equal(repeat.levels[0].attempts, 2);
  assert.deepEqual(progressSummary(repeat), {
    completed: 1, stars: 3, xp: 100, attempts: 2, hintsUsed: 2, bestTimeSec: 20,
    achievements: [true, false, false],
  });
  assert.equal(first.levels[0].attempts, 1);
});

test('server snapshots discard rejected optimistic rewards but retain individually pending attempts', () => {
  const level1 = {id: 1};
  const level2 = {id: 2};
  const local = recordCompletion(blankProgress(), level1, {stars: 3, xp: 90, efficient: true}, {
    submissionId: 'rejected', timeSec: 10, hintsUsed: 0,
  });
  const progress = reconcileProgressSnapshot([
    {levelId: 2, completed: true, stars: 1, xp: 20, attempts: 1, totalHintsUsed: 0, recentAttempts: []},
  ], local, [
    {submissionId: 'rejected', levelId: 1, hintsUsed: 1, timeSec: 12, localAttempt: {
      submissionId: 'rejected', completed: false, stars: 0, xp: 0, hintsUsed: 1, timeSec: 12, failures: ['serverRejected'],
    }},
    {submissionId: 'pending', levelId: 2, hintsUsed: 2, timeSec: 18, localAttempt: {
      submissionId: 'pending', completed: true, stars: 2, xp: 40, efficient: true, hintsUsed: 2, timeSec: 18,
    }},
    {submissionId: 'unknown-level', levelId: 999, hintsUsed: 0, timeSec: 1},
  ], [level1, level2]);

  assert.equal(progress.length, 2);
  assert.equal(progress[0].completed, false);
  assert.equal(progress[0].stars, 0);
  assert.equal(progress[0].attempts, 1);
  assert.equal(progress[0].recentAttempts[0].failures[0], 'serverRejected');
  assert.equal(progress[1].completed, true);
  assert.equal(progress[1].stars, 2);
  assert.equal(progress[1].xp, 40);
  assert.equal(progress[1].attempts, 2);
  assert.equal(progress[1].totalHintsUsed, 2);
});

test('local user data is isolated by authenticated user ID', () => {
  assert.notEqual(accountKey(null), accountKey({ userId: 'one' }));
  assert.notEqual(accountKey({ userId: 'one' }), accountKey({ userId: 'two' }));
});

test('import validation checks real terminal names, unique identities and finite properties', () => {
  const circuit = { components: [createComponent('battery', 'b', 100, 100), createComponent('bulb', 'l', 300, 100)], wires: [{ id: 'w', from: 'b:p', to: 'l:p' }] };
  assert.equal(validCircuit(circuit, COMPONENTS), true);
  assert.equal(validCircuit({...circuit, wires: [{...circuit.wires[0], points: [{x: 150, y: 80}]}]}, COMPONENTS), true);
  assert.equal(validCircuit({...circuit, wires: [{...circuit.wires[0], points: Array.from({length: 32}, (_, index) => ({x: index, y: -index}))}]}, COMPONENTS), true);
  assert.equal(validCircuit({...circuit, wires: [{...circuit.wires[0], points: Array.from({length: 33}, () => ({x: 0, y: 0}))}]}, COMPONENTS), false);
  assert.equal(validCircuit({...circuit, wires: [{...circuit.wires[0], points: [{x: 9001, y: 0}]}]}, COMPONENTS), false);
  assert.equal(validCircuit({...circuit, wires: [{...circuit.wires[0], points: [{x: Infinity, y: 0}]}]}, COMPONENTS), false);
  assert.equal(validCircuit({...circuit, wires: [{...circuit.wires[0], points: null}]}, COMPONENTS), true);
  assert.equal(validCircuit({...circuit, wires: [{...circuit.wires[0], points: 'invalid'}]}, COMPONENTS), false);
  assert.equal(validCircuit({ ...circuit, wires: [{ id: 'w', from: 'b:p', to: 'l:invalid' }] }, COMPONENTS), false);
  assert.equal(validCircuit({ ...circuit, components: [...circuit.components, circuit.components[0]] }, COMPONENTS), false);
  assert.equal(validCircuit({ ...circuit, wires: [...circuit.wires, ...circuit.wires] }, COMPONENTS), false);
  const bad = structuredClone(circuit); bad.components[0].params.voltage = Infinity;
  assert.equal(validCircuit(bad, COMPONENTS), false);
});

test('all UI messages exist in all three languages with matching placeholders', () => {
  assert.equal(LANGUAGES.length, 3);
  for (const [key, german] of Object.entries(MESSAGES.de)) {
    for (const language of ['en', 'ru']) {
      assert.equal(typeof MESSAGES[language][key], 'string', `${language}.${key}`);
      assert.ok(MESSAGES[language][key].trim(), `${language}.${key}`);
      const placeholders = value => [...value.matchAll(/\{\w+\}/g)].map(match => match[0]).sort();
      assert.deepEqual(placeholders(MESSAGES[language][key]), placeholders(german), key);
    }
  }
});

test('language detection respects stored language and defaults unsupported browsers to German', () => {
  assert.equal(detectLanguage('ru', 'de-DE'), 'ru');
  assert.equal(detectLanguage(null, 'en-US'), 'en');
  assert.equal(detectLanguage(null, 'fr-FR'), 'de');
  assert.equal(detectLanguage('de-DE', 'ru'), 'de');
  const original = getLanguage();
  setLanguage('ru');
  assert.equal(t('level', { n: 23 }), 'Миссия 23');
  setLanguage(original);
});