import {request} from '../api.js';
import {setCampaignContent} from './campaign.js';

const CACHE_KEY = 'edubasic_campaign_content_v1';
const LANGUAGE_CODES = ['de', 'en', 'ru'];

function validContent(content) {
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
      && Array.isArray(level.starter?.components) && Array.isArray(level.starter?.wires)
      && Array.isArray(level.availableComponents) && Array.isArray(level.validationRules));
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
    const response = await request('/api/game/content', {signal: AbortSignal.timeout(8000)});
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
  return validContent(content);
}