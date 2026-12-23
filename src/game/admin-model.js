import {validateCampaignImport} from './content.js';

const LANGUAGES = ['de', 'en', 'ru'];

export const cloneCampaign = value => structuredClone(value);
export const adminDraftKey = userId => `edubasic_admin_draft_v1:${String(userId || 'unknown')}`;

export function readAdminDraft(userId) {
  try {
    const stored = JSON.parse(localStorage.getItem(adminDraftKey(userId)) || 'null');
    return stored && Number.isInteger(stored.baseRevision) && validateCampaignImport(stored.content) ? stored : null;
  } catch {
    return null;
  }
}

export function writeAdminDraft(userId, baseRevision, content) {
  try {
    localStorage.setItem(adminDraftKey(userId), JSON.stringify({baseRevision, content, savedAt: new Date().toISOString()}));
    return true;
  } catch {
    return false;
  }
}

export function clearAdminDraft(userId) {
  try { localStorage.removeItem(adminDraftKey(userId)); return true; }
  catch { return false; }
}

export function validateAdminCampaign(content) {
  const errors = [];
  if (!validateCampaignImport(content)) return [{path: 'campaign', code: 'structure'}];
  const checkLocalized = (value, path) => {
    for (const language of LANGUAGES) {
      if (typeof value?.[language] !== 'string' || !value[language].trim()) errors.push({path: `${path}.${language}`, code: 'required'});
    }
  };
  content.chapters.forEach((chapter, index) => {
    checkLocalized(chapter.title, `chapters.${index}.title`);
    checkLocalized(chapter.description, `chapters.${index}.description`);
  });
  content.levels.forEach((level, index) => {
    for (const field of ['title', 'description', 'instructions', 'objectives']) checkLocalized(level[field], `levels.${index}.${field}`);
    level.hints.forEach((hint, hintIndex) => checkLocalized(hint, `levels.${index}.hints.${hintIndex}`));
    for (const type of ['connect', 'repair']) {
      const activity = level.activities?.[type];
      checkLocalized(activity?.title, `levels.${index}.activities.${type}.title`);
      checkLocalized(activity?.instructions, `levels.${index}.activities.${type}.instructions`);
      activity?.hints?.forEach((hint, hintIndex) => checkLocalized(hint, `levels.${index}.activities.${type}.hints.${hintIndex}`));
      if (activity?.hints?.length !== 3) errors.push({path: `levels.${index}.activities.${type}.hints`, code: 'required'});
    }
    const calculation = level.activities?.calculate;
    checkLocalized(calculation?.title, `levels.${index}.activities.calculate.title`);
    checkLocalized(calculation?.prompt, `levels.${index}.activities.calculate.prompt`);
    calculation?.hints?.forEach((hint, hintIndex) => checkLocalized(hint, `levels.${index}.activities.calculate.hints.${hintIndex}`));
    if (calculation?.hints?.length !== 3 || !calculation?.formula || !calculation?.unit
      || !Number.isFinite(calculation?.answer) || !Number.isFinite(calculation?.tolerance) || calculation.tolerance < 0) {
      errors.push({path: `levels.${index}.activities.calculate`, code: 'required'});
    }
    if (!Array.isArray(level.validationRules) || !level.validationRules.length) errors.push({path: `levels.${index}.validationRules`, code: 'required'});
    const starterIds = new Set((level.starter?.components || []).map(component => component.id));
    level.validationRules?.forEach((rule, ruleIndex) => {
      const references = [rule.componentId, rule.targetComponentId, ...(Array.isArray(rule.componentIds) ? rule.componentIds : [])].filter(Boolean);
      if (references.some(id => !starterIds.has(id))) errors.push({path: `levels.${index}.validationRules.${ruleIndex}`, code: 'missingComponent'});
    });
  });
  return errors;
}

export function changedCampaignItems(base, draft) {
  if (!draft) return {chapters: 0, levels: 0, total: 0};
  if (!base) return {chapters: draft.chapters?.length || 0, levels: draft.levels?.length || 0, total: (draft.chapters?.length || 0) + (draft.levels?.length || 0)};
  const changed = (items, before) => items.filter(item => JSON.stringify(item) !== JSON.stringify(before.find(old => old.id === item.id))).length;
  const chapters = changed(draft.chapters || [], base.chapters || []);
  const levels = changed(draft.levels || [], base.levels || []);
  return {chapters, levels, total: chapters + levels};
}

export function setLocalizedField(target, field, language, value) {
  if (!target[field] || typeof target[field] !== 'object') target[field] = {de: '', en: '', ru: ''};
  target[field][language] = value;
}

export function parseNumberList(value) {
  if (!String(value).trim()) return [];
  return String(value).split(/[\s,;]+/).map(Number).filter(Number.isInteger);
}