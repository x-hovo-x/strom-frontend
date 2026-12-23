import './game.css';
import './admin.css';
import {getStoredUser, login, logout, request} from '../api.js';
import {validateCampaignImport} from './content.js';
import {createAdminWorkspace} from './admin-workspace.js';
import {languagePickerHtml, localizedInputsHtml, missionActivitiesEditorHtml, objectiveEditorHtml, studentPreviewHtml} from './admin-fields.js';
import {bindEditor, disposeEditorInteractions, inspectorHtml, libraryHtml, workspaceHtml} from './editor.js';
import {bindHome, homeHtml} from './home-view.js';
import {escapeHtml as e, getLanguage, LANGUAGES, parseLocalizedNumber, setLanguage, t} from './locales.js';
import {
  changedCampaignItems,
  clearAdminDraft,
  cloneCampaign,
  parseNumberList,
  readAdminDraft,
  setLocalizedField,
  validateAdminCampaign,
  writeAdminDraft
} from './admin-model.js';
import {COMPONENTS} from './catalog.js';
import {createRepairChallenge} from './mission-activities.js';

const root = document.querySelector('#app');
const state = {
  user: getStoredUser(), authorized: false, revision: 0, draftBaseRevision: 0, content: null, published: null,
  selection: 'level:1', tab: 'content', editingLanguage: getLanguage(), search: '',
  workspace: null, workspaceLevelId: null, advancedOpen: false, advancedText: '', advancedDirty: false,
  busy: false, busyPreview: false, confirmOpen: false, message: null, preview: null,
  previewActivityType: 'connect', previewAnswer: '',
  staleDraft: null, draftStored: true, fieldErrors: [], draftVersion: 0,
};

const selectedItem = () => {
  if (!state.content) return null;
  const [kind, id] = state.selection.split(':');
  return kind === 'chapter' ? state.content.chapters.find(item => item.id === Number(id))
    : state.content.levels.find(item => item.id === Number(id));
};
const selectedLevel = () => state.selection.startsWith('level:') ? selectedItem() : null;
const isDirty = () => state.content && JSON.stringify(state.content) !== JSON.stringify(state.published);

function render() {
  disposeEditorInteractions(root);
  const previous = captureAdminFocus();
  root.innerHTML = `<main class="admin-shell"><header class="admin-topbar"><a class="admin-brand" href="/"><span class="brand-mark">ϟ</span><span><strong>${t('brand')}</strong><small>${t('adminTitle')}</small></span></a>${state.authorized ? `<div class="admin-actions"><span class="admin-status ${isDirty() ? 'dirty' : ''}" id="admin-draft-status" role="status">${isDirty() ? t(state.draftStored ? 'adminUnsaved' : 'adminNotSaved') : t('adminSaved')}</span><button type="button" data-admin="save-draft" ${!state.content ? 'disabled' : ''}>${t('adminSaveDraft')}</button><button type="button" data-admin="refresh">${t('adminReload')}</button><button type="button" data-admin="logout">${t('signOut')}</button></div>` : ''}<label class="language-label"><span class="sr-only">${t('language')}</span><select id="admin-language">${LANGUAGES.map(language => `<option value="${language.code}" ${getLanguage() === language.code ? 'selected' : ''}>${language.label}</option>`).join('')}</select></label></header>${state.message && !state.authorized ? `<p class="admin-message" role="status">${t(state.message)}</p>` : ''}${state.authorized ? editorHtml() : loginHtml()}${state.confirmOpen ? publishDialogHtml() : ''}</main>`;
  bindPageEvents();
  if (state.confirmOpen) root.querySelector('#admin-publish-dialog')?.showModal();
  restoreAdminFocus(previous);
}

function captureAdminFocus() {
  const active = document.activeElement;
  if (!active || !root.contains(active)) return null;
  return {id: active.id, focus: active.dataset.adminFocus, field: active.dataset.adminField, language: active.dataset.language, hint: active.dataset.adminHint, rule: active.dataset.ruleField, ruleIndex: active.dataset.ruleIndex, activityField: active.dataset.activityField, activityType: active.dataset.activityType, activityHint: active.dataset.activityHint, activityHintIndex: active.dataset.hintIndex, tab: active.dataset.adminTab, selection: active.dataset.selectItem, start: active.selectionStart, end: active.selectionEnd};
}

function restoreAdminFocus(previous) {
  if (!previous) return;
  const target = previous.id ? root.querySelector(`#${CSS.escape(previous.id)}`)
    : previous.focus ? [...root.querySelectorAll('[data-admin-focus]')].find(item => item.dataset.adminFocus === previous.focus)
      : previous.field ? [...root.querySelectorAll('[data-admin-field]')].find(item => item.dataset.adminField === previous.field && item.dataset.language === previous.language)
      : previous.hint !== undefined ? [...root.querySelectorAll('[data-admin-hint]')].find(item => item.dataset.adminHint === previous.hint)
        : previous.rule ? [...root.querySelectorAll('[data-rule-field]')].find(item => item.dataset.ruleField === previous.rule && item.dataset.ruleIndex === previous.ruleIndex)
          : previous.activityField ? [...root.querySelectorAll('[data-activity-field]')].find(item => item.dataset.activityField === previous.activityField && item.dataset.activityType === previous.activityType && item.dataset.language === previous.language)
            : previous.activityHint ? [...root.querySelectorAll('[data-activity-hint]')].find(item => item.dataset.activityHint === previous.activityHint && item.dataset.hintIndex === previous.activityHintIndex && item.dataset.language === previous.language)
              : previous.tab ? [...root.querySelectorAll('[data-admin-tab]')].find(item => item.dataset.adminTab === previous.tab)
            : previous.selection ? [...root.querySelectorAll('[data-select-item]')].find(item => item.dataset.selectItem === previous.selection) : null;
  if (!target) return;
  target.focus({preventScroll: true});
  if (Number.isInteger(previous.start) && typeof target.setSelectionRange === 'function') target.setSelectionRange(previous.start, previous.end);
}

function bindPageEvents() {
  root.querySelector('#admin-language').onchange = event => { setLanguage(event.target.value); state.editingLanguage = event.target.value; render(); };
  const form = root.querySelector('#admin-login-form');
  if (form) form.onsubmit = submitLogin;
  root.querySelectorAll('[data-admin-import]').forEach(input => input.addEventListener('change', importCampaign));
  root.querySelector('[data-admin="logout"]')?.addEventListener('click', () => { logout(); state.authorized = false; state.user = null; render(); });
  root.querySelector('[data-admin="save-draft"]')?.addEventListener('click', () => { persistDraft(); state.message = state.draftStored ? 'adminDraftSaved' : 'adminDraftStorageError'; render(); });
  root.querySelector('[data-admin="refresh"]')?.addEventListener('click', reloadCampaign);
  root.querySelector('[data-admin="publish"]')?.addEventListener('click', () => { state.fieldErrors = validateAdminCampaign(state.content); state.confirmOpen = true; render(); });
  root.querySelector('[data-admin="publish-confirm"]')?.addEventListener('click', publish);
  root.querySelector('#admin-publish-dialog')?.addEventListener('cancel', event => { event.preventDefault(); state.confirmOpen = false; render(); });
  root.querySelector('[data-admin="publish-cancel"]')?.addEventListener('click', () => { state.confirmOpen = false; render(); });
  root.querySelector('[data-admin="export"]')?.addEventListener('click', exportCampaign);
  root.querySelector('[data-admin="advanced-apply"]')?.addEventListener('click', applyAdvancedJson);
  root.querySelector('#admin-campaign-json')?.addEventListener('input', event => { state.advancedText = event.target.value; state.advancedDirty = true; });
  root.querySelectorAll('[data-admin-tab]').forEach(button => button.addEventListener('click', () => { state.tab = button.dataset.adminTab; render(); }));
  root.querySelectorAll('[data-admin-language]').forEach(button => button.addEventListener('click', () => { state.editingLanguage = button.dataset.adminLanguage; render(); }));
  root.querySelectorAll('[data-select-item]').forEach(button => button.addEventListener('click', () => selectItem(button.dataset.selectItem)));
  root.querySelector('#admin-search')?.addEventListener('input', filterSidebar);
  root.querySelectorAll('[data-admin-field]').forEach(field => field.addEventListener('input', updateLocalizedField));
  root.querySelectorAll('[data-activity-field]').forEach(field => field.addEventListener('input', updateMissionActivityField));
  root.querySelectorAll('[data-activity-hint]').forEach(field => field.addEventListener('input', updateMissionActivityHint));
  root.querySelectorAll('[data-admin-hint]').forEach(field => field.addEventListener('input', updateHint));
  root.querySelectorAll('[data-level-setting]').forEach(field => field.addEventListener('change', updateLevelSetting));
  root.querySelectorAll('[data-available-component]').forEach(field => field.addEventListener('change', toggleAvailableComponent));
  root.querySelectorAll('[data-required-type]').forEach(field => field.addEventListener('change', updateRequiredComponent));
  root.querySelectorAll('[data-required-count]').forEach(field => field.addEventListener('change', updateRequiredComponent));
  root.querySelectorAll('[data-rule-kind]').forEach(field => field.addEventListener('change', updateRuleKind));
  root.querySelectorAll('[data-rule-field]').forEach(field => field.addEventListener('change', updateRuleField));
  root.querySelectorAll('[data-rule-remove]').forEach(button => button.addEventListener('click', removeRule));
  root.querySelector('[data-admin-action="add-rule"]')?.addEventListener('click', addRule);
  root.querySelectorAll('[data-calculation-field]').forEach(field => field.addEventListener('change', updateCalculationField));
  root.querySelectorAll('[data-admin="preview-run"]').forEach(button => button.addEventListener('click', runPreview));
  root.querySelector('[data-preview-activity]')?.addEventListener('change', event => { state.previewActivityType = event.currentTarget.value; state.preview = null; render(); });
  root.querySelector('#admin-preview-answer')?.addEventListener('input', event => { state.previewAnswer = event.currentTarget.value; });
  root.querySelector('[data-admin="reset-starter"]')?.addEventListener('click', resetStarter);
  root.querySelectorAll('[data-admin-action="add-hint"]').forEach(button => button.addEventListener('click', addHint));
  root.querySelectorAll('[data-admin-action="remove-hint"]').forEach(button => button.addEventListener('click', removeHint));
  root.querySelector('[data-admin-action="add-calculation"]')?.addEventListener('click', addCalculation);
  root.querySelector('#admin-advanced')?.addEventListener('toggle', event => { state.advancedOpen = event.currentTarget.open; });
  bindStaleDraftActions();
  const level = selectedLevel();
  if (state.authorized && level && state.tab === 'circuit' && state.workspace) {
    if (level.kind === 'home') bindHome(root, mutateWorkspace, state.workspace.history.value.home);
    else bindEditor(root, state.workspace, {mutate: mutateWorkspace, render, changed: syncWorkspace});
  }
}

function loginHtml() {
  return `<section class="admin-main admin-empty"><span class="eyebrow">/admin</span><h1>${t('adminTitle')}</h1><p>${t('adminIntro')}</p><h2>${t('adminLogin')}</h2><form id="admin-login-form" class="admin-content-fields"><label class="admin-field">${t('username')}<input name="username" autocomplete="username" required maxlength="32"></label><label class="admin-field">${t('password')}<input name="password" type="password" autocomplete="current-password" required maxlength="64"></label><button class="primary" ${state.busy ? 'disabled' : ''}>${t('signIn')}</button></form></section>`;
}

function editorHtml() {
  if (!state.content) return `<section class="admin-main admin-empty"><span class="eyebrow">${t('adminRevision', {n: state.revision})}</span><h1>${t('adminNoCampaignTitle')}</h1><p>${t('adminNoCampaign')}</p>${state.staleDraft ? `<p class="admin-conflict" role="alert">${t('adminStaleDraft', {revision: state.staleDraft.baseRevision, current: state.revision})}<button type="button" data-admin="stale-export">${t('adminExportStale')}</button><button type="button" data-admin="stale-discard">${t('adminDiscardStale')}</button></p>` : ''}<label class="primary admin-import-button">${t('adminImport')}<input type="file" data-admin-import accept="application/json,.json" hidden></label><p class="admin-help">${t('adminImportHelp')}</p><button data-admin="logout">${t('signOut')}</button></section>`;
  ensureWorkspace();
  const selected = selectedItem();
  const level = selectedLevel();
  const changes = changedCampaignItems(state.published, state.content);
  const tabs = [['content', 'adminTabContent'], ['circuit', 'adminTabCircuit'], ['objectives', 'adminTabObjectives'], ['settings', 'adminTabSettings'], ['preview', 'adminTabPreview']].filter(([tab]) => level || tab === 'content');
  return `<div class="admin-layout"><aside class="admin-sidebar"><h2>${t('adminCampaignTree')}</h2><label class="admin-field admin-search"><span>${t('adminSearch')}</span><input id="admin-search" type="search" value="${e(state.search)}" placeholder="${t('adminSearchPlaceholder')}"></label>${sidebarHtml()}</aside><section class="admin-main"><header class="admin-main-header"><span class="eyebrow">${t('adminRevision', {n: state.revision})} · ${e(state.user?.displayName || state.user?.username || '')}</span><h1 id="admin-selected-name">${selected ? `${t(selectedLevel() ? 'level' : 'chapter', {n: selected.id})} · ${e(selected.title[getLanguage()] || '')}` : t('adminTitle')}</h1><p>${t('adminPublishScope', {chapters: changes.chapters, levels: changes.levels})}</p><div class="admin-actions"><button type="button" data-admin="export">${t('adminExport')}</button><label class="admin-toolbar-compact">${t('adminImport')}<input type="file" data-admin-import accept="application/json,.json"></label><button type="button" class="primary" data-admin="publish" ${state.busy || state.staleDraft ? 'disabled' : ''}>${state.busy ? t('loading') : t('adminPublish')}</button></div></header><nav class="admin-tabs" role="tablist" aria-label="${t('adminEditorTabs')}">${tabs.map(([tab, key]) => `<button type="button" role="tab" data-admin-tab="${tab}" data-admin-focus="tab-${tab}" aria-selected="${state.tab === tab}">${t(key)}</button>`).join('')}</nav>${state.staleDraft ? `<div class="admin-panel"><p class="admin-conflict" role="alert">${t('adminStaleDraft', {revision: state.staleDraft.baseRevision, current: state.staleDraft.currentRevision ?? state.revision})} <button type="button" data-admin="stale-export">${t('adminExportStale')}</button> <button type="button" data-admin="stale-discard">${t('adminDiscardStale')}</button></p></div>` : ''}${state.message ? `<div class="admin-panel"><p class="admin-message" role="status">${t(state.message)}</p></div>` : ''}${state.tab === 'content' ? contentTabHtml(selected, level) : state.tab === 'circuit' ? circuitTabHtml(level) : state.tab === 'objectives' ? objectivesTabHtml(level) : state.tab === 'settings' ? settingsTabHtml(level) : previewTabHtml(level)}<details class="admin-panel admin-advanced" ${state.advancedOpen ? 'open' : ''} id="admin-advanced"><summary>${t('adminAdvanced')}</summary><p>${t('adminJsonDetails')}</p><div class="admin-actions"><button data-admin="export">${t('adminExport')}</button><button type="button" data-admin="advanced-apply">${t('adminApplyJson')}</button><label>${t('adminImport')}<input type="file" data-admin-import accept="application/json,.json"></label></div><label class="admin-field admin-json"><span>${t('adminEditorLabel')}</span><textarea id="admin-campaign-json" spellcheck="false" autocomplete="off">${e(state.advancedDirty ? state.advancedText : JSON.stringify(state.content, null, 2))}</textarea></label></details></section></div>`;
}

function sidebarHtml() {
  return state.content.chapters.map(chapter => {
    const active = state.selection === `chapter:${chapter.id}` || selectedLevel()?.chapterId === chapter.id;
    return `<details class="admin-chapter" ${active ? 'open' : ''}><summary data-select-item="chapter:${chapter.id}">${t('chapter', {n: chapter.id})}<small>${e(chapter.title[getLanguage()] || '')}${isContentItemChanged(chapter, 'chapter') ? ` · ${t('adminChanged')}` : ''}</small></summary><div class="admin-level-list">${state.content.levels.filter(level => level.chapterId === chapter.id).map(level => `<button type="button" class="admin-level-button" data-select-item="level:${level.id}" data-level-search="${e(`${level.id} ${level.title.de} ${level.title.en} ${level.title.ru}`.toLowerCase())}" aria-current="${state.selection === `level:${level.id}`}" ><span>${String(level.id).padStart(2, '0')} · ${e(level.title[getLanguage()] || '')}</span>${hasLevelErrors(level) ? `<small aria-label="${t('adminHasErrors')}">!</small>` : isContentItemChanged(level, 'level') ? `<small aria-label="${t('adminChanged')}">●</small>` : ''}</button>`).join('')}</div></details>`;
  }).join('');
}

function isContentItemChanged(item, kind) {
  const collection = kind === 'chapter' ? 'chapters' : 'levels';
  const baseline = state.published?.[collection]?.find(candidate => candidate.id === item.id);
  return JSON.stringify(item) !== JSON.stringify(baseline);
}

function contentTabHtml(item, level) {
  if (!item) return `<section class="admin-panel"><p>${t('adminSelectLesson')}</p></section>`;
  const fields = level ? [['title', 'adminTitleField'], ['description', 'adminDescriptionField'], ['instructions', 'adminInstructionsField'], ['objectives', 'adminObjectivesField']] : [['title', 'adminTitleField'], ['description', 'adminDescriptionField']];
  return `<section class="admin-panel"><div class="admin-content-fields">${languagePickerHtml(state.editingLanguage)}${fields.map(([field, key]) => localizedInputsHtml(item, field, t(key), state.editingLanguage, field !== 'title')).join('')}${level ? `<div class="admin-section-title"><h3>${t('adminProgressiveHints')}</h3><button type="button" data-admin-action="add-hint">＋ ${t('adminAddHint')}</button></div><div class="admin-hints">${level.hints.map((hint, index) => `<label class="admin-field ${!hint[state.editingLanguage]?.trim() ? 'has-error' : ''}"><span>${t('adminHintField', {n: index + 1})} <small>${state.editingLanguage.toUpperCase()}</small></span><textarea rows="2" data-admin-hint="${index}">${e(hint[state.editingLanguage] || '')}</textarea>${!hint[state.editingLanguage]?.trim() ? `<small class="field-error">${t('adminRequired')}</small>` : ''}<button type="button" class="quiet danger-quiet" data-admin-action="remove-hint" data-hint-index="${index}">${t('adminRemoveHint')}</button></label>`).join('')}</div>${missionActivitiesEditorHtml(level, state.editingLanguage)}` : ''}</div></section>`;
}

function updateMissionActivityField(event) {
  const level = selectedLevel();
  if (!level) return;
  const {activityType, activityField, language} = event.currentTarget.dataset;
  const activity = level.activities?.[activityType];
  if (!activity) return;
  if (['formula', 'unit', 'answer', 'tolerance'].includes(activityField)) {
    activity[activityField] = ['answer', 'tolerance'].includes(activityField)
      ? event.currentTarget.value.trim() ? Number(event.currentTarget.value) : null : event.currentTarget.value;
  } else {
    activity[activityField] ||= {de: '', en: '', ru: ''};
    activity[activityField][language] = event.currentTarget.value;
  }
  state.fieldErrors = validateAdminCampaign(state.content);
  state.preview = null;
  state.draftVersion++;
  persistDraft();
  updateDraftStatus();
}

function updateMissionActivityHint(event) {
  const level = selectedLevel();
  if (!level) return;
  const {activityHint, hintIndex, language} = event.currentTarget.dataset;
  const hint = level.activities?.[activityHint]?.hints?.[Number(hintIndex)];
  if (!hint) return;
  hint[language] = event.currentTarget.value;
  state.fieldErrors = validateAdminCampaign(state.content);
  state.preview = null;
  state.draftVersion++;
  persistDraft();
  updateDraftStatus();
}

function circuitTabHtml(level) {
  if (!level) return `<section class="admin-panel"><p>${t('adminSelectLesson')}</p></section>`;
  const workspace = state.workspace;
  const actions = `<div class="admin-circuit-actions"><button type="button" data-admin="reset-starter">${t('adminResetStarter')}</button><button type="button" data-admin-tab="preview">${t('adminPreviewRun')}</button><span class="admin-subnav">${t('adminCircuitSaveInfo')}</span></div>`;
  if (level.kind === 'home') return `<section class="admin-panel">${actions}<div class="admin-home-editor">${homeHtml(workspace.history.value.home)}</div></section>`;
  return `<section class="admin-panel">${actions}<div class="admin-workspace-layout">${libraryHtml(level.availableComponents)}<div class="editor-center">${workspaceHtml(workspace)}</div><aside class="editor-sidebar">${inspectorHtml(workspace)}</aside></div></section>`;
}

function objectivesTabHtml(level) {
  return level ? `<section class="admin-panel"><h2>${t('adminCompletionConditions')}</h2><p class="muted">${t('adminConditionHelp')}</p>${objectiveEditorHtml(level)}</section>` : `<section class="admin-panel"><p>${t('adminSelectLesson')}</p></section>`;
}

function settingsTabHtml(level) {
  if (!level) return `<section class="admin-panel"><p>${t('adminSelectLesson')}</p></section>`;
  const band = ['core', 'additional', 'enrichment'];
  return `<section class="admin-panel"><div class="admin-settings-grid"><label class="admin-field"><span>${t('adminDifficulty')}</span><select data-level-setting="difficulty">${[1, 2, 3, 4, 5].map(value => `<option value="${value}" ${level.difficulty === value ? 'selected' : ''}>${value}</option>`).join('')}</select></label><label class="admin-field"><span>${t('adminXp')}</span><input type="number" min="0" max="10000" data-level-setting="xpReward" value="${e(level.xpReward)}"></label><label class="admin-field"><span>${t('adminCurriculumBand')}</span><select data-level-setting="curriculumBand">${band.map(value => `<option value="${value}" ${level.curriculumBand === value ? 'selected' : ''}>${t(`curriculumBand_${value}`)}</option>`).join('')}</select></label><label class="admin-field admin-wide"><span>${t('adminPrerequisites')}</span><input data-level-setting="prerequisites" value="${e(level.prerequisites.join(', '))}" placeholder="1, 2, 3"></label></div><fieldset class="admin-component-choices"><legend>${t('adminAvailableComponents')}</legend><p class="muted">${t('adminAvailabilityHelp')}</p><div class="admin-component-checks">${COMPONENTS.map(component => `<label><input type="checkbox" data-available-component="${e(component.type)}" ${level.availableComponents.includes(component.type) ? 'checked' : ''}><span>${e(component.name[getLanguage()] || component.name.de)}</span></label>`).join('')}</div></fieldset><fieldset class="admin-component-choices"><legend>${t('adminRequiredComponents')}</legend>${COMPONENTS.map(component => `<label class="admin-required-row"><span>${e(component.name[getLanguage()] || component.name.de)}</span><input type="number" min="0" max="150" data-required-count="${e(component.type)}" value="${level.requiredComponents?.[component.type] || 0}" aria-label="${t('adminRequiredCount', {name: component.name[getLanguage()] || component.name.de})}"></label>`).join('')}</fieldset>${level.calculation ? `<h3>${t('adminCalculation')}</h3><div class="admin-settings-grid">${['de', 'en', 'ru'].map(language => `<label class="admin-field admin-wide"><span>${t('adminCalculationPrompt')} · ${language.toUpperCase()}</span><textarea rows="2" data-calculation-field="prompt" data-language="${language}">${e(level.calculation.prompt?.[language] || '')}</textarea></label>`).join('')}<label class="admin-field"><span>${t('adminCalculationQuantity')}</span><input data-calculation-field="quantity" value="${e(level.calculation.quantity || '')}"></label><label class="admin-field"><span>${t('adminCalculationUnit')}</span><input data-calculation-field="unit" value="${e(level.calculation.unit || '')}"></label><label class="admin-field"><span>${t('adminCalculationAnswer')}</span><input type="number" step="any" data-calculation-field="answer" value="${e(level.calculation.answer ?? '')}"></label><label class="admin-field"><span>${t('adminTolerance')}</span><input type="number" min="0" step="any" data-calculation-field="tolerance" value="${e(level.calculation.tolerance ?? 0)}"></label></div>` : `<button type="button" data-admin-action="add-calculation">＋ ${t('adminAddCalculation')}</button>`}</section>`;
}

function previewTabHtml(level) {
  if (!level) return `<section class="admin-panel"><p>${t('adminSelectLesson')}</p></section>`;
  const previewState = state.preview?.levelId === level.id ? state.preview : null;
  const preview = previewState?.result;
  const result = preview ? `<div class="admin-preview-result ${preview.complete ? 'success' : 'failure'}" role="status"><strong>${t(preview.complete ? 'adminPreviewComplete' : 'adminPreviewNeedsWork')}</strong>${preview.failures?.length ? `<ul>${preview.failures.map(failure => `<li>${e(previewFailureLabel(failure.code))}</li>`).join('')}</ul>` : ''}</div>` : previewState?.error ? `<div class="admin-validation-summary" role="alert">${t(previewState.error)}</div>` : '';
  return `<section class="admin-panel"><div class="admin-student-preview">${studentPreviewHtml(level)}${level.kind === 'home' ? `<div class="admin-preview-home">${homeHtml(state.workspace.history.value.home)}</div>` : `<div class="admin-preview-circuit">${workspaceHtml(state.workspace)}</div>`}<div class="admin-preview-actions"><label class="admin-field"><span>${t('adminPreviewActivity')}</span><select data-preview-activity>${['connect', 'repair', 'calculate'].map(type => `<option value="${type}" ${state.previewActivityType === type ? 'selected' : ''}>${t(`activity_${type}`)}</option>`).join('')}</select></label>${state.previewActivityType === 'calculate' ? `<label class="admin-field"><span>${t('adminPreviewAnswer')}</span><input id="admin-preview-answer" inputmode="decimal" value="${e(state.previewAnswer)}"></label>` : ''}<button type="button" class="primary" data-admin="preview-run" ${state.busyPreview ? 'disabled' : ''}>${state.busyPreview ? t('loading') : t('adminCheckDraft')}</button><span class="admin-subnav">${t('adminPreviewSafe')}</span></div>${result}</div></section>`;
}

function publishDialogHtml() {
  const changes = changedCampaignItems(state.published, state.content);
  return `<dialog id="admin-publish-dialog" class="admin-publish-dialog"><span class="eyebrow">${t('adminPublish')}</span><h2>${t('adminConfirmPublish')}</h2><p>${t('adminPublishSummary', {chapters: changes.chapters, levels: changes.levels})}</p>${state.fieldErrors.length ? `<div class="admin-validation-summary"><strong>${t('adminValidationErrors', {n: state.fieldErrors.length})}</strong><p>${t('adminFixValidation')}</p><ul>${state.fieldErrors.slice(0, 8).map(error => `<li>${e(validationPathLabel(error.path))} — ${t(error.code === 'missingComponent' ? 'adminMissingRuleComponents' : 'adminRequired')}</li>`).join('')}</ul></div>` : ''}<div class="dialog-actions"><button type="button" data-admin="publish-cancel">${t('cancel')}</button><button type="button" class="primary" data-admin="publish-confirm" ${state.busy || state.fieldErrors.length || state.staleDraft ? 'disabled' : ''}>${state.busy ? t('loading') : t('adminPublish')}</button></div></dialog>`;
}

function validationPathLabel(path) {
  const parts = path.split('.');
  if (parts[0] === 'levels') {
    const level = state.content.levels[Number(parts[1])];
    if (parts[2] === 'validationRules') return `${t('level', {n: level?.id || Number(parts[1]) + 1})} · ${t('adminCompletionConditions')}`;
    const labels = {title: 'adminTitleField', description: 'adminDescriptionField', instructions: 'adminInstructionsField', objectives: 'adminObjectivesField', hints: 'adminProgressiveHints'};
    if (parts[2] === 'hints') return `${t('level', {n: level?.id || Number(parts[1]) + 1})} · ${t('adminHintField', {n: Number(parts[3]) + 1})} · ${parts[4]?.toUpperCase() || ''}`;
    return `${t('level', {n: level?.id || Number(parts[1]) + 1})} · ${t(labels[parts[2]] || 'adminTabSettings')}${parts[3] ? ` · ${parts[3].toUpperCase()}` : ''}`;
  }
  if (parts[0] === 'chapters') return `${t('chapter', {n: Number(parts[1]) + 1})} · ${t(parts[2] === 'title' ? 'adminTitleField' : 'adminDescriptionField')}${parts[3] ? ` · ${parts[3].toUpperCase()}` : ''}`;
  return t('adminCampaignTree');
}

function ensureWorkspace() {
  const level = selectedLevel();
  if (!level || state.workspaceLevelId === level.id) return;
  state.workspaceLevelId = level.id;
  state.workspace = createAdminWorkspace(level);
  state.preview = null;
}

function selectItem(value) {
  state.selection = value;
  state.tab = value.startsWith('chapter:') ? 'content' : state.tab;
  state.workspace = null;
  state.workspaceLevelId = null;
  state.preview = null;
  ensureWorkspace();
  render();
}

function bindWorkspaceState() {
  const level = selectedLevel();
  if (!level || !state.workspace) return;
  level.starter = cloneCampaign(state.workspace.history.value);
  state.preview = null;
  state.draftVersion++;
  persistDraft();
  updateDraftStatus();
}

function mutateWorkspace(change) {
  if (!state.workspace) return;
  const next = cloneCampaign(state.workspace.history.value);
  change(next);
  state.workspace.history.commit(next);
  state.workspace.pending = null;
  state.workspace.simulation = 'stopped';
  state.workspace.result = null;
  bindWorkspaceState();
  render();
}

function syncWorkspace() {
  bindWorkspaceState();
  render();
}

function updateDraftStatus() {
  const status = root.querySelector('#admin-draft-status');
  if (!status) return;
  status.classList.toggle('dirty', Boolean(isDirty()));
  status.textContent = isDirty() ? t(state.draftStored ? 'adminUnsaved' : 'adminNotSaved') : t('adminSaved');
}

function persistDraft() {
  if (!state.content || !state.user?.userId) return;
  if (!state.advancedDirty) {
    state.advancedText = JSON.stringify(state.content, null, 2);
    const advancedEditor = root.querySelector('#admin-campaign-json');
    if (advancedEditor) advancedEditor.value = state.advancedText;
  }
  if (state.staleDraft && state.staleDraft.baseRevision !== state.draftBaseRevision) {
    state.draftStored = false;
    return;
  }
  state.draftStored = writeAdminDraft(state.user.userId, state.draftBaseRevision, state.content);
  if (state.staleDraft && state.draftStored) state.staleDraft.content = cloneCampaign(state.content);
}

function updateLocalizedField(event) {
  const item = selectedItem();
  if (!item) return;
  setLocalizedField(item, event.currentTarget.dataset.adminField, event.currentTarget.dataset.language, event.currentTarget.value);
  state.draftVersion++;
  state.preview = null;
  persistDraft(); updateDraftStatus();
  const heading = root.querySelector('#admin-selected-name');
  if (heading) heading.textContent = `${t(selectedLevel() ? 'level' : 'chapter', {n: item.id})} · ${item.title[getLanguage()] || ''}`;
}

function updateHint(event) {
  const level = selectedLevel();
  const hint = level?.hints[Number(event.currentTarget.dataset.adminHint)];
  if (!hint) return;
  hint[state.editingLanguage] = event.currentTarget.value;
  state.draftVersion++;
  state.preview = null;
  persistDraft(); updateDraftStatus();
}

function updateLevelSetting(event) {
  const level = selectedLevel();
  if (!level) return;
  const {levelSetting} = event.currentTarget.dataset;
  if (levelSetting === 'prerequisites') level.prerequisites = parseNumberList(event.currentTarget.value);
  else if (levelSetting === 'difficulty' || levelSetting === 'xpReward') level[levelSetting] = Number(event.currentTarget.value);
  else level[levelSetting] = event.currentTarget.value;
  changedLevel();
}

function toggleAvailableComponent(event) {
  const level = selectedLevel();
  if (!level) return;
  const type = event.currentTarget.dataset.availableComponent;
  if (event.currentTarget.checked && !level.availableComponents.includes(type)) level.availableComponents.push(type);
  if (!event.currentTarget.checked) level.availableComponents = level.availableComponents.filter(item => item !== type);
  changedLevel();
}

function updateRequiredComponent(event) {
  const level = selectedLevel();
  if (!level) return;
  const type = event.currentTarget.dataset.requiredCount;
  const count = Math.max(0, Math.min(150, Number(event.currentTarget.value) || 0));
  level.requiredComponents ||= {};
  if (count) {
    level.requiredComponents[type] = count;
    if (!level.availableComponents.includes(type)) level.availableComponents.push(type);
  } else delete level.requiredComponents[type];
  changedLevel();
}

function updateRuleKind(event) {
  const level = selectedLevel();
  if (!level) return;
  const index = Number(event.currentTarget.dataset.ruleKind);
  const kind = event.currentTarget.value;
  const defaults = {powered: {kind, count: 1}, componentCount: {kind, count: 1}, sourceCurrent: {kind, value: 0, tolerance: 0}, equivalentResistance: {kind, value: 0, tolerance: 0}, branchCurrent: {kind, componentId: '', value: 0, tolerance: 0}, voltage: {kind, componentId: '', value: 0, tolerance: 0}, series: {kind, componentIds: []}, parallel: {kind, componentIds: []}, parameter: {kind, componentId: '', param: '', value: 0}, power: {kind, value: 0, tolerance: 0}, meterPlacement: {kind, componentId: '', targetComponentId: '', mode: 'current'}, meterInRange: {kind, componentId: ''}, protectionTrip: {kind, componentId: ''}, protectionState: {kind, componentId: '', tripped: true}, warningPresent: {kind, code: '', componentId: ''}, terminalConnection: {kind, from: '', to: ''}, switchControl: {kind, componentId: '', targetComponentId: ''}, homeMission: {kind, mission: 1}};
  level.validationRules[index] = defaults[kind];
  changedLevel(true);
}

function updateRuleField(event) {
  const level = selectedLevel();
  if (!level) return;
  const index = Number(event.currentTarget.dataset.ruleIndex);
  const key = event.currentTarget.dataset.ruleField;
  let value;
  if (key === 'componentIds') value = [...event.currentTarget.selectedOptions].map(option => option.value);
  else if (event.currentTarget.tagName === 'SELECT' && event.currentTarget.value === 'true') value = true;
  else if (event.currentTarget.tagName === 'SELECT' && event.currentTarget.value === 'false') value = false;
  else if (['count', 'minCurrent', 'maxCurrent', 'value', 'tolerance', 'mission'].includes(key) && event.currentTarget.value !== '') value = Number(event.currentTarget.value);
  else value = event.currentTarget.value;
  if (value === '') delete level.validationRules[index][key];
  else level.validationRules[index][key] = value;
  changedLevel();
}

function addRule() {
  const level = selectedLevel();
  const kind = root.querySelector('#admin-new-rule-kind')?.value || 'powered';
  if (!level || level.validationRules.length >= 30) return;
  root.querySelector(`[data-rule-kind="0"]`)?.blur();
  const event = {currentTarget: {dataset: {ruleKind: String(level.validationRules.length)}, value: kind}};
  updateRuleKind(event);
}

function removeRule(event) {
  const level = selectedLevel();
  const index = Number(event.currentTarget.dataset.ruleRemove);
  if (!level || level.validationRules.length <= 1) return;
  level.validationRules.splice(index, 1);
  changedLevel(true);
}

function updateCalculationField(event) {
  const level = selectedLevel();
  if (!level) return;
  const {calculationField, language} = event.currentTarget.dataset;
  const value = ['answer', 'tolerance'].includes(calculationField) ? Number(event.currentTarget.value) : event.currentTarget.value;
  if (calculationField === 'prompt') {
    level.calculation.prompt ||= {de: '', en: '', ru: ''};
    level.calculation.prompt[language] = value;
  } else level.calculation[calculationField] = value;
  changedLevel();
}

function changedLevel(rebuild = false) {
  state.draftVersion++;
  state.preview = null;
  persistDraft(); updateDraftStatus();
  if (rebuild) render();
}

function filterSidebar(event) {
  state.search = event.currentTarget.value.trim().toLowerCase();
  root.querySelectorAll('[data-level-search]').forEach(button => { button.hidden = Boolean(state.search) && !button.dataset.levelSearch.includes(state.search); });
  root.querySelectorAll('.admin-chapter').forEach(chapter => { if (state.search && chapter.querySelector('[data-level-search]:not([hidden])')) chapter.open = true; });
}

function resetStarter() {
  const level = selectedLevel();
  if (!level || !confirm(t('adminResetStarterConfirm'))) return;
  state.workspace = createAdminWorkspace(level);
  state.workspaceLevelId = level.id;
  bindWorkspaceState();
  render();
}

async function runPreview() {
  const level = selectedLevel();
  if (!level || !state.workspace) return;
  const version = state.draftVersion;
  state.busyPreview = true; state.preview = null; render();
  try {
    const circuit = cloneCampaign(state.workspace.history.value);
    const activityType = state.previewActivityType;
    const challenge = activityType === 'repair' ? createRepairChallenge(level, circuit).circuit : null;
    const answer = activityType === 'calculate' ? parseLocalizedNumber(state.previewAnswer) : null;
    const result = await request('/api/admin/campaign/preview', {method: 'POST', body: JSON.stringify({content: state.content, levelId: level.id, circuit, home: circuit.home || null, activityType, activityAnswer: answer, challenge, baseline: activityType === 'repair' ? circuit : null})});
    if (version === state.draftVersion && selectedLevel()?.id === level.id) state.preview = {levelId: level.id, result};
  } catch (error) {
    if (version === state.draftVersion && selectedLevel()?.id === level.id) state.preview = {levelId: level.id, error: error.status === 403 ? 'adminDenied' : 'adminPreviewUnavailable'};
  } finally {
    state.busyPreview = false;
    render();
  }
}

function previewFailureLabel(code) {
  const key = `validation_${code}`;
  return t(key) === key ? t('adminPreviewFailureGeneric') : t(key);
}

function importCampaign(event) {
  void (async () => {
    try {
      if (state.staleDraft && !confirm(t('adminDiscardDraft'))) { event.target.value = ''; return; }
      const file = event.target.files?.[0];
      if (!file || file.size > 2_000_000) throw new Error('invalid');
      const imported = JSON.parse(await file.text());
      if (!validateCampaignImport(imported)) throw new Error('invalid');
      state.content = imported;
      state.selection = 'level:1'; state.tab = 'content'; state.workspace = null; state.workspaceLevelId = null;
      state.draftBaseRevision = state.revision;
      state.advancedText = JSON.stringify(imported, null, 2);
      state.advancedDirty = false;
      state.message = null; state.staleDraft = null; state.fieldErrors = [];
      ensureWorkspace(); persistDraft();
    } catch { state.message = 'adminInvalidJson'; }
    render();
  })();
}

function applyAdvancedJson() {
  try {
    if (state.staleDraft && !confirm(t('adminDiscardDraft'))) return;
    const imported = JSON.parse(state.advancedText);
    if (!validateCampaignImport(imported)) throw new Error('invalid');
    state.content = imported; state.workspace = null; state.workspaceLevelId = null; state.staleDraft = null;
    state.draftBaseRevision = state.revision;
    if (!selectedLevel()) state.selection = 'level:1';
    state.advancedText = JSON.stringify(imported, null, 2); state.advancedDirty = false;
    ensureWorkspace(); state.message = null; state.fieldErrors = [];
    persistDraft(); render();
  } catch { state.message = 'adminInvalidJson'; render(); }
}

function exportStaleDraft() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state.staleDraft.content, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a'); link.href = url; link.download = 'campaign-stale-draft.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindStaleDraftActions() {
  root.querySelector('[data-admin="stale-export"]')?.addEventListener('click', exportStaleDraft);
  root.querySelector('[data-admin="stale-discard"]')?.addEventListener('click', () => { clearAdminDraft(state.user?.userId); state.staleDraft = null; state.draftStored = true; state.message = null; void loadCampaign(); });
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
    state.draftBaseRevision = state.revision;
    state.published = response.content ? cloneCampaign(response.content) : null;
    state.content = response.content ? cloneCampaign(response.content) : null;
    state.staleDraft = null;
    state.draftStored = true;
    const saved = readAdminDraft(state.user?.userId);
    if (saved && JSON.stringify(saved.content) !== JSON.stringify(state.published)) {
      if (saved.baseRevision === state.revision) state.content = cloneCampaign(saved.content);
      else state.staleDraft = saved;
    }
    state.selection = state.content ? 'level:1' : state.selection;
    state.workspace = null; state.workspaceLevelId = null;
    state.advancedText = state.content ? JSON.stringify(state.content, null, 2) : '';
    state.advancedDirty = false;
    ensureWorkspace();
    if (state.staleDraft) state.message = 'adminStaleDraftNotice';
    else state.message = null;
  } catch (error) {
    state.message = error.status === 403 ? 'adminDenied' : 'adminLoadError';
  } finally {
    state.busy = false;
    render();
  }
}

function reloadCampaign() {
  if (isDirty() && !confirm(t('adminDiscardDraft'))) return;
  clearAdminDraft(state.user?.userId);
  state.staleDraft = null;
  void loadCampaign();
}

async function publish() {
  if (state.fieldErrors.length || !state.content) return;
  state.busy = true;
  state.message = null;
  render();
  try {
    const response = await request('/api/admin/campaign', {
      method: 'PUT',
      body: JSON.stringify({expectedRevision: state.revision, content: state.content}),
    });
    state.revision = response.revision;
    state.draftBaseRevision = state.revision;
    state.content = cloneCampaign(response.content);
    state.published = cloneCampaign(response.content);
    state.advancedText = JSON.stringify(response.content, null, 2);
    state.advancedDirty = false;
    state.staleDraft = null;
    clearAdminDraft(state.user?.userId);
    state.workspace = null; state.workspaceLevelId = null; ensureWorkspace();
    state.message = 'adminPublished';
    state.confirmOpen = false;
  } catch (error) {
    state.message = error.status === 409 ? 'adminRevisionConflict' : error.status === 403 ? 'adminDenied' : error.status === 400 ? 'adminInvalidJson' : 'adminLoadError';
    if (error.status === 409) {
      const stale = {baseRevision: state.revision, content: cloneCampaign(state.content), currentRevision: null};
      try {
        const latest = await request('/api/admin/campaign');
        state.revision = latest.revision || state.revision;
        state.published = latest.content ? cloneCampaign(latest.content) : state.published;
        stale.currentRevision = latest.revision;
      } catch { /* Keep the local copy and its original revision for export. */ }
      state.staleDraft = stale;
    }
    state.confirmOpen = false;
  } finally {
    state.busy = false;
    render();
  }
}

function addHint() {
  const level = selectedLevel();
  if (!level || level.hints.length >= 10) return;
  level.hints.push({de: '', en: '', ru: ''});
  changedLevel(true);
}

function removeHint(event) {
  const level = selectedLevel();
  if (!level || level.hints.length <= 1) return;
  level.hints.splice(Number(event.currentTarget.dataset.hintIndex), 1);
  changedLevel(true);
}

function addCalculation() {
  const level = selectedLevel();
  if (!level) return;
  level.calculation = {prompt: {de: '', en: '', ru: ''}, quantity: '', unit: '', answer: 0, tolerance: 0};
  changedLevel(true);
}

function hasLevelErrors(level) {
  const missingLocalization = ['title', 'description', 'instructions', 'objectives'].some(field => ['de', 'en', 'ru'].some(language => !level[field]?.[language]?.trim()))
    || level.hints.some(hint => ['de', 'en', 'ru'].some(language => !hint[language]?.trim()));
  const starterIds = new Set((level.starter?.components || []).map(component => component.id));
  const missingReference = level.validationRules?.some(rule => [rule.componentId, rule.targetComponentId, ...(Array.isArray(rule.componentIds) ? rule.componentIds : [])].some(id => id && !starterIds.has(id)));
  return missingLocalization || missingReference;
}

function exportCampaign() {
  if (!state.content) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(state.content, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'campaign.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function beforeLeave(event) {
  if (isDirty()) { event.preventDefault(); event.returnValue = ''; }
}

setLanguage(getLanguage());
render();
window.addEventListener('beforeunload', beforeLeave);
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