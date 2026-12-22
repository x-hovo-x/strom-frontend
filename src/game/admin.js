import './game.css';
import {getStoredUser, login, logout, request} from '../api.js';
import {validateCampaignImport} from './content.js';
import {escapeHtml as e, getLanguage, LANGUAGES, setLanguage, t} from './locales.js';

const root = document.querySelector('#app');
const state = {user: getStoredUser(), authorized: false, revision: 0, content: null, draft: '', publishedDraft: '', selection: 'level:1', busy: false, message: null};

function render() {
  root.innerHTML = `<main class="admin-page"><header class="admin-header"><a class="brand" href="/"><span class="brand-mark">ϟ</span><span>${t('brand')}<small>${t('tagline')}</small></span></a><label class="language-label"><span class="sr-only">${t('language')}</span><select id="admin-language">${LANGUAGES.map(language => `<option value="${language.code}" ${getLanguage() === language.code ? 'selected' : ''}>${language.label}</option>`).join('')}</select></label></header><section class="admin-card"><span class="eyebrow">/admin</span><h1>${t('adminTitle')}</h1><p>${t('adminIntro')}</p>${state.message ? `<p class="admin-message" role="status">${t(state.message)}</p>` : ''}${!state.authorized ? loginHtml() : editorHtml()}</section></main>`;
  root.querySelector('#admin-language').onchange = event => { setLanguage(event.target.value); render(); };
  const form = root.querySelector('#admin-login-form');
  if (form) form.onsubmit = submitLogin;
  const importInput = root.querySelector('#admin-import');
  if (importInput) importInput.onchange = importCampaign;
  const editor = root.querySelector('#admin-campaign-json');
  if (editor) editor.oninput = () => { state.draft = editor.value; };
  root.querySelector('#admin-content-item')?.addEventListener('change', event => { state.selection = event.target.value; render(); });
  root.querySelectorAll('[data-structured-field]').forEach(field => field.addEventListener('input', updateStructuredField));
  root.querySelector('[data-admin="publish"]')?.addEventListener('click', publish);
  root.querySelector('[data-admin="refresh"]')?.addEventListener('click', () => {
    if (state.draft !== state.publishedDraft && !confirm(t('adminDiscardDraft'))) return;
    loadCampaign();
  });
  root.querySelector('[data-admin="export"]')?.addEventListener('click', exportCampaign);
  root.querySelector('[data-admin="format"]')?.addEventListener('click', formatJson);
  root.querySelector('[data-admin="logout"]')?.addEventListener('click', () => { logout(); state.authorized = false; state.user = null; render(); });
}

function loginHtml() {
  return `<h2>${t('adminLogin')}</h2><form id="admin-login-form" class="admin-login"><label class="field">${t('username')}<input name="username" autocomplete="username" required maxlength="32"></label><label class="field">${t('password')}<input name="password" type="password" autocomplete="current-password" required maxlength="64"></label><button class="primary" ${state.busy ? 'disabled' : ''}>${t('signIn')}</button></form>`;
}

function editorHtml() {
  const hasContent = Boolean(state.content);
  return `<div class="admin-toolbar"><span class="admin-user">${e(state.user?.displayName || state.user?.username || '')}</span><button data-admin="logout">${t('signOut')}</button></div><p>${t('adminRevision', {n: state.revision})}</p>${!hasContent ? `<p class="admin-message">${t('adminNoCampaign')}</p>` : ''}<label class="field admin-file-label">${t('adminImport')}<input id="admin-import" type="file" accept="application/json,.json"></label>${structuredEditorHtml()}<label class="field" for="admin-campaign-json">${t('adminEditorLabel')}<textarea id="admin-campaign-json" spellcheck="false" autocomplete="off" ${state.busy ? 'disabled' : ''}>${e(state.draft)}</textarea></label><p class="admin-help">${t('adminEditorHelp')}</p><div class="button-row admin-actions"><button data-admin="format">${t('adminFormat')}</button><button data-admin="export" ${!hasContent && !state.draft ? 'disabled' : ''}>${t('adminExport')}</button><button data-admin="refresh">${t('adminRefresh')}</button><button class="primary" data-admin="publish" ${state.busy ? 'disabled' : ''}>${state.busy ? t('loading') : t('adminPublish')}</button></div>`;
}

function structuredEditorHtml() {
  let content;
  try { content = JSON.parse(state.draft); } catch { return ''; }
  if (!validateCampaignImport(content)) return '';
  const options = [
    ...content.chapters.map(chapter => ({value: `chapter:${chapter.id}`, label: `${t('chapter')} ${chapter.id}: ${chapter.title[getLanguage()]}`})),
    ...content.levels.map(level => ({value: `level:${level.id}`, label: `${t('level')} ${level.id}: ${level.title[getLanguage()]}`})),
  ];
  const [kind, rawId] = state.selection.split(':');
  const item = kind === 'chapter' ? content.chapters.find(chapter => chapter.id === Number(rawId))
    : content.levels.find(level => level.id === Number(rawId));
  if (!item) return '';
  const fields = kind === 'chapter'
    ? [['title', 'adminTitleField'], ['description', 'adminDescriptionField']]
    : [['title', 'adminTitleField'], ['description', 'adminDescriptionField'], ['instructions', 'adminInstructionsField'], ['objectives', 'adminObjectivesField']];
  const localizedFields = fields.map(([field, labelKey]) => localizedField(field, t(labelKey), item[field])).join('');
  const hints = kind === 'level' ? item.hints.map((hint, index) => localizedField(`hint:${index}`, t('adminHintField', {n: index + 1}), hint)).join('') : '';
  return `<section class="admin-structured"><label class="field">${t('adminSelectContent')}<select id="admin-content-item">${options.map(option => `<option value="${option.value}" ${option.value === state.selection ? 'selected' : ''}>${e(option.label)}</option>`).join('')}</select></label><div class="admin-localized-grid">${localizedFields}${hints}</div><p class="admin-help">${t('adminJsonDetails')}</p></section>`;
}

function localizedField(field, label, value) {
  return `<fieldset class="admin-localized-field"><legend>${e(label)}</legend>${['de', 'en', 'ru'].map(language => `<label>${language.toUpperCase()}<textarea data-structured-field="${field}" data-language="${language}">${e(value[language])}</textarea></label>`).join('')}</fieldset>`;
}

function updateStructuredField(event) {
  try {
    const content = JSON.parse(state.draft);
    const [kind, rawId] = state.selection.split(':');
    const item = kind === 'chapter' ? content.chapters.find(chapter => chapter.id === Number(rawId))
      : content.levels.find(level => level.id === Number(rawId));
    const [field, rawHintIndex] = event.currentTarget.dataset.structuredField.split(':');
    const localized = rawHintIndex === undefined ? item[field] : item.hints[Number(rawHintIndex)];
    localized[event.currentTarget.dataset.language] = event.currentTarget.value;
    state.content = content;
    state.draft = JSON.stringify(content, null, 2);
    const editor = root.querySelector('#admin-campaign-json');
    if (editor) {
      const scrollTop = editor.scrollTop;
      editor.value = state.draft;
      editor.scrollTop = scrollTop;
    }
  } catch {
    state.message = 'adminInvalidJson';
  }
}

async function submitLogin(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  state.busy = true;
  render();
  try {
    state.user = await login(String(form.get('username')).trim(), String(form.get('password')));
    await authorize();
  } catch (error) {
    state.message = error.status === 401 ? 'authError' : error.status === 403 ? 'adminDenied' : 'adminLoadError';
  } finally {
    state.busy = false;
    render();
  }
}

async function authorize() {
  const user = await request('/api/auth/me');
  state.user = user;
  if (!Array.isArray(user.roles) || !user.roles.includes('ADMIN')) {
    state.authorized = false;
    state.message = 'adminDenied';
    render();
    return;
  }
  state.authorized = true;
  state.message = null;
  await loadCampaign();
}

async function loadCampaign() {
  if (!state.authorized) return;
  state.busy = true;
  render();
  try {
    const response = await request('/api/admin/campaign');
    state.revision = response.revision || 0;
    state.content = response.content || null;
    state.publishedDraft = state.content ? JSON.stringify(state.content, null, 2) : '';
    state.draft = state.publishedDraft;
    state.message = null;
  } catch (error) {
    state.message = error.status === 403 ? 'adminDenied' : 'adminLoadError';
  } finally {
    state.busy = false;
    render();
  }
}

async function importCampaign(event) {
  try {
    const file = event.target.files?.[0];
    if (!file || file.size > 2_000_000) throw new Error('invalid');
    const imported = JSON.parse(await file.text());
    if (!validateCampaignImport(imported)) throw new Error('invalid');
    state.content = imported;
    state.draft = JSON.stringify(imported, null, 2);
    state.message = null;
  } catch {
    state.message = 'adminInvalidJson';
  }
  render();
}

function currentDraft() {
  let content;
  try { content = JSON.parse(state.draft); } catch { throw new Error('invalid'); }
  if (!validateCampaignImport(content)) throw new Error('invalid');
  return content;
}

async function publish() {
  let content;
  try { content = currentDraft(); } catch { state.message = 'adminInvalidJson'; render(); return; }
  if (!confirm(t('adminConfirmPublish'))) return;
  state.busy = true;
  state.message = null;
  render();
  try {
    const response = await request('/api/admin/campaign', {
      method: 'PUT',
      body: JSON.stringify({expectedRevision: state.revision, content}),
    });
    state.revision = response.revision;
    state.content = response.content;
    state.draft = JSON.stringify(response.content, null, 2);
    state.publishedDraft = state.draft;
    state.message = 'adminPublished';
  } catch (error) {
    state.message = error.status === 409 ? 'adminRevisionConflict' : error.status === 403 ? 'adminDenied' : 'adminInvalidJson';
  } finally {
    state.busy = false;
    render();
  }
}

function exportCampaign() {
  let content;
  try { content = currentDraft(); } catch { state.message = 'adminInvalidJson'; render(); return; }
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'campaign.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatJson() {
  try { state.draft = JSON.stringify(JSON.parse(state.draft), null, 2); state.message = null; }
  catch { state.message = 'adminInvalidJson'; }
  render();
}

setLanguage(getLanguage());
render();
request('/api/auth/me').then(async user => {
  state.user = user;
  if (!Array.isArray(user.roles) || !user.roles.includes('ADMIN')) {
    state.message = 'adminDenied';
    render();
    return;
  }
  state.authorized = true;
  await loadCampaign();
}).catch(error => {
  state.message = error.status === 401 ? null : 'adminLoadError';
  render();
});