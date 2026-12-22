import {COMPONENTS} from './catalog.js';
import {escapeHtml as e, getLanguage, t} from './locales.js';

const languages = ['de', 'en', 'ru'];
const ruleFields = {
  powered: ['type', 'componentId', 'count', 'minCurrent', 'maxCurrent'],
  componentCount: ['type', 'count'],
  sourceCurrent: ['value', 'tolerance'],
  equivalentResistance: ['value', 'tolerance'],
  branchCurrent: ['componentId', 'value', 'tolerance'],
  voltage: ['componentId', 'value', 'tolerance'],
  series: ['componentIds'],
  parallel: ['componentIds'],
  parameter: ['componentId', 'param', 'value', 'tolerance'],
  power: ['componentId', 'value', 'tolerance'],
  meterPlacement: ['componentId', 'mode', 'targetComponentId'],
  meterInRange: ['componentId'],
  protectionTrip: ['componentId'],
  protectionState: ['componentId', 'tripped'],
  warningPresent: ['code', 'componentId'],
  terminalConnection: ['from', 'to'],
  switchControl: ['componentId', 'targetComponentId'],
  homeMission: ['mission'],
};
const numericFields = new Set(['count', 'minCurrent', 'maxCurrent', 'value', 'tolerance', 'mission']);
const boolFields = new Set(['tripped']);

export function languagePickerHtml(activeLanguage) {
  return `<div class="admin-language-tabs" role="tablist" aria-label="${t('adminEditingLanguage')}">${languages.map(language => `<button type="button" role="tab" aria-selected="${language === activeLanguage}" data-admin-language="${language}" data-admin-focus="language-${language}" class="${language === activeLanguage ? 'active' : ''}">${language.toUpperCase()}</button>`).join('')}</div>`;
}

export function localizedInputsHtml(item, field, label, activeLanguage, multiline = true) {
  const invalid = !item[field]?.[activeLanguage]?.trim();
  const value = e(item[field]?.[activeLanguage] || '');
  const control = multiline
    ? `<textarea data-admin-field="${e(field)}" data-language="${activeLanguage}" rows="3">${value}</textarea>`
    : `<input type="text" data-admin-field="${e(field)}" data-language="${activeLanguage}" value="${value}">`;
  return `<label class="admin-field ${invalid ? 'has-error' : ''}"><span>${e(label)} <small>${activeLanguage.toUpperCase()}</small></span>${control}${invalid ? `<small class="field-error">${t('adminRequired')}</small>` : ''}</label>`;
}

function valueInput(rule, key, index, level) {
  const current = rule[key];
  const field = `data-rule-field="${e(key)}" data-rule-index="${index}"`;
  if (boolFields.has(key)) return `<select ${field}><option value="true" ${current === true ? 'selected' : ''}>${t('yes')}</option><option value="false" ${current === false ? 'selected' : ''}>${t('no')}</option></select>`;
  if (key === 'value' && typeof current === 'boolean') return `<select ${field}><option value="true" ${current ? 'selected' : ''}>${t('yes')}</option><option value="false" ${!current ? 'selected' : ''}>${t('no')}</option></select>`;
  if (key === 'type') return `<select ${field}><option value="">—</option>${COMPONENTS.map(component => `<option value="${e(component.type)}" ${current === component.type ? 'selected' : ''}>${e(component.name[getLanguage()] || component.name.de)}</option>`).join('')}</select>`;
  if (key === 'mode') return `<select ${field}><option value="current" ${current === 'current' ? 'selected' : ''}>${t('adminMeasurement_current')}</option><option value="voltage" ${current === 'voltage' ? 'selected' : ''}>${t('adminMeasurement_voltage')}</option></select>`;
  if (key === 'componentId' || key === 'targetComponentId') return `<select ${field}><option value="">—</option>${level.starter.components.map(component => { const name = COMPONENTS.find(item => item.type === component.type)?.name[getLanguage()] || component.type; return `<option value="${e(component.id)}" ${current === component.id ? 'selected' : ''}>${e(name)} · ${e(component.id)}</option>`; }).join('')}</select>`;
  if (key === 'componentIds') return `<select ${field} multiple size="${Math.min(5, Math.max(2, level.starter.components.length))}">${level.starter.components.map(component => { const name = COMPONENTS.find(item => item.type === component.type)?.name[getLanguage()] || component.type; return `<option value="${e(component.id)}" ${Array.isArray(current) && current.includes(component.id) ? 'selected' : ''}>${e(name)} · ${e(component.id)}</option>`; }).join('')}</select>`;
  if (numericFields.has(key)) return `<input ${field} type="number" step="any" value="${e(current ?? '')}">`;
  return `<input ${field} type="text" value="${e(current ?? '')}">`;
}

export function rulesEditorHtml(level) {
  return `<div class="admin-rules">${level.validationRules.map((rule, index) => {
    const fields = ruleFields[rule.kind] || Object.keys(rule);
    const shown = new Set(fields);
    const extras = Object.fromEntries(Object.entries(rule).filter(([key]) => key !== 'kind' && !shown.has(key)));
    const componentIds = new Set((level.starter?.components || []).map(component => component.id));
    const missingIds = [rule.componentId, rule.targetComponentId, ...(Array.isArray(rule.componentIds) ? rule.componentIds : [])].filter(id => id && !componentIds.has(id));
    return `<article class="admin-rule-card"><div class="admin-rule-heading"><strong>${t('adminRule', {n: index + 1})}</strong><button type="button" class="quiet danger-quiet" data-rule-remove="${index}">${t('remove')}</button></div>${missingIds.length ? `<p class="field-error" role="alert">${t('adminMissingRuleComponents')} ${e(missingIds.join(', '))}</p>` : ''}<label class="admin-field"><span>${t('adminCondition')}</span><select data-rule-kind="${index}">${Object.keys(ruleFields).map(kind => `<option value="${kind}" ${rule.kind === kind ? 'selected' : ''}>${t(`adminRule_${kind}`)}</option>`).join('')}</select></label><div class="admin-rule-fields">${fields.map(key => `<label class="admin-field"><span>${t(`adminRuleField_${key}`)}</span>${valueInput(rule, key, index, level)}</label>`).join('')}</div>${Object.keys(extras).length ? `<details><summary>${t('adminAdvancedProperties')}</summary><pre>${e(JSON.stringify(extras, null, 2))}</pre><small>${t('adminAdvancedRuleHelp')}</small></details>` : ''}</article>`;
  }).join('')}</div><div class="admin-rule-add"><label class="admin-field"><span>${t('adminCondition')}</span><select id="admin-new-rule-kind">${Object.keys(ruleFields).map(kind => `<option value="${kind}">${t(`adminRule_${kind}`)}</option>`).join('')}</select></label><button type="button" data-admin-action="add-rule">＋ ${t('adminAddCondition')}</button></div>`;
}

export function objectiveEditorHtml(level) {
  return rulesEditorHtml(level);
}

export function studentPreviewHtml(level) {
  return `<article class="student-mission-card"><div class="eyebrow">${t('adminStudentPreview')} · ${t('level', {n: level.id})}</div><h2>${e(level.title[getLanguage()])}</h2><p class="student-description">${e(level.description[getLanguage()])}</p><section><h3>${t('objective')}</h3><p>${e(level.instructions[getLanguage()])}</p></section><section><h3>${t('learning')}</h3><p>${e(level.objectives[getLanguage()])}</p></section><details><summary>${t('hint')}</summary><ol>${level.hints.map(hint => `<li>${e(hint[getLanguage()])}</li>`).join('')}</ol></details></article>`;
}

export function ruleFieldsFor(kind) { return [...(ruleFields[kind] || [])]; }