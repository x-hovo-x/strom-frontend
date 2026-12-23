import './game.css';
import {attachVerificationEmail, getStoredUser, getToken, login, logout, register, request, resendVerification, verifyEmail} from '../api.js';
import {solveCircuit} from '../physics/solver.js';
import {canAccessFreePlay, canAccessMission} from './access.js';
import {accountMenuHtml, bindAccountMenu, disposeAccountMenu} from './account-menu.js';
import {CHAPTERS, CURRICULUM_REFERENCES, isUnlocked, LEVELS} from './campaign.js';
import {loadCampaignContent} from './content.js';
import {componentByType, COMPONENTS, createComponent} from './catalog.js';
import {designMode, designPayload, mergeDesigns, readDesign} from './designs.js';
import {bindEditor, disposeEditorInteractions, inspectorHtml, libraryHtml, workspaceHtml} from './editor.js';
import {createHome, upgradeHome} from './home.js';
import {bindHome, homeHtml} from './home-view.js';
import {bindExperiments, disposeExperiments, experimentsHtml} from './experiments-view.js';
import {createExperiment, EXPERIMENTS, setExperimentRunning} from '../physics/experiments.js';
import {guideForLevel, learningGuideHtml} from './learning-view.js';
import {activityFor, createRepairChallenge, MISSION_ACTIVITY_TYPES} from './mission-activities.js';
import {renderCalculationHelp} from './calculation-help.js';
import {escapeHtml as e, getLanguage, LANGUAGES, localized, number, parseLocalizedNumber, setLanguage, t} from './locales.js';
import {progressViewHtml} from './progress-view.js';
import {simulationViewHtml} from './simulation-view.js';
import {
  accountKey,
  clone,
  createHistory,
  loadProgress,
  mergeProgressEntry,
  progressSummary,
  reconcileProgressSnapshot,
  recordAttempt,
  validCircuit,
  validHome,
  writeStorage
} from './state.js';

const root = document.querySelector('#app');
let modalReturnFocus = null;
let modalReturnSelection = null;
const starter = () => ({ components: [createComponent('battery', 'battery', 240, 280), createComponent('bulb', 'bulb', 650, 280)], wires: [], home: createHome() });
const experimentStates = Object.fromEntries(EXPERIMENTS.map(({ id }) => [id, createExperiment(id)]));
const state = {
  user: getStoredUser(), screen: 'campaign', level: null, chapter: 1, campaignLoading: true, campaignError: false,
  history: createHistory(starter()), viewport: { x: 0, y: 0, width: 1000, height: 620 },
  selected: null, selectedKind: null, pending: null, simulation: 'stopped', result: null,
  hintsUsed: 0, answer: '', calculationSubmitted: false, predictionNotice: null, startedAt: Date.now(), completion: null, notice: null, learningGuide: null,
  activityStage: 'connect', activityEvidence: {}, activityWorks: {}, activityAnswer: '', activityHints: {connect: 0, repair: 0, calculate: 0}, activityNotice: null,
  modal: null, authTab: 'login', authError: null, authNotice: null, pendingUsername: '', pendingEmail: '', verificationEmailSent: false,
  busy: false, online: false, savedId: null,
  experiments: experimentStates, experimentKind: 'capacitor', experimentReturnScreen: 'campaign',
};
let campaign = [];
let progress = loadProgress(state.user);
let syncing = null;
let syncAgain = false;
let languageRevision = 0;
let designRevision = 0;
let validationRevision = 0;
const pendingChanges = () => progress.pending.length + progress.deletedCircuits.length
  + progress.circuits.filter(item => item.dirty || item.id.startsWith('local_')).length + Number(!!progress.languagePending);
const syncLabel = () => syncing === progress ? 'syncing' : pendingChanges() ? 'syncPending' : state.online ? 'synced' : 'offline';
const draftId = () => state.level ? `level_${state.level.id}` : state.screen === 'home' ? 'home' : 'lab';
const persist = () => { if (!writeStorage(accountKey(state.user), progress)) state.notice = 'storageError'; };
const isHome = () => state.screen === 'home' || state.level?.kind === 'home' || state.level?.chapterId === 10;
const listText = value => Array.isArray(value) ? value.map(localized) : Array.isArray(value?.[getLanguage()]) ? value[getLanguage()] : value ? [localized(value)] : [];
const curriculumBand = level => `<span class="curriculum-badge ${e(level.curriculumBand || 'core')}">${t(`curriculumBand_${level.curriculumBand || 'core'}`)}</span>`;
const curriculumLinksHtml = (ids = CURRICULUM_REFERENCES.map(reference => reference.id)) => `<div class="curriculum-links">${CURRICULUM_REFERENCES.filter(reference => ids.includes(reference.id)).map(reference => `<a href="${e(reference.url)}" target="_blank" rel="noopener noreferrer">${e(localized(reference.title))} ↗</a>`).join('')}</div>`;

function focusIdentity(element = document.activeElement) {
  if (!element || element === document.body) return null;
  return {
    id: element.id || null,
    editorFocus: element.dataset?.editorFocus || null,
    uiFocus: element.dataset?.uiFocus || null,
    modalFocus: element.dataset?.modalFocus || null,
    action: element.dataset?.action || null,
    nav: element.dataset?.nav || null,
    form: element.form?.dataset.formKey || element.form?.id || null,
    name: element.name || null,
    dataAttributes: [...(element.attributes || [])]
      .filter(attribute => attribute.name.startsWith('data-'))
      .map(attribute => ({name: attribute.name, value: attribute.value})),
  };
}

function findFocusTarget(identity) {
  if (!identity) return null;
  if (identity.id) {
    const target = document.getElementById(identity.id);
    if (target && root.contains(target)) return target;
  }
  if (identity.name) {
    const forms = [...root.querySelectorAll('form')].filter(form => !identity.form
      || (form.dataset.formKey || form.id) === identity.form);
    for (const form of forms) {
      const target = form.elements.namedItem(identity.name);
      if (typeof target?.focus === 'function') return target;
    }
    if (!identity.form) {
      const target = [...root.querySelectorAll('[name]')].find(item => item.name === identity.name);
      if (target) return target;
    }
  }
  for (const [attribute, value] of [['editorFocus', identity.editorFocus], ['uiFocus', identity.uiFocus], ['modalFocus', identity.modalFocus], ['action', identity.action], ['nav', identity.nav]]) {
    if (!value) continue;
    const target = [...root.querySelectorAll(`[data-${attribute.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}]`)]
      .find(item => item.dataset[attribute] === value);
    if (target) return target;
  }
  for (const attribute of identity.dataAttributes || []) {
    const target = [...root.querySelectorAll(`[${attribute.name}]`)].find(item => item.getAttribute(attribute.name) === attribute.value);
    if (target) return target;
  }
  return null;
}

function restoreSelection(target, selection) {
  if (selection && typeof target?.setSelectionRange === 'function') {
    try { target.setSelectionRange(selection.start, selection.end, selection.direction); } catch { /* Unsupported input types have no selection. */ }
  }
}

function firstGuide(level) {
  const seen = Array.isArray(progress.learningGuides) ? progress.learningGuides : [];
  const contextual = guideForLevel(level);
  if (contextual && !seen.includes(contextual)) return contextual;
  if (!seen.includes('wiring')) return 'wiring';
  return null;
}

function saveDraft() {
  if (!['editor', 'home'].includes(state.screen)) return;
  progress.drafts ||= {};
  if (state.level?.activities) state.activityWorks[state.activityStage] = clone(state.history.value);
  progress.drafts[draftId()] = { circuit: clone(state.history.value), hintsUsed: state.hintsUsed, answer: state.answer,
    calculationSubmitted: state.calculationSubmitted, savedId: state.savedId, activityStage: state.activityStage,
    activityEvidence: clone(state.activityEvidence), activityWorks: clone(state.activityWorks),
    activityAnswer: state.activityAnswer, activityHints: clone(state.activityHints) };
  if (isHome()) progress.drafts.home = progress.drafts[draftId()];
  persist();
}

function openWorkspace(level = null, home = false) {
  saveDraft();
  if ((!level && !canAccessFreePlay(state.user)) || (level && !canAccessMission(state.user, level.id))) {
    promptRegistration(level ? 'guestLimit' : 'freePlayAccountRequired');
    return false;
  }
  state.level = level;
  state.screen = home || level?.kind === 'home' || level?.chapterId === 10 ? 'home' : 'editor';
  state.learningGuide = state.screen === 'editor' ? firstGuide(level) : null;
  const draft = progress.drafts?.[draftId()];
  const initial = level?.starter ? clone(level.starter) : home ? { components: [], wires: [] } : starter();
  const previousHome = !level ? progress.drafts?.home?.circuit?.home : initial.home;
  initial.home = validHome(previousHome) ? upgradeHome(previousHome) : createHome();
  state.activityEvidence = level?.activities && draft?.activityEvidence && typeof draft.activityEvidence === 'object' ? clone(draft.activityEvidence) : {};
  state.activityWorks = level?.activities && draft?.activityWorks && typeof draft.activityWorks === 'object' ? clone(draft.activityWorks) : {};
  state.activityStage = MISSION_ACTIVITY_TYPES.includes(draft?.activityStage) ? draft.activityStage : 'connect';
  let recoveredRepairChallenge = false;
  if (level?.activities && state.activityEvidence.connect?.solution && !state.activityEvidence.repair?.challenge) {
    try {
      const challenge = createRepairChallenge(level, state.activityEvidence.connect.solution);
      state.activityEvidence.repair = {...state.activityEvidence.repair, type: 'repair', challenge: challenge.circuit,
        faultKey: state.activityEvidence.repair?.faultKey || challenge.key};
      recoveredRepairChallenge = true;
    }
    catch { if (state.activityStage === 'repair') state.activityStage = 'connect'; }
  }
  if (state.activityStage === 'repair' && !state.activityWorks.repair && state.activityEvidence.repair?.challenge) {
    state.activityWorks.repair = clone(state.activityEvidence.repair.challenge);
  }
  state.activityAnswer = String(draft?.activityAnswer ?? '');
  state.activityHints = Object.fromEntries(MISSION_ACTIVITY_TYPES.map(type => [type, Math.max(0, Math.min(3, Number(draft?.activityHints?.[type]) || 0))]));
  const restored = state.activityWorks[state.activityStage] || draft?.circuit;
  const restoredHome = restored?.home && validHome(restored.home) ? upgradeHome(restored.home) : null;
  state.history.replace(validCircuit(restored, COMPONENTS) && restoredHome ? {...restored, home: restoredHome} : initial);
  if (recoveredRepairChallenge) {
    progress.drafts[draftId()] = {...draft, activityEvidence: clone(state.activityEvidence)};
    persist();
  }
  state.savedId = progress.circuits.some(item => item.id === draft?.savedId) ? draft.savedId : null;
  state.hintsUsed = Math.min(level?.hints.length || 0, Math.max(0, Number(draft?.hintsUsed) || 0));
  state.answer = String(draft?.answer ?? '');
  state.calculationSubmitted = Boolean(level?.calculation && draft?.calculationSubmitted);
  state.activityNotice = null;
  state.predictionNotice = null;
  state.pending = null; state.reconnecting = null; state.selected = null; state.selectedKind = null; state.completion = null; state.notice = null;
  state.simulation = 'stopped'; state.result = null; state.startedAt = Date.now();
  state.viewport = { x: 0, y: 0, width: 1000, height: 620 };
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
  return true;
}

function navigate(screen) {
  if (['laboratory', 'home', 'experiments'].includes(screen) && !canAccessFreePlay(state.user)) {
    promptRegistration('freePlayAccountRequired');
    return;
  }
  if (screen === 'experiments') { openExperiments(); return; }
  if (state.screen === 'experiments') pauseActiveExperiment();
  if (screen === 'laboratory') { openWorkspace(); return; }
  if (screen === 'home') { openWorkspace(null, true); return; }
  saveDraft(); state.screen = screen; state.level = null; state.notice = null; render();
}

function pauseActiveExperiment() {
  const model = state.experiments[state.experimentKind];
  if (model?.running) state.experiments[state.experimentKind] = setExperimentRunning(model, false);
}

function openExperiments(kind = null) {
  if (!canAccessFreePlay(state.user)) {
    promptRegistration('freePlayAccountRequired');
    return;
  }
  if (state.screen !== 'experiments') {
    saveDraft();
    state.experimentReturnScreen = state.screen;
  }
  if (EXPERIMENTS.some(item => item.id === kind)) {
    pauseActiveExperiment();
    state.experimentKind = kind;
  }
  state.modal = null;
  state.screen = 'experiments';
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function promptRegistration(notice = 'guestLimit') {
  saveDraft();
  const legacyUnverifiedAccount = state.user && state.user.emailVerified !== true;
  modalReturnFocus = focusIdentity();
  state.modal = 'auth';
  state.authTab = legacyUnverifiedAccount ? 'verification' : 'register';
  state.authError = null;
  state.authNotice = legacyUnverifiedAccount ? 'verificationRequired' : notice;
  if (legacyUnverifiedAccount) {
    state.pendingUsername = state.user.username || '';
    state.pendingEmail = state.user.email || '';
  }
  render();
}

function promptSignIn(notice = 'sessionExpired') {
  saveDraft();
  modalReturnFocus = focusIdentity();
  state.modal = 'auth';
  state.authTab = 'login';
  state.authError = null;
  state.authNotice = notice;
  state.pendingUsername = state.user?.username || '';
  render();
}

function returnFromExperiments() {
  pauseActiveExperiment();
  state.screen = state.experimentReturnScreen || 'campaign';
  state.notice = null;
  render();
}

function changed() {
  validationRevision++;
  state.completion = null;
  state.activityNotice = null;
  if (state.level?.activities) {
    const index = MISSION_ACTIVITY_TYPES.indexOf(state.activityStage);
    const repairChallenge = state.activityStage === 'repair' ? state.activityEvidence.repair : null;
    for (const type of MISSION_ACTIVITY_TYPES.slice(index)) delete state.activityEvidence[type];
    delete state.activityEvidence.submissionId;
    if (state.activityStage === 'connect') {
      delete state.activityEvidence.repair;
      delete state.activityEvidence.calculate;
    } else if (state.activityStage === 'repair') {
      state.activityEvidence.repair = repairChallenge?.challenge
        ? {type: 'repair', challenge: repairChallenge.challenge, faultKey: repairChallenge.faultKey} : undefined;
      delete state.activityEvidence.calculate;
    }
    state.activityWorks[state.activityStage] = clone(state.history.value);
  }
  state.reconnecting = null;
  if (state.simulation === 'running') state.result = solveCircuit(state.history.value);
  else { state.result = null; state.simulation = 'stopped'; }
  saveDraft();
}

function mutate(change) {
  const next = clone(state.history.value);
  change(next);
  state.history.commit(next);
  reconcileEditorState();
  changed(); render();
}

function reconcileEditorState() {
  const circuit = state.history.value;
  const selectionExists = state.selectedKind === 'component'
    ? circuit.components.some(item => item.id === state.selected)
    : state.selectedKind === 'wire' && circuit.wires.some(item => item.id === state.selected);
  if (!selectionExists) { state.selected = null; state.selectedKind = null; }
  if (state.pending) {
    const [id, terminal] = state.pending.split(':');
    const component = circuit.components.find(item => item.id === id);
    if (!componentByType(component?.type)?.terminals.includes(terminal)) state.pending = null;
  }
}

function headerHtml() {
  const summary = progressSummary(progress);
  return `<header class="topbar"><a class="brand" href="#" data-nav="campaign"><span class="brand-mark">ϟ</span><span>${t('brand')}<small>${t('tagline')}</small></span></a><nav aria-label="${t('campaign')}">${[['campaign', '◈'], ['laboratory', '⚗'], ['home', '⌂'], ['experiments', '⚙'], ['progress', '☆']].map(([key, icon]) => `<button data-nav="${key}" class="nav-link ${(state.screen === key || (key === 'laboratory' && state.screen === 'editor' && !state.level)) ? 'active' : ''}"><span>${icon}</span>${t(key)}</button>`).join('')}</nav><div class="header-tools"><span class="star-counter">★ ${summary.stars}</span>${state.user ? `<button class="icon-button sync-button" data-action="sync" ${syncing === progress ? 'disabled' : ''} title="${t(syncLabel())}" aria-label="${t('syncNow')}">↻${pendingChanges() ? `<small>${pendingChanges()}</small>` : ''}</button>` : ''}${state.user?.roles?.includes('ADMIN') ? `<a class="header-admin-link" href="/admin">${t('adminTitle')}</a>` : ''}<label class="language-label"><span class="sr-only">${t('language')}</span><select id="language">${LANGUAGES.map(language => `<option value="${language.code}" ${getLanguage() === language.code ? 'selected' : ''}>${language.label}</option>`).join('')}</select></label>${accountMenuHtml(state.user)}</div></header>`;
}

function heroArt() {
  return `<svg class="hero-art" viewBox="0 0 540 330" aria-hidden="true"><defs><linearGradient id="art-bg" x2="1" y2="1"><stop stop-color="#d4f1ed"/><stop offset="1" stop-color="#e4e6fb"/></linearGradient><filter id="art-shadow"><feDropShadow dx="0" dy="12" stdDeviation="8" flood-color="#607c8b" flood-opacity=".15"/></filter></defs><ellipse cx="292" cy="282" rx="199" ry="25" fill="#d5e5e9"/><circle cx="300" cy="150" r="140" fill="url(#art-bg)"/><g filter="url(#art-shadow)"><path d="m155 150 136-104 143 104v123H155z" fill="#fff"/><path d="m137 150 154-120 162 120-17 19L291 60 154 169z" fill="#5268bd"/><path d="m305 84 78 58v130h-78z" fill="#edf2f8"/><rect x="183" y="171" width="64" height="58" rx="7" fill="#ffe69a"/><path d="M215 174v51m-28-25h56" stroke="#e8b650" stroke-width="5"/><rect x="336" y="169" width="43" height="100" rx="7" fill="#8eb9b4"/><circle cx="369" cy="223" r="3" fill="#fff"/><path d="m247 95 39-30 72 54-39 30z" fill="#273f7a" stroke="#fff" stroke-width="3"/><path d="m259 86 72 54m-58-65 72 54m-83-24 39-30m-21 45 39-30" stroke="#7c9bd7" stroke-width="2"/></g><path d="M105 250V132q0-24 24-24h42m233 109h56q19 0 19-19v-54" fill="none" stroke="#e8aa3b" stroke-width="5" stroke-dasharray="9 6"/><g transform="translate(100 94)"><rect x="-38" y="-29" width="76" height="104" rx="17" fill="#fff"/><rect x="-11" y="-37" width="22" height="10" rx="3" fill="#93a8bc"/><path d="m5-7-21 35H1l-5 24 24-38H4z" fill="#e9b33f"/></g><g transform="translate(461 98)"><circle r="35" fill="#ffedb5"/><path d="M-16-2a16 16 0 1 1 30 7l-6 10H-9z" fill="#ffd46a" stroke="#b58529" stroke-width="3"/><path d="M-9 22H8m-14 6H5" stroke="#b58529" stroke-width="4" stroke-linecap="round"/></g><circle cx="170" cy="48" r="8" fill="#e6ae51"/><circle cx="470" cy="252" r="10" fill="#90c5bc"/><path d="M52 202h16m-8-8v16M390 34h14m-7-7v14" stroke="#9caade" stroke-width="3" stroke-linecap="round"/></svg>`;
}

function campaignHtml() {
  if (state.campaignLoading) return `<section class="campaign-state" role="status"><p>${t('campaignLoading')}</p></section>`;
  if (!campaign.length) return `<section class="campaign-state" role="alert"><p>${t('campaignUnavailable')}</p><button class="primary" data-action="retry-campaign">${t('retry')}</button></section>`;
  const summary = progressSummary(progress);
  const incomplete = level => !progress.levels.some(entry => entry.levelId === level.id && entry.completed);
  const next = campaign.find(level => !level.optionalPractice && incomplete(level) && isUnlocked(level, progress.levels))
    || campaign.find(level => incomplete(level) && isUnlocked(level, progress.levels)) || campaign[99];
  const chapter = CHAPTERS.find(item => item.id === state.chapter) || CHAPTERS[0];
  return `<section class="hero"><div class="hero-copy"><span class="eyebrow">${t('heroEyebrow')}</span><h1>${t('heroTitle')}</h1><p>${t('heroBody')}</p><div class="button-row"><button class="primary large" data-level="${next.id}">${t('continue')} <span>→</span></button><button class="text-button" data-nav="laboratory">${t('explore')} ↗</button></div><div class="hero-meta"><span>◉ ${t('chapters')}</span><span>✦ ${summary.xp} XP</span></div></div>${heroArt()}</section><section class="journey"><div class="section-title"><div><span class="eyebrow">${t('campaign')}</span><h2>${t('chapters')}</h2></div><span class="progress-pill">${summary.completed} / 100 ${t('complete')}</span></div><div class="chapter-tabs" role="tablist" aria-label="${t('chapters')}">${CHAPTERS.map(item => `<button id="chapter-tab-${item.id}" role="tab" aria-controls="chapter-panel" aria-selected="${item.id === state.chapter}" tabindex="${item.id === state.chapter ? 0 : -1}" data-ui-focus="chapter-${item.id}" data-chapter="${item.id}" class="chapter-tab ${item.id === state.chapter ? 'active' : ''}"><span>${String(item.id).padStart(2, '0')}</span>${e(localized(item.title || item.name))}</button>`).join('')}</div><div id="chapter-panel" role="tabpanel" aria-labelledby="chapter-tab-${state.chapter}" tabindex="0"><div class="chapter-heading"><div class="chapter-emblem">${['ϟ', 'V', 'Ω', '↔', '⑂', 'P', '♢', '◇', '↻', '⌂'][state.chapter - 1]}</div><div><span class="eyebrow">${t('chapter', { n: state.chapter })}</span><h3>${e(localized(chapter.title || chapter.name))}</h3>${chapter.description ? `<p>${e(localized(chapter.description))}</p>` : ''}</div></div><div class="level-grid">${campaign.filter(level => level.chapterId === state.chapter).map(level => {
    const entry = progress.levels.find(item => item.levelId === level.id && item.completed);
    const unlocked = isUnlocked(level, progress.levels);
    return `<button class="level-card ${entry ? 'level-complete' : ''} ${!unlocked ? 'level-locked' : ''}" data-level="${level.id}" ${!unlocked ? 'disabled' : ''} title="${e(unlocked ? localized(level.description) : t('locked', { n: level.id - 1 }))}"><div class="level-card-top"><span class="level-number">${String(level.id).padStart(2, '0')}</span><span class="level-status">${entry ? '✓' : unlocked ? '→' : '⌑'}</span></div>${curriculumBand(level)}${level.optionalPractice ? `<span class="optional-practice-badge">${t('optionalPractice')}</span>` : ''}<h4>${e(localized(level.title))}</h4><p>${e(localized(level.description))}</p><div class="level-card-bottom"><span class="level-stars">${'★'.repeat(entry?.stars || 0)}<span>${'☆'.repeat(3 - (entry?.stars || 0))}</span></span><small>${level.xpReward} XP</small></div></button>`;
  }).join('')}</div></div><aside class="curriculum-note">ⓘ ${t('curriculum')} ${curriculumLinksHtml()}</aside></section>`;
}

function missionHtml() {
  const level = state.level;
  if (!level) return '';
  if (level.activities) return missionActivitiesHtml(level);
  const revealedHints = level.hints.slice(0, state.hintsUsed);
  const experiment = level.id === 54 ? 'capacitor'
    : [59, 60, 85, 87, 89, 90].includes(level.id) ? 'storage'
      : level.id === 81 ? 'coil'
        : [82, 88].includes(level.id) ? 'motor'
          : [83, 84].includes(level.id) ? 'induction'
            : level.id === 86 ? 'transformer' : null;
  return `<section class="mission-panel">
    <div class="mission-info"><span class="eyebrow">${t('level', { n: level.id })} · ${t('objective')} ${curriculumBand(level)}</span><h1>${e(localized(level.title))}</h1><p>${e(localized(level.description))}</p><ul>${listText(level.instructions).map(line => `<li>${e(line)}</li>`).join('')}</ul><details><summary>${t('learning')}</summary><ul>${listText(level.learningObjectives || level.objectives).map(line => `<li>${e(line)}</li>`).join('')}</ul>${curriculumLinksHtml(level.curriculumReferences || [])}</details></div>
    ${level.calculation ? `<ol class="calculation-stages" aria-label="${t('calculationStages')}"><li class="${state.calculationSubmitted ? 'stage-complete' : 'stage-active'}">${t('stagePredict')}</li><li class="${state.calculationSubmitted ? 'stage-active' : ''}">${t('stageBuildMeasure')}</li></ol>` : ''}
    <div class="mission-actions">
      ${level.calculation ? `<div class="field calculation-field"><label for="calculation-answer">${e(localized(level.calculation.prompt) || t('calculation'))}</label><input id="calculation-answer" type="text" inputmode="decimal" autocomplete="off" aria-describedby="calculation-number-guidance" value="${e(state.answer)}"><small id="calculation-number-guidance">${t('calculationNumberGuidance')}</small><button type="button" class="prediction-confirm" data-action="submit-prediction">${t(state.calculationSubmitted ? 'predictionConfirmed' : 'confirmPrediction')}</button><small class="prediction-feedback ${state.predictionNotice === 'predictionCorrect' ? 'success' : ''}" role="status">${state.predictionNotice ? t(state.predictionNotice) : ''}</small></div>` : ''}
      <button class="primary" data-action="check" ${level.calculation && !state.calculationSubmitted ? 'disabled' : ''}>✓ ${t('check')}</button><button data-action="hint" ${state.hintsUsed >= level.hints.length ? 'disabled' : ''}>☀ ${t('hint')} <small>${state.hintsUsed} / ${level.hints.length}</small></button>${experiment ? `<button data-experiment="${experiment}">⚙ ${t('experimentTry')}</button>` : ''}
    </div>
    ${revealedHints.length ? `<ol class="hint-message" aria-label="${t('hint')}">${revealedHints.map(hint => `<li>${e(localized(hint))}</li>`).join('')}</ol>` : ''}
  </section>`;
}

function missionActivitiesHtml(level) {
  const stage = state.activityStage;
  const currentIndex = MISSION_ACTIVITY_TYPES.indexOf(stage);
  const current = activityFor(level, stage);
  const evidence = state.activityEvidence;
  const stageLabels = MISSION_ACTIVITY_TYPES.map((type, index) => {
    const done = Boolean(evidence[type]?.validated);
    const available = index <= currentIndex || done;
    return `<button type="button" class="mission-activity-tab ${stage === type ? 'active' : ''} ${done ? 'complete' : ''}" data-activity-stage="${type}" ${available ? '' : 'disabled'} aria-current="${stage === type ? 'step' : 'false'}"><span>${done ? '✓' : index + 1}</span>${t(`activity_${type}`)}</button>`;
  }).join('');
  const hints = (current?.hints || []).slice(0, state.activityHints[stage] || 0);
  const answer = stage === 'calculate' ? `<div class="field calculation-field"><label for="activity-answer">${t('activityAnswerLabel')} (${e(current.unit)})</label><input id="activity-answer" type="text" inputmode="decimal" autocomplete="off" value="${e(state.activityAnswer)}" aria-describedby="activity-calculation-question activity-calculation-help"><small id="activity-calculation-help">${t('calculationNumberGuidance')}</small></div>` : '';
  const formulaHelp = stage === 'calculate' && state.activityHints.calculate > 0 ? renderCalculationHelp(current, t) : '';
  const repairFault = stage === 'repair' ? `<p class="activity-fault-intro">${t('activityRepairIntro')} ${t(state.activityEvidence.repair?.faultKey || 'activityFault_wire')}</p>` : '';
  const notice = state.activityNotice ? `<p class="activity-notice ${state.activityNotice === 'activityComplete' ? 'success' : 'error'}" role="status">${t(state.activityNotice)}</p>` : '';
  return `<section class="mission-panel mission-panel-activities"><div class="mission-info"><span class="eyebrow">${t('level', {n: level.id})} · ${curriculumBand(level)}</span><h1>${e(localized(level.title))}</h1><p>${e(localized(level.description))}</p><details><summary>${t('learning')}</summary><p>${e(localized(level.objectives))}</p>${curriculumLinksHtml(level.curriculumReferences || [])}</details></div><section class="mission-activity-panel"><div class="activity-header"><span class="eyebrow">${t('missionActivities')}</span><span>${t('activityProgress', {current: currentIndex + 1})}</span></div><div class="mission-activity-tabs" role="list" aria-label="${t('missionActivities')}">${stageLabels}</div><div class="activity-instructions"><h2>${e(localized(current.title))}</h2><p ${stage === 'calculate' ? 'id="activity-calculation-question"' : ''}>${e(localized(stage === 'calculate' ? current.prompt : current.instructions))}</p>${repairFault}</div>${answer}<div class="mission-actions"><button class="primary" data-action="check">✓ ${t(stage === 'calculate' ? 'activity_calculate' : 'check')}</button><button data-action="activity-hint" ${state.activityHints[stage] >= current.hints.length ? 'disabled' : ''}>☀ ${t('hint')} <small>${state.activityHints[stage]} / ${current.hints.length}</small></button></div>${hints.length ? `<ol class="hint-message" aria-label="${t('hint')}">${hints.map(hint => `<li>${e(localized(hint))}</li>`).join('')}</ol>` : ''}${formulaHelp}${notice}</section></section>`;
}

function toolbarHtml() {
  return `<div class="editor-toolbar"><div class="button-row">${!isHome() ? `<button class="primary" data-action="start" ${state.level?.calculation && !state.calculationSubmitted ? 'disabled' : ''}>▶ ${t('start')}</button><button data-action="pause" ${state.simulation !== 'running' ? 'disabled' : ''}>Ⅱ ${t('pause')}</button><button data-action="stop">■ ${t('stop')}</button><button data-action="learning-guide" data-editor-focus="learning-guide-toggle">ⓘ ${t('showGuide')}</button><span class="toolbar-divider"></span>` : ''}<button data-action="undo" ${!state.history.canUndo ? 'disabled' : ''} title="${t('undo')} (Ctrl+Z)">↶ <span>${t('undo')}</span></button><button data-action="redo" ${!state.history.canRedo ? 'disabled' : ''} title="${t('redo')} (Ctrl+Shift+Z)">↷ <span>${t('redo')}</span></button></div><div class="button-row"><button data-action="reset">↻ ${t('reset')}</button><button data-action="save">↓ ${t('save')}</button><button data-action="load">↥ ${t('load')}</button><button data-action="export" title="${t('export')}">{ }</button><label class="file-button" title="${t('import')}">↑<span class="sr-only">${t('import')}</span><input id="import-file" type="file" accept="application/json,.json"></label></div></div>`;
}

function resultHtml() {
  const completion = state.completion;
  if (!completion) return '';
  const failures = (completion.failures || []).map(failure => {
    const params = failure.params || {};
    const component = state.history.value.components.find(item => item.id === params.componentId);
    const componentName = localized(componentByType(component?.type || params.type)?.name);
    const values = {
      ...params,
      value: number(params.value, 6), tolerance: number(params.tolerance ?? 0, 6),
      component: componentName || t(`device_${params.action || params.type}`),
      action: params.action ? t(`device_${params.action}`) : params.action,
      room: params.room ? t(params.room) : params.room,
      scenario: params.scenario ? t(`homeScenario_${params.scenario}`) : params.scenario,
      expected: params.expected ? t(params.expected) : params.expected,
      actual: params.actual ? t(params.actual) : params.actual,
    };
    const key = `validation_${failure.code}`;
    const message = t(key, values);
    return message === key ? '' : `<li>${e(message)}</li>`;
  }).join('');
  const efficiency = completion.efficiency;
  const efficiencyIssues = efficiency ? (efficiency.removableDevices?.length || 0) + (efficiency.unusedConnections?.length || 0)
    + (efficiency.redundantRules?.length || 0) + (efficiency.extraComponents || 0) : 0;
  const efficiencyFeedback = completion.complete ? `<div class="score-efficiency ${completion.efficient ? 'efficient' : 'needs-review'}"><strong>${t(completion.efficient ? 'scoreEfficient' : 'scoreEfficiencyReview')}</strong>${!completion.efficient ? `<ul>${state.level.kind === 'home' ? `${efficiency?.removableDevices?.length ? `<li>${t('scoreRemovableDevices', {count: efficiency.removableDevices.length})}</li>` : ''}${efficiency?.unusedConnections?.length ? `<li>${t('scoreUnusedConnections', {count: efficiency.unusedConnections.length})}</li>` : ''}${efficiency?.redundantRules?.length ? `<li>${t('scoreRedundantRules', {count: efficiency.redundantRules.length})}</li>` : ''}${efficiency?.limited ? `<li>${t('scoreEfficiencyLimited')}</li>` : ''}` : efficiencyIssues ? `<li>${t('scoreExtraComponents', {count: efficiency.extraComponents})}</li>` : ''}</ul>` : ''}${state.level.kind === 'home' ? `<p>${t('efficiencyScope')}</p>` : ''}</div>` : '';
  const completed = level => progress.levels.some(entry => entry.levelId === level.id && entry.completed);
  const nextRequired = campaign.find(level => level.id > state.level.id && !level.optionalPractice && !completed(level) && isUnlocked(level, progress.levels));
  return `<section class="result-banner ${completion.complete ? 'result-success' : ''}" role="status"><div><h2>${t(completion.complete ? 'success' : completion.calculationWrong ? 'calculationWrong' : 'tryAgain')}</h2>${completion.complete ? `<span class="result-stars">${'★'.repeat(completion.stars)}${'☆'.repeat(3 - completion.stars)}</span> <strong>${completion.xp} XP</strong><p class="muted">${t('scoringInfo')}</p>${efficiencyFeedback}` : failures ? `<ul>${failures}</ul>` : ''}</div>${completion.complete && nextRequired ? `<button class="primary" data-level="${nextRequired.id}">${t('next')} →</button>` : ''}</section>`;
}

function workspacePageHtml() {
  const available = state.level?.availableComponents || COMPONENTS.map(item => item.type);
  const formula = state.level?.calculation && state.hintsUsed >= 2 ? ({current: 'I = U / R', resistance: 'R = U / I', voltage: 'U = R × I', power: 'P = U × I'})[state.level.calculation.quantity] : null;
  const formulaNote = formula ? `<div class="formula-strip"><span>${t('formulas')}</span><b>${formula}</b></div>` : '';
  const calculationStage = Boolean(state.level?.activities && state.activityStage === 'calculate');
  return `<div class="workspace-heading"><button class="text-button" data-nav="campaign">← ${t('back')}</button><span class="sync-label">● ${t(state.user ? syncLabel() : 'guest')}</span></div>${missionHtml()}${!state.level && isHome() ? `<div class="page-heading"><span class="eyebrow">${t('home')}</span><h1>${t('homeIntro')}</h1><p>${t('homeBody')}</p></div>` : ''}${!isHome() && state.learningGuide && !state.level?.activities ? learningGuideHtml(state.learningGuide, state.history.value) : ''}${calculationStage ? '' : toolbarHtml()}${resultHtml()}${calculationStage ? '' : isHome() ? homeHtml(state.history.value.home) : `<div class="editor-layout">${libraryHtml(available)}<div class="editor-center">${workspaceHtml(state)}${formulaNote}</div><aside class="editor-sidebar">${inspectorHtml(state)}${simulationViewHtml(state)}</aside></div><p class="model-note">ⓘ ${t('modelNote')}</p>`}`;
}

function progressHtml() {
  return progressViewHtml(progress, campaign, CHAPTERS, progressSummary(progress));
}

function modalHtml() {
  if (!state.modal) return '';
  let content = '';
  if (state.modal === 'auth') {
    if (state.authTab === 'pending') {
      content = `<h2>${t('verificationTitle')}</h2><p>${t('verificationPending', {email: e(state.pendingEmail || '')})}</p><p class="${state.verificationEmailSent ? 'verification-status-sent' : 'form-error'}">${t(state.verificationEmailSent ? 'verificationSent' : 'verificationEmailUnavailable')}</p><div class="button-row"><button class="primary" data-auth-tab="verification">${t('resendVerification')}</button><button data-auth-tab="login">${t('signIn')}</button></div>`;
    } else if (state.authTab === 'verification') {
      content = `<h2>${t('verificationTitle')}</h2><p>${t('verificationLegacyHelp')}</p><form id="auth-form"><label class="field">${t('username')}<input name="username" data-modal-focus="auth-username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" autocomplete="username" value="${e(state.pendingUsername)}"></label><label class="field">${t('password')}<input name="password" data-modal-focus="auth-password" type="password" required minlength="4" maxlength="64" autocomplete="current-password"></label><label class="field">${t('email')}<input name="email" data-modal-focus="auth-email" type="email" maxlength="254" autocomplete="email" value="${e(state.pendingEmail)}"><small>${t('verificationEmailOptional')}</small></label><button class="primary full" ${state.busy ? 'disabled' : ''}>${state.busy ? t('loading') : t('resendVerification')}</button><p class="form-error" role="alert">${state.authError ? t(state.authError) : ''}</p></form><button class="text-button" data-auth-tab="login">${t('signIn')}</button>`;
    } else {
      content = `<div class="auth-tabs"><button data-auth-tab="login" data-ui-focus="auth-tab-login" class="${state.authTab === 'login' ? 'active' : ''}">${t('signIn')}</button><button data-auth-tab="register" data-ui-focus="auth-tab-register" class="${state.authTab === 'register' ? 'active' : ''}">${t('register')}</button></div>${state.authNotice ? `<p class="access-notice" role="status">${t(state.authNotice)}</p>` : ''}${state.authNotice === 'verificationSuccess' ? `<p class="verification-status-sent">${t('verificationSuccess')}</p>` : ''}<form id="auth-form"><label class="field">${t('username')}<input name="username" data-modal-focus="auth-username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]+" autocomplete="username" value="${state.authTab === 'login' ? e(state.pendingUsername) : ''}"></label>${state.authTab === 'register' ? `<label class="field">${t('displayName')}<input name="displayName" data-modal-focus="auth-displayName" required maxlength="60" autocomplete="nickname"></label><label class="field">${t('email')}<input name="email" data-modal-focus="auth-email" type="email" required maxlength="254" autocomplete="email"></label>` : ''}<label class="field">${t('password')}<input name="password" data-modal-focus="auth-password" type="password" required minlength="4" maxlength="64" autocomplete="${state.authTab === 'login' ? 'current-password' : 'new-password'}"></label><button class="primary full" ${state.busy ? 'disabled' : ''}>${state.busy ? t('loading') : t(state.authTab === 'login' ? 'signIn' : 'register')}</button><p class="form-error" role="alert">${state.authError ? t(state.authError) : ''}</p>${state.authError === 'verificationRequired' ? `<button type="button" class="text-button" data-auth-tab="verification">${t('attachOrResendEmail')}</button>` : ''}</form>`;
    }
  }
  const currentSave = progress.circuits.find(item => item.id === state.savedId);
  if (state.modal === 'save') content = `<h2>${t('save')}</h2><form id="save-form"><label class="field">${t('title')}<input name="title" data-modal-focus="save-title" required maxlength="100" value="${e(currentSave?.title || (state.level ? localized(state.level.title) : t(isHome() ? 'home' : 'laboratory')))}"></label><div class="button-row"><button class="primary" type="submit" value="save">${t(currentSave ? 'updateDesign' : 'save')}</button>${currentSave ? `<button type="submit" value="copy">${t('saveCopy')}</button>` : ''}</div></form>`;
  if (state.modal === 'load') content = `<h2>${t('saves')}</h2><div class="saved-list">${progress.circuits.map(saved => `<div><button data-open-save="${e(saved.id)}" data-modal-focus="save-open-${e(saved.id)}"><strong>${e(saved.title)}</strong><small>${t(designMode(saved) === 'home' ? 'home' : 'laboratory')} · ${new Date(saved.updatedAt).toLocaleDateString(getLanguage())}${saved.dirty || saved.id.startsWith('local_') ? ` · ${t('syncPending')}` : ''}</small></button><button data-delete-save="${e(saved.id)}" data-modal-focus="save-delete-${e(saved.id)}" class="danger-quiet">${t('remove')}</button></div>`).join('') || `<p>${t('noSaves')}</p>`}</div>`;
  const modalLabel = state.modal === 'auth' && ['pending', 'verification'].includes(state.authTab) ? 'verificationTitle' : state.modal === 'auth' ? 'signIn' : state.modal === 'save' ? 'save' : 'saves';
  return `<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-label="${t(modalLabel)}" tabindex="-1"><button class="modal-close icon-button" data-action="close" data-ui-focus="modal-close" aria-label="${t('close')}">×</button>${content}</section></div>`;
}

function render() {
  const activeElement = document.activeElement;
  const activeFocus = focusIdentity(activeElement);
  const activeSelection = typeof activeElement?.selectionStart === 'number'
    ? {start: activeElement.selectionStart, end: activeElement.selectionEnd, direction: activeElement.selectionDirection} : null;
  const previousModal = root.querySelector('.modal') !== null;
  const modalFocus = state.modal ? activeFocus : null;
  const workspaceFocused = activeElement?.id === 'circuit-workspace';
  const scroll = root.querySelector('.chapter-tabs')?.scrollLeft || 0;
  const preserveHomePanels = root.querySelector('.room-environment') !== null;
  const openHomeRooms = [...root.querySelectorAll('.room-environment[open]')].map(item => item.dataset.homeRoom);
  const formState = [...root.querySelectorAll('form[data-preserve-form], #save-form, #auth-form')].map(form => ({ key: form.dataset.formKey || form.id, values: [...form.elements].filter(input => input.name).map(input => ({ name: input.name, value: input.type === 'checkbox' ? input.checked : input.value, selection: typeof input.selectionStart === 'number' ? {start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection} : null })) }));
  disposeAccountMenu();
  disposeEditorInteractions(root);
  disposeExperiments(root);
  root.innerHTML = `${headerHtml()}<main>${state.notice ? `<div class="notice" role="status"><span>${t(state.notice)}</span>${state.notice === 'sessionExpired' ? `<button data-action="auth">${t('signIn')}</button>` : ''}<button data-action="dismiss" aria-label="${t('close')}">×</button></div>` : ''}${state.screen === 'campaign' ? campaignHtml() : state.screen === 'progress' ? progressHtml() : state.screen === 'experiments' ? experimentsHtml(state) : workspacePageHtml()}</main><footer><div class="footer-brand">ϟ ${t('brand')} <span>· ${t('tagline')}</span></div><p>${t('safety')}</p></footer>${modalHtml()}`;
  for (const element of [root.querySelector('header'), root.querySelector('main'), root.querySelector('footer')]) {
    if (!element) continue;
    element.inert = Boolean(state.modal);
    if (state.modal) element.setAttribute('aria-hidden', 'true');
    else element.removeAttribute('aria-hidden');
  }
  bindAccountMenu(root, () => action('logout'));
  if (preserveHomePanels) root.querySelectorAll('.room-environment').forEach(item => { item.open = openHomeRooms.includes(item.dataset.homeRoom); });
  const backdrop = root.querySelector('.modal-backdrop');
  if (backdrop) backdrop.onclick = event => { if (event.target === backdrop) action('close'); };
  const dialog = root.querySelector('.modal');
  if (dialog) dialog.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); action('close'); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(element => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first) { event.preventDefault(); dialog.focus(); }
    else if (!dialog.contains(document.activeElement) || (event.shiftKey && document.activeElement === first)) {
      event.preventDefault(); (event.shiftKey ? last : first).focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  };
  root.querySelectorAll('[data-nav]').forEach(button => button.onclick = event => { event.preventDefault(); navigate(button.dataset.nav); });
  root.querySelectorAll('[data-experiment]').forEach(button => button.onclick = () => openExperiments(button.dataset.experiment));
  root.querySelectorAll('[data-diagnostic-component]').forEach(button => button.onclick = () => {
    const id = button.dataset.diagnosticComponent;
    if (!state.history.value.components.some(component => component.id === id)) return;
    state.selected = id;
    state.selectedKind = 'component';
    state.pending = null;
    render();
    const target = [...root.querySelectorAll('[data-component]')].find(component => component.dataset.component === id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'center', inline: 'center' });
  });
  root.querySelectorAll('[data-chapter]').forEach(button => button.onclick = () => { state.chapter = Number(button.dataset.chapter); render(); });
  const chapterTabs = root.querySelector('.chapter-tabs');
  if (chapterTabs) chapterTabs.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [...chapterTabs.querySelectorAll('[role="tab"]')];
    const activeIndex = tabs.indexOf(event.target.closest('[role="tab"]'));
    if (activeIndex < 0) return;
    event.preventDefault();
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : (activeIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    state.chapter = Number(tabs[nextIndex].dataset.chapter);
    render();
  };
  root.querySelectorAll('[data-progress-chapter]').forEach(button => button.onclick = () => { state.chapter = Number(button.dataset.progressChapter); navigate('campaign'); });
  root.querySelectorAll('[data-level]').forEach(button => button.onclick = () => {
    const level = campaign.find(item => item.id === Number(button.dataset.level));
    if (!level || !isUnlocked(level, progress.levels)) return;
    if (!canAccessMission(state.user, level.id)) { promptRegistration('guestLimit'); return; }
    openWorkspace(level);
  });
  root.querySelectorAll('[data-activity-stage]').forEach(button => button.onclick = () => selectActivityStage(button.dataset.activityStage));
  root.querySelectorAll('[data-action]').forEach(button => button.onclick = () => action(button.dataset.action));
  root.querySelector('#activity-answer')?.addEventListener('input', event => {
    validationRevision++;
    state.activityAnswer = event.currentTarget.value;
    delete state.activityEvidence.calculate;
    delete state.activityEvidence.submissionId;
    state.completion = null;
    state.activityNotice = null;
    saveDraft();
  });
  root.querySelector('#language').onchange = async event => {
    languageRevision++;
    setLanguage(event.target.value);
    progress.language = getLanguage(); progress.languagePending = !!state.user;
    saveDraft(); persist(); render();
    if (state.user) syncProgress();
  };
  root.querySelectorAll('[data-auth-tab]').forEach(button => button.onclick = () => { state.authTab = button.dataset.authTab; state.authError = null; render(); });
  if (root.querySelector('#auth-form')) root.querySelector('#auth-form').onsubmit = authenticate;
  if (root.querySelector('#save-form')) root.querySelector('#save-form').onsubmit = saveDesign;
  root.querySelectorAll('[data-open-save]').forEach(button => button.onclick = () => openSaved(button.dataset.openSave));
  root.querySelectorAll('[data-delete-save]').forEach(button => button.onclick = () => deleteSaved(button.dataset.deleteSave));
  const answer = root.querySelector('#calculation-answer');
  if (answer) answer.oninput = () => {
    state.answer = answer.value;
    if (state.calculationSubmitted) {
      state.calculationSubmitted = false;
      state.predictionNotice = 'confirmPredictionFirst';
      state.simulation = 'stopped';
      state.result = null;
      state.completion = null;
      saveDraft();
      render();
      return;
    }
    saveDraft();
  };
  const file = root.querySelector('#import-file');
  if (file) file.onchange = importDesign;
  if (['editor', 'home'].includes(state.screen)) {
    if (isHome()) bindHome(root, mutate, state.history.value.home);
    else bindEditor(root, state, { mutate, render, changed });
  }
  if (state.screen === 'experiments') bindExperiments(root, state, { render });
  if (root.querySelector('.chapter-tabs')) root.querySelector('.chapter-tabs').scrollLeft = scroll;
  for (const form of formState) {
    const elementForm = [...root.querySelectorAll('form[data-preserve-form], #save-form, #auth-form')]
      .find(item => (item.dataset.formKey || item.id) === form.key);
    for (const input of form.values) {
      const element = elementForm?.elements.namedItem(input.name);
      if (element) {
        if (element.tagName === 'SELECT' && ![...element.options].some(option => option.value === input.value)) continue;
        if (element.type === 'checkbox') element.checked = input.value;
        else element.value = input.value;
        restoreSelection(element, input.selection);
        if (input.name === 'sensor' || input.name === 'sensorId' || input.name === 'followTarget' || input.name === 'type' || input.name === 'from') element.dispatchEvent(new Event('change', {bubbles: true}));
      }
    }
  }
  if (state.modal) {
    const dialog = root.querySelector('.modal');
    const focused = findFocusTarget(modalFocus);
    if (focused && dialog?.contains(focused)) focused.focus({preventScroll: true});
    else (dialog?.querySelector('input:not([type="file"]), button, select, textarea') || dialog)?.focus({preventScroll: true});
  } else if (previousModal) {
    const target = findFocusTarget(modalReturnFocus);
    target?.focus({preventScroll: true});
    restoreSelection(target, modalReturnSelection);
    modalReturnFocus = null;
    modalReturnSelection = null;
  } else if (activeFocus?.editorFocus) {
    const target = findFocusTarget(activeFocus);
    (target || root.querySelector('#circuit-workspace'))?.focus({preventScroll: true});
  } else if (workspaceFocused) root.querySelector('#circuit-workspace')?.focus({ preventScroll: true });
  else if (activeFocus) {
    const target = findFocusTarget(activeFocus);
    (target || (['editor', 'home'].includes(state.screen) ? root.querySelector('#circuit-workspace') : null))?.focus({preventScroll: true});
  }
  if (state.modal && modalFocus?.modalFocus) restoreSelection(findFocusTarget(modalFocus), activeSelection);
  else if (activeFocus?.id === 'calculation-answer') restoreSelection(findFocusTarget(activeFocus), activeSelection);
  else if (!state.modal && !previousModal) restoreSelection(findFocusTarget(activeFocus), activeSelection);
}

async function action(name) {
  if (name === 'experiment-return') { returnFromExperiments(); return; }
  if (name === 'retry-campaign') { await loadCampaign(); return; }
  if (['auth', 'save', 'load'].includes(name)) {
    if (!state.modal) {
      modalReturnFocus = focusIdentity();
      const active = document.activeElement;
      modalReturnSelection = typeof active?.selectionStart === 'number'
        ? {start: active.selectionStart, end: active.selectionEnd, direction: active.selectionDirection} : null;
    }
    state.modal = name;
    if (name === 'auth') { state.authError = null; state.authNotice = null; state.authTab = 'login'; }
  }
  if (name === 'close') state.modal = null;
  if (name === 'dismiss') state.notice = null;
  if (name === 'logout') { saveDraft(); logout(); state.user = null; state.online = false; state.screen = 'campaign'; state.level = null; state.savedId = null; state.modal = null; progress = loadProgress(null); render(); return; }
  if (name === 'sync') { await syncProgress(); return; }
  if (name === 'submit-prediction') {
    const calculation = state.level?.calculation;
    if (!calculation) return;
    const answer = parseLocalizedNumber(state.answer);
    state.calculationSubmitted = answer !== null && Math.abs(answer - calculation.answer) <= calculation.tolerance;
    state.predictionNotice = state.calculationSubmitted ? 'predictionCorrect' : 'predictionIncorrect';
    state.completion = null;
    if (state.calculationSubmitted) {
      state.predictionNotice = 'predictionCorrect';
      saveDraft();
    }
  }
  if (name === 'start') {
    if (state.level?.calculation && !state.calculationSubmitted) { state.predictionNotice = 'confirmPredictionFirst'; render(); return; }
    state.simulation = 'running'; state.result = solveCircuit(state.history.value);
  }
  if (name === 'pause') state.simulation = 'paused';
  if (name === 'stop') { state.simulation = 'stopped'; state.result = null; }
  if (name === 'undo' || name === 'redo') { state.history[name](); reconcileEditorState(); changed(); }
  if (name === 'hint') { state.hintsUsed = Math.min(state.hintsUsed + 1, state.level.hints.length); saveDraft(); }
  if (name === 'activity-hint' && state.level?.activities) {
    state.activityHints[state.activityStage] = Math.min(3, state.activityHints[state.activityStage] + 1);
    state.activityNotice = null;
    saveDraft();
  }
  if (name === 'learning-guide') state.learningGuide = guideForLevel(state.level) || 'wiring';
  if (name === 'dismiss-guide') {
    if (state.learningGuide) {
      if (!Array.isArray(progress.learningGuides)) progress.learningGuides = [];
      if (!progress.learningGuides.includes(state.learningGuide)) progress.learningGuides.push(state.learningGuide);
      state.learningGuide = null;
      persist();
    }
  }
  if (name === 'rotate') { mutate(circuit => { const component = state.selectedKind === 'component' && circuit.components.find(item => item.id === state.selected); if (component) component.rotation = (component.rotation + 90) % 360; }); return; }
  if (name === 'remove') {
    const selected = state.selected;
    const selectedKind = state.selectedKind;
    if (!selected || !selectedKind) return;
    state.selected = null; state.selectedKind = null;
    mutate(circuit => {
      if (selectedKind === 'wire') circuit.wires = circuit.wires.filter(wire => wire.id !== selected);
      if (selectedKind === 'component') {
        circuit.components = circuit.components.filter(item => item.id !== selected);
        circuit.wires = circuit.wires.filter(wire => !wire.from.startsWith(`${selected}:`) && !wire.to.startsWith(`${selected}:`));
      }
    });
    return;
  }
  if (name === 'reset' && confirm(t('resetConfirm'))) {
    const initial = state.activityStage === 'repair' && state.activityEvidence.repair?.challenge
      ? clone(state.activityEvidence.repair.challenge) : state.level?.starter ? clone(state.level.starter) : starter();
    if (!initial.home) initial.home = createHome();
    state.history.commit(initial); state.selected = null; state.selectedKind = null; state.pending = null; reconcileEditorState(); changed();
  }
  if (name === 'load') loadCloudCircuits();
  if (name === 'check') { await (state.level?.activities ? checkMissionActivity() : checkSolution()); return; }
  if (name === 'export') {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, mode: isHome() ? 'home' : 'circuit', circuit: state.history.value, levelId: state.level?.id || null }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'electrician-circuit.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  render();
}

function selectActivityStage(type) {
  if (!state.level?.activities || !MISSION_ACTIVITY_TYPES.includes(type)) return;
  const index = MISSION_ACTIVITY_TYPES.indexOf(type);
  if (index > 0 && !state.activityEvidence[MISSION_ACTIVITY_TYPES[index - 1]]?.validated) return;
  saveDraft();
  validationRevision++;
  state.activityStage = type;
  if (type !== 'calculate') {
    let circuit = state.activityWorks[type];
    if (type === 'repair' && !circuit) circuit = state.activityEvidence.repair?.challenge;
    if (type === 'connect' && !circuit) circuit = state.level.starter;
    if (circuit) state.history.replace(clone(circuit));
    state.simulation = 'stopped';
    state.result = null;
  }
  state.activityNotice = null;
  state.completion = null;
  saveDraft();
  render();
}

async function checkMissionActivity() {
  const level = state.level;
  if (!level?.activities || !canAccessMission(state.user, level.id)) {
    if (level && !canAccessMission(state.user, level.id)) promptRegistration('guestLimit');
    return;
  }
  const stage = state.activityStage;
  const circuit = clone(state.history.value);
  const circuitSnapshot = JSON.stringify(circuit);
  const answerSnapshot = state.activityAnswer;
  const userId = state.user?.userId || null;
  const revision = ++validationRevision;
  let answer = null;
  if (stage === 'calculate') {
    answer = parseLocalizedNumber(state.activityAnswer);
    if (answer === null) {
      state.activityNotice = 'activityCalculationAnswer';
      render();
      return;
    }
  }
  const repairEvidence = state.activityEvidence.repair;
  const challenge = stage === 'repair' ? repairEvidence?.challenge : null;
  if (stage === 'repair' && !challenge) {
    state.activityNotice = 'activityServerRejected';
    render();
    return;
  }
  state.activityNotice = null;
  state.completion = null;
  if (stage !== 'calculate') {
    state.result = solveCircuit(circuit);
    state.simulation = 'running';
  }
  render();
  const current = () => revision === validationRevision && state.screen !== 'campaign' && state.level?.id === level.id
    && state.activityStage === stage && state.startedAt === startedAtSnapshot && JSON.stringify(state.history.value) === circuitSnapshot
    && state.activityAnswer === answerSnapshot && (state.user?.userId || null) === userId;
  const startedAtSnapshot = state.startedAt;
  let validation;
  try {
    validation = await request('/api/game/validate', {method: 'POST', body: JSON.stringify({
      levelId: level.id, circuit, home: circuit.home || null, hintsUsed: Object.values(state.activityHints).reduce((sum, count) => sum + count, 0),
      activityType: stage, activityAnswer: answer, challenge,
      baseline: stage === 'repair' ? state.activityEvidence.connect?.solution : null,
    })});
  } catch (error) {
    if (!current()) return;
    state.activityNotice = error.status === 401 ? 'sessionExpired' : error.status === 403 ? 'guestLimit' : 'activityUnavailable';
    state.completion = {complete: false, failures: [{code: error.status === 400 ? 'activityServerRejected' : 'activityUnavailable'}]};
    render();
    return;
  }
  if (!current()) return;
  if (validation.complete !== true) {
    state.activityNotice = stage === 'calculate' ? 'activityIncorrectAnswer' : 'activityTryAgain';
    state.completion = {complete: false, failures: validation.failures || []};
    state.simulation = 'stopped';
    render();
    return;
  }
  state.activityWorks[stage] = circuit;
  state.activityEvidence[stage] = stage === 'calculate'
    ? {type: stage, answer, validated: true}
    : stage === 'repair'
      ? {...repairEvidence, type: stage, solution: circuit, validated: true}
      : {type: stage, solution: circuit, validated: true};
  state.activityNotice = 'activityComplete';
  state.simulation = 'stopped';
  if (stage === 'connect') {
    try {
      const generated = createRepairChallenge(level, circuit);
      state.activityEvidence.repair = {type: 'repair', challenge: generated.circuit, faultKey: generated.key};
      state.activityWorks.repair = clone(generated.circuit);
      state.activityStage = 'repair';
      state.history.replace(clone(generated.circuit));
      state.result = isHome() ? null : solveCircuit(generated.circuit);
    } catch {
      state.activityStage = 'connect';
      state.activityNotice = 'activityUnavailable';
      state.activityWorks.connect = circuit;
    }
    saveDraft();
    render();
    return;
  }
  if (stage === 'repair') {
    state.activityEvidence.repair = {...state.activityEvidence.repair, type: 'repair', solution: circuit, validated: true};
    state.activityWorks.repair = circuit;
    state.activityStage = 'calculate';
    saveDraft();
    render();
    return;
  }

  const submissionId = state.activityEvidence.submissionId || crypto.randomUUID();
  state.activityEvidence.submissionId = submissionId;
  const activities = MISSION_ACTIVITY_TYPES.map(type => {
    const item = state.activityEvidence[type];
    return type === 'calculate' ? {type, answer: item.answer} : type === 'repair'
      ? {type, challenge: item.challenge, solution: item.solution}
      : {type, solution: item.solution};
  });
  const hintsUsed = Object.values(state.activityHints).reduce((sum, count) => sum + count, 0);
  const timeSec = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));
  saveDraft();
  let finalResult;
  try {
    if (state.user) {
      finalResult = await request('/api/game/results', {method: 'POST', body: JSON.stringify({
        levelId: level.id, circuit: state.activityEvidence.repair.solution, home: state.activityEvidence.repair.solution.home || null,
        hintsUsed, timeSec, submissionId, activities,
      })});
      if (finalResult.valid !== true) throw Object.assign(new Error('Server rejected mission evidence'), {status: 422});
    } else {
      finalResult = await request('/api/game/validate', {method: 'POST', body: JSON.stringify({
        levelId: level.id, circuit: state.activityEvidence.repair.solution,
        home: state.activityEvidence.repair.solution.home || null, hintsUsed, activityType: 'complete', activities,
      })});
      if (finalResult.complete !== true) throw Object.assign(new Error('Server rejected mission evidence'), {status: 422});
    }
  } catch (error) {
    if (!current()) return;
    state.activityNotice = error.status === 401 ? 'sessionExpired' : error.status === 409 ? 'progressBlocked'
      : error.status === 400 || error.status === 422 ? 'activityServerRejected' : 'activitySubmissionPending';
    state.completion = {complete: false, failures: [{code: error.status === 409 ? 'progressBlocked' : 'activityServerRejected'}]};
    state.activityEvidence.calculate = {...state.activityEvidence.calculate, validated: true};
    saveDraft();
    render();
    return;
  }
  if (!current()) return;
  const score = state.user ? {stars: finalResult.attempt?.stars ?? finalResult.stars, xp: finalResult.attempt?.xp ?? finalResult.xp,
    efficient: finalResult.attempt?.efficient === true} : finalResult.score;
  const attempt = {submissionId, completed: true, score, failures: [], timeSec, hintsUsed};
  Object.assign(progress, recordAttempt(progress, level, attempt));
  state.activityEvidence.calculate = {...state.activityEvidence.calculate, submissionId, validated: true};
  state.activityNotice = 'activityComplete';
  state.completion = {submissionId, complete: true, failures: [], ...(score || {})};
  persist();
  render();
  if (state.user) await syncProgress();
}

async function checkSolution() {
  const level = state.level;
  if (!level) return;
  if (level.calculation && !state.calculationSubmitted) { state.predictionNotice = 'confirmPredictionFirst'; render(); return; }
  if (!canAccessMission(state.user, level.id)) { promptRegistration('guestLimit'); return; }
  const circuit = clone(state.history.value);
  const circuitSnapshot = JSON.stringify(circuit);
  const revision = ++validationRevision;
  const startedAt = state.startedAt;
  const userId = state.user?.userId || null;
  const answerSnapshot = state.answer;
  const result = solveCircuit(circuit);
  state.result = result;
  state.simulation = 'running';
  state.completion = null;
  render();
  const calculationAnswer = parseLocalizedNumber(state.answer);
  let validation;
  try {
    validation = await request('/api/game/validate', {
      method: 'POST',
      body: JSON.stringify({levelId: level.id, circuit, home: isHome() ? circuit.home : null, hintsUsed: state.hintsUsed, calculationAnswer}),
    });
  } catch (error) {
    if (revision !== validationRevision || state.level?.id !== level.id || state.startedAt !== startedAt
      || JSON.stringify(state.history.value) !== circuitSnapshot || state.answer !== answerSnapshot || (state.user?.userId || null) !== userId) return;
    if (error.status === 403) {
      if (state.user?.emailVerified === true) promptSignIn();
      else promptRegistration('guestLimit');
      return;
    }
    state.notice = error.status === 401 ? 'sessionExpired' : 'validationUnavailable';
    state.completion = {complete: false, failures: [{code: error.status === 400 ? 'serverRejected' : 'validationUnavailable'}]};
    render();
    return;
  }
  if (revision !== validationRevision || state.screen !== 'editor' || state.level?.id !== level.id || state.startedAt !== startedAt
    || JSON.stringify(state.history.value) !== circuitSnapshot || state.answer !== answerSnapshot || (state.user?.userId || null) !== userId) return;
  const calculationCorrect = !level.calculation || (calculationAnswer !== null
    && Math.abs(calculationAnswer - level.calculation.answer) <= level.calculation.tolerance);
  state.result = validation.simulation || result;
  const completed = validation.complete === true;
  const score = completed ? validation.score : null;
  const timeSec = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));
  const submissionId = crypto.randomUUID();
  const failures = Array.isArray(validation.failures) ? validation.failures : [];
  Object.assign(progress, recordAttempt(progress, level, {submissionId, completed, score, failures, timeSec, hintsUsed: state.hintsUsed}));
  const localAttempt = progress.levels.find(item => item.levelId === level.id)?.recentAttempts.find(item => item.submissionId === submissionId);
  const submission = {submissionId, levelId: level.id, circuit, home: isHome() ? clone(circuit.home) : null, hintsUsed: state.hintsUsed, timeSec, calculationAnswer, localAttempt: clone(localAttempt)};
  progress.pending = [...progress.pending, submission].slice(-100);
  state.completion = {submissionId, complete: completed, calculationWrong: !calculationCorrect, failures, ...(score || {})};
  persist(); render(); await syncProgress();
}

async function syncProgress() {
  if (!state.user) return;
  if (!getToken()) { state.notice = 'sessionExpired'; state.online = false; render(); return; }
  if (syncing === progress) { syncAgain = true; return; }
  syncAgain = false;
  const local = progress;
  syncing = local;
  const userId = state.user.userId;
  const active = () => progress === local && state.user?.userId === userId;
  render();
  try {
    if (progress.languagePending) {
      const language = progress.language || getLanguage();
      await request('/api/game/settings', { method: 'PUT', body: JSON.stringify({ language }) });
      if (!active()) return;
      if (progress.language === language) progress.languagePending = false;
    }
    for (const submission of [...progress.pending].sort((a, b) => a.levelId - b.levelId)) {
      submission.submissionId ||= crypto.randomUUID();
      const {submissionId} = submission;
      let serverResult;
      try {
        const {localAttempt, ...payload} = submission;
        serverResult = await request('/api/game/results', {method: 'POST', body: JSON.stringify(payload)});
      }
      catch (error) {
        if (!active()) return;
        if (error.status === 409) {
          state.notice = 'progressBlocked';
          submission.localAttempt = {...submission.localAttempt, completed: false, stars: 0, xp: 0, efficient: false, failures: ['progressBlocked']};
          if (state.completion?.submissionId === submissionId) {
            state.completion = {...state.completion, complete: false, stars: undefined, xp: undefined, efficient: false, failures: [{code: 'progressBlocked'}]};
          }
          persist();
          continue;
        }
        if (![400, 422].includes(error.status)) throw error;
        state.notice = 'serverRejected';
        if (state.completion?.submissionId === submissionId) {
          state.completion = {...state.completion, complete: false, stars: undefined, xp: undefined, efficient: false, failures: [{code: 'serverRejected'}]};
        }
      }
      if (!active()) return;
      if (serverResult && state.completion?.submissionId === submissionId) {
        const attempt = serverResult.attempt || {};
        if (serverResult.valid === true) {
          state.completion = {...state.completion, complete: true, stars: attempt.stars ?? serverResult.stars, xp: attempt.xp ?? serverResult.xp, efficient: attempt.efficient === true};
        } else if (serverResult.valid === false) {
          const serverFailures = Array.isArray(attempt.failures) ? attempt.failures.map(code => ({code})) : [];
          state.completion = {...state.completion, complete: false, stars: undefined, xp: undefined, efficient: false, failures: serverFailures.length ? serverFailures : [{code: 'serverRejected'}]};
        }
      }
      progress.pending = progress.pending.filter(item => item.submissionId !== submissionId);
      persist();
    }
    const levels = await request('/api/game/progress');
    if (!active()) return;
    if (Array.isArray(levels)) {
      progress.levels = reconcileProgressSnapshot(levels, progress, progress.pending, campaign);
    }
    for (const id of [...progress.deletedCircuits]) {
      try { await request(`/api/game/circuits/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
      catch (error) { if (error.status !== 404) throw error; }
      if (!active()) return;
      progress.deletedCircuits = progress.deletedCircuits.filter(item => item !== id);
      persist();
    }
    for (const saved of progress.circuits.filter(item => item.dirty || item.id.startsWith('local_'))) {
      let remote;
      try { remote = await request('/api/game/circuits', { method: 'POST', body: JSON.stringify(designPayload(saved)) }); }
      catch (error) {
        if (!active()) return;
        if (error.status === 404) {
          const previousId = saved.id;
          const current = progress.circuits.find(item => item.id === saved.id);
          if (current) { current.id = `local_${crypto.randomUUID()}`; current.clientId = current.id; current.dirty = true; }
          if (state.savedId === previousId) state.savedId = current?.id ?? null;
          for (const draft of Object.values(progress.drafts || {})) if (draft.savedId === previousId) draft.savedId = current?.id ?? null;
          designRevision++; syncAgain = true; persist(); continue;
        }
        if (error.status === 409) { state.notice = 'saveLimit'; continue; }
        if (error.status === 400 || error.status === 422) { state.notice = 'saveRejected'; continue; }
        throw error;
      }
      if (!active()) return;
      designRevision++;
      const index = progress.circuits.findIndex(item => item.id === saved.id);
      if (index >= 0) {
        const current = progress.circuits[index];
        progress.circuits[index] = current.revision === saved.revision
          ? { ...saved, ...remote, dirty: false }
          : { ...current, id: remote.id, clientId: remote.clientId || saved.clientId };
        if (state.savedId === saved.id) { state.savedId = remote.id; saveDraft(); }
        for (const draft of Object.values(progress.drafts || {})) if (draft.savedId === saved.id) draft.savedId = remote.id;
      } else {
        progress.deletedCircuits.push(remote.id);
        syncAgain = true;
      }
      persist();
    }
    state.online = true; persist();
  } catch (error) {
    if (!active()) return;
    state.online = false;
    if (error.status === 401) state.notice = 'sessionExpired';
    if (error.status === 400 || error.status === 409 || error.status === 422) state.notice = 'serverRejected';
  } finally {
    if (syncing === local) syncing = null;
    if (active()) { render(); if (state.online && syncAgain) syncProgress(); }
  }
}

async function loadPreferences() {
  if (!state.user) return;
  const local = progress;
  const revision = languageRevision;
  if (local.languagePending) { setLanguage(local.language); return; }
  try {
    const settings = await request('/api/game/settings');
    if (progress === local && revision === languageRevision && settings.language) {
      setLanguage(settings.language); progress.language = getLanguage(); persist(); render();
    }
  } catch { /* Offline preferences stay local. */ }
}

async function authenticate(event) {
  event.preventDefault();
  if (state.busy) return;
  const form = new FormData(event.target);
  const mode = state.authTab;
  const username = String(form.get('username') || '').trim();
  const password = String(form.get('password') || '');
  state.busy = true; state.authError = null;
  event.target.querySelector('button').disabled = true;
  try {
    if (mode === 'register') {
      const email = String(form.get('email') || '').trim();
      const response = await register(username, password, String(form.get('displayName') || '').trim(), email, getLanguage());
      state.pendingUsername = username;
      state.pendingEmail = email;
      state.verificationEmailSent = response.emailSent === true;
      state.authNotice = null;
      state.authTab = 'pending';
      return;
    }
    if (mode === 'verification') {
      const email = String(form.get('email') || '').trim();
      const response = email
        ? await attachVerificationEmail(username, password, email, getLanguage())
        : await resendVerification(username, password);
      state.pendingUsername = username;
      if (email) state.pendingEmail = email;
      state.verificationEmailSent = response.emailSent === true;
      state.authNotice = null;
      state.authTab = 'pending';
      return;
    }

    const wasGuest = !state.user;
    await login(username, password);
    saveDraft();
    const guest = wasGuest ? clone(progress) : null;
    const previousUserId = state.user?.userId;
    state.user = getStoredUser();
    progress = loadProgress(state.user);
    if (guest) {
      const pendingIds = new Set(progress.pending.map(item => item.submissionId).filter(Boolean));
      progress.pending = [...progress.pending, ...guest.pending.filter(item => !pendingIds.has(item.submissionId))].slice(-100);
      const mergedLevels = new Map(progress.levels.map(item => [item.levelId, item]));
      for (const entry of guest.levels) mergedLevels.set(entry.levelId, mergeProgressEntry(entry, mergedLevels.get(entry.levelId), {combineAttempts: true}));
      progress.levels = [...mergedLevels.values()].sort((a, b) => a.levelId - b.levelId);
      progress.drafts = { ...guest.drafts, ...progress.drafts };
      progress.circuits = [...progress.circuits, ...guest.circuits.filter(item => !progress.guestDesignIds.includes(item.id)
        && !progress.circuits.some(other => other.id === item.id || other.clientId === (item.clientId || item.id)))];
      progress.guestDesignIds = [...new Set([...progress.guestDesignIds, ...guest.circuits.map(item => item.id)])];
    }
    if (previousUserId && previousUserId !== state.user.userId) { state.screen = 'campaign'; state.level = null; state.savedId = null; }
    state.authNotice = null;
    state.modal = null; persist();
    await loadPreferences();
    await syncProgress();
  } catch (error) {
    if (error.status === 403) {
      state.authError = 'verificationRequired';
      state.pendingUsername = username;
    }
    else if (error.status === 409) state.authError = 'accountConflict';
    else if (error.status === 429) state.authError = 'verificationCooldown';
    else state.authError = 'authError';
  }
  finally { state.busy = false; render(); }
}

async function handleVerificationFragment() {
  const match = window.location.hash.match(/^#verify=([A-Za-z0-9_-]{20,128})$/);
  if (!match) return;
  const token = match[1];
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  state.modal = 'auth';
  state.authTab = 'login';
  state.authNotice = 'verificationChecking';
  state.authError = null;
  render();
  try {
    await verifyEmail(token);
    state.authNotice = 'verificationSuccess';
  } catch {
    state.authNotice = 'verificationFailure';
  }
  render();
}

async function saveDesign(event) {
  event.preventDefault();
  const title = new FormData(event.target).get('title').trim();
  if (!title) return;
  const previous = event.submitter?.value !== 'copy' ? progress.circuits.find(item => item.id === state.savedId) : null;
  const id = previous?.id || `local_${crypto.randomUUID()}`;
  const saved = { id, clientId: previous?.clientId || (id.startsWith('local_') ? id : null), title, mode: isHome() ? 'home' : 'circuit', levelId: state.level?.id || null, circuit: clone(state.history.value), home: isHome() ? clone(state.history.value.home) : null, updatedAt: new Date().toISOString(), revision: crypto.randomUUID(), dirty: true };
  progress.circuits = [saved, ...progress.circuits.filter(item => item.id !== id)];
  state.savedId = id; designRevision++; saveDraft(); persist(); state.modal = null; state.notice = 'saved'; render();
  await syncProgress();
}

async function loadCloudCircuits() {
  if (!state.user) return;
  const local = progress;
  const revision = designRevision;
  try {
    const remote = await request('/api/game/circuits');
    if (progress !== local || revision !== designRevision || !Array.isArray(remote)) return;
    progress.circuits = mergeDesigns(progress.circuits, remote.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string').map(readDesign).filter(Boolean), progress.deletedCircuits);
    persist(); if (state.modal === 'load') render();
  } catch (error) { if (progress === local) { state.online = false; if (error.status === 401) state.notice = 'sessionExpired'; render(); } }
}

function openSaved(id) {
  const saved = readDesign(progress.circuits.find(item => item.id === id));
  if (!saved) { state.notice = 'invalidImport'; render(); return; }
  const level = campaign.find(item => item.id === saved.levelId);
  if ((saved.mode === 'home' || !level) && !canAccessFreePlay(state.user)) { promptRegistration('freePlayAccountRequired'); return; }
  if (level && !canAccessMission(state.user, level.id)) { promptRegistration('guestLimit'); return; }
  if (level && !isUnlocked(level, progress.levels)) { state.notice = 'levelLocked'; render(); return; }
  if (!confirm(t('confirmLoad'))) return;
  state.modal = null;
  if (!openWorkspace(level || null, saved.mode === 'home')) return;
  state.history.replace(saved.circuit); state.savedId = id;
  changed(); state.notice = 'loaded'; render();
}

async function deleteSaved(id) {
  if (!confirm(t('confirmDelete'))) return;
  if (state.user && !progress.deletedCircuits.includes(id)) progress.deletedCircuits.push(id);
  if (state.savedId === id) state.savedId = null;
  progress.circuits = progress.circuits.filter(item => item.id !== id); designRevision++; persist(); render();
  await syncProgress();
}

async function importDesign(event) {
  const local = progress;
  try {
    const file = event.target.files[0];
    if (!file || file.size > 500000) throw new Error('size');
    const data = JSON.parse(await file.text());
    if (progress !== local) return;
    const design = readDesign(data);
    if (!design || (data.version != null && data.version !== 1)) throw new Error('circuit');
    const level = campaign.find(item => item.id === data.levelId);
    if ((design.mode === 'home' || !level) && !canAccessFreePlay(state.user)) { promptRegistration('freePlayAccountRequired'); return; }
    if (level && !canAccessMission(state.user, level.id)) { promptRegistration('guestLimit'); return; }
    if (level && !isUnlocked(level, progress.levels)) { state.notice = 'levelLocked'; render(); return; }
    if (!confirm(t('confirmLoad'))) return;
    if (!openWorkspace(level || null, design.mode === 'home')) return;
    state.history.commit(design.circuit); state.savedId = null; changed(); state.notice = 'loaded'; render();
  } catch { state.notice = 'invalidImport'; render(); }
}

async function loadCampaign() {
  state.campaignLoading = true;
  state.campaignError = false;
  render();
  try {
    await loadCampaignContent();
    campaign = LEVELS;
    state.campaignLoading = false;
    state.campaignError = false;
    if (state.user) await syncProgress();
  } catch {
    campaign = [];
    state.campaignLoading = false;
    state.campaignError = true;
  }
  if (state.screen === 'campaign') render();
}

document.addEventListener('keydown', event => {
  if (state.modal && event.key === 'Escape') { state.modal = null; render(); return; }
  if (state.modal && event.key === 'Tab') {
    const items = [...root.querySelectorAll('.modal button, .modal input, .modal select')].filter(item => !item.disabled);
    if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus(); }
  }
  if (/INPUT|SELECT|TEXTAREA/.test(event.target.tagName) || state.modal) return;
  if (!['editor', 'home'].includes(state.screen)) return;
  if (event.key === 'Escape') { state.pending = null; render(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); action(event.shiftKey ? 'redo' : 'undo'); }
  if ((event.key === 'Delete' || event.key === 'Backspace') && state.selected) { event.preventDefault(); action('remove'); }
});
window.addEventListener('beforeunload', saveDraft);
window.addEventListener('pagehide', saveDraft);
window.addEventListener('online', syncProgress);
setLanguage(getLanguage()); render();
window.addEventListener('hashchange', handleVerificationFragment);
handleVerificationFragment();
if (state.user) {
  loadPreferences();
}
loadCampaign();