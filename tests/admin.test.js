import assert from 'node:assert/strict';
import {after, beforeEach, describe, it} from 'node:test';
import campaign from '../src/game/campaign.json' with {type: 'json'};
import {
    adminDraftKey,
    changedCampaignItems,
    clearAdminDraft,
    parseNumberList,
    readAdminDraft,
    setLocalizedField,
    validateAdminCampaign,
    writeAdminDraft
} from '../src/game/admin-model.js';

class MemoryStorage {
  values = new Map();
  failWrites = false;
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { if (this.failWrites) throw new Error('quota'); this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const previousStorage = globalThis.localStorage;
beforeEach(() => { globalThis.localStorage = new MemoryStorage(); });
after(() => {
  if (previousStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousStorage;
});

describe('admin campaign draft model', () => {
  it('stores drafts per administrator with their publishing revision', () => {
    assert.equal(writeAdminDraft('admin-1', 4, campaign), true);
    assert.equal(readAdminDraft('admin-1').baseRevision, 4);
    assert.equal(readAdminDraft('admin-2'), null);
    assert.equal(adminDraftKey('admin-1'), 'edubasic_admin_draft_v1:admin-1');
  });

  it('rejects corrupt or incomplete stored drafts safely', () => {
    localStorage.setItem(adminDraftKey('admin'), '{broken');
    assert.equal(readAdminDraft('admin'), null);
    localStorage.setItem(adminDraftKey('admin'), JSON.stringify({baseRevision: 1, content: {levels: []}}));
    assert.equal(readAdminDraft('admin'), null);
  });

  it('handles unavailable storage without claiming that the draft was saved', () => {
    localStorage.failWrites = true;
    assert.equal(writeAdminDraft('admin', 0, campaign), false);
    assert.equal(clearAdminDraft('admin'), true);
  });

  it('counts changed chapters and missions against the published snapshot', () => {
    const draft = structuredClone(campaign);
    draft.chapters[0].title.en = 'Edited chapter';
    draft.levels[0].title.en = 'Edited mission';
    assert.deepEqual(changedCampaignItems(campaign, draft), {chapters: 1, levels: 1, total: 2});
    assert.deepEqual(changedCampaignItems(null, draft), {chapters: 10, levels: 100, total: 110});
  });

  it('validates all translations and flags the exact missing field', () => {
    assert.deepEqual(validateAdminCampaign(campaign), []);
    const draft = structuredClone(campaign);
    draft.levels[0].instructions.ru = '';
    assert.ok(validateAdminCampaign(draft).some(error => error.path === 'levels.0.instructions.ru'));
  });

  it('blocks rules that refer to components removed from their starter design', () => {
    const draft = structuredClone(campaign);
    draft.levels[0].validationRules.push({kind: 'branchCurrent', componentId: 'missing-part', value: 0.1, tolerance: 0.01});
    assert.ok(validateAdminCampaign(draft).some(error => error.code === 'missingComponent'));
  });

  it('updates localized values without replacing other languages', () => {
    const chapter = structuredClone(campaign.chapters[0]);
    setLocalizedField(chapter, 'title', 'ru', 'Новое название');
    assert.equal(chapter.title.ru, 'Новое название');
    assert.equal(chapter.title.de, campaign.chapters[0].title.de);
  });

  it('parses prerequisite IDs without accepting text as identifiers', () => {
    assert.deepEqual(parseNumberList('1, 2; 3'), [1, 2, 3]);
    assert.deepEqual(parseNumberList(''), []);
    assert.deepEqual(parseNumberList('1, invalid, 4'), [1, 4]);
  });
});