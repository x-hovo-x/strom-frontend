import {request} from '../api.js';
import {setCampaignContent} from './campaign.js';

const CACHE_KEY = 'edubasic_campaign_content_v1';
const LANGUAGE_CODES = ['de', 'en', 'ru'];

function validContent(content, requireActivities = false) {
  return content?.schemaVersion === 1 && Array.isArray(content.chapters) && content.chapters.length === 10
    && Array.isArray(content.levels) && content.levels.length === 100
    && Array.isArray(content.curriculumReferences)
    && content.chapters.every(chapter => chapter && Number.isInteger(chapter.id)
      && LANGUAGE_CODES.every(language => typeof chapter.title?.[language] === 'string'
        && typeof chapter.description?.[language] === 'string'))
    && content.levels.every((level, index) => level && level.id === index + 1
      && level.chapterId === Math.ceil(level.id / 10)
      && LANGUAGE_CODES.every(language => typeof level.title?.[language] === 'string'
        && typeof level.description?.[language] === 'string' && typeof level.instructions?.[language] === 'string'
        && typeof level.objectives?.[language] === 'string')
      && Array.isArray(level.hints) && level.hints.length > 0
      && level.hints.every(hint => LANGUAGE_CODES.every(language => typeof hint?.[language] === 'string'))
      && (level.activities == null ? !requireActivities : validActivities(level.activities))
      && Array.isArray(level.starter?.components) && Array.isArray(level.starter?.wires)
      && Array.isArray(level.availableComponents) && Array.isArray(level.validationRules));
}

function validActivities(activities) {
  if (!activities || !activities.connect || !activities.repair || !activities.calculate) return false;
  for (const type of ['connect', 'repair']) {
    const activity = activities[type];
    if (!localized(activity.title) || !localized(activity.instructions) || !threeHints(activity.hints)) return false;
  }
  const calculation = activities.calculate;
  return localized(calculation.title) && localized(calculation.prompt) && threeHints(calculation.hints)
    && typeof calculation.formula === 'string' && calculation.formula.length > 0
    && typeof calculation.unit === 'string' && calculation.unit.length > 0
    && Number.isFinite(calculation.answer) && Number.isFinite(calculation.tolerance) && calculation.tolerance >= 0
    && calculation.values && typeof calculation.values === 'object' && !Array.isArray(calculation.values);
}

function localized(value) {
  return LANGUAGE_CODES.every(language => typeof value?.[language] === 'string' && value[language].trim());
}

function threeHints(hints) {
  return Array.isArray(hints) && hints.length === 3 && hints.every(localized);
}

function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return cached && validContent(cached.content) ? cached : null;
  } catch {
    return null;
  }
}

function writeCache(value) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(value)); } catch { /* Offline cache is optional. */ }
}

export async function loadCampaignContent() {
  try {
    const response = await request('/api/game/content', {signal: AbortSignal.timeout(12000)});
    if (!validContent(response?.content)) throw new Error('Invalid campaign content returned by the server');
    const snapshot = {revision: response.revision, content: response.content};
    writeCache(snapshot);
    setCampaignContent(snapshot.content);
    return {...snapshot, source: 'server'};
  } catch (error) {
    const cached = readCache();
    if (cached) {
      setCampaignContent(cached.content);
      return {...cached, source: 'cache', refreshError: error};
    }
    throw error;
  }
}

export function validateCampaignImport(content) {
  return validContent(content, true);
}