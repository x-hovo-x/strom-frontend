import {solveCircuit} from '../physics/solver.js';
import {escapeHtml as e, number, t} from './locales.js';

export function guideForLevel(level) {
  if (!level) return 'wiring';
  const rules = level.validationRules || [];
  if (level.requiredComponents?.ammeter && rules.some(rule => rule.kind === 'branchCurrent')) return 'ammeter';
  if (level.requiredComponents?.voltmeter && rules.some(rule => rule.kind === 'voltage')) return 'voltmeter';
  return null;
}

function guideStatus(key, circuit) {
  const result = solveCircuit(circuit);
  if (key === 'wiring') {
    if (result.ok && Object.values(result.components).some(component => component.lit)) return t('guideStatus_circuitReady');
    return t(circuit.wires.length ? 'guideStatus_wireProgress' : 'guideStatus_wireStart');
  }

  const types = key === 'ammeter' ? ['ammeter'] : ['voltmeter'];
  const meter = circuit.components.find(component => types.includes(component.type)
    || (component.type === 'multimeter' && component.params.mode === (key === 'ammeter' ? 'current' : 'voltage')));
  if (!meter) return t(key === 'ammeter' ? 'guideStatus_addAmmeter' : 'guideStatus_addVoltmeter');
  if (!result.ok) return t('guideStatus_meterFault');
  const reading = result.components[meter.id]?.[key === 'ammeter' ? 'current' : 'voltage'] || 0;
  if (Math.abs(reading) > 1e-9) return t(key === 'ammeter' ? 'guideStatus_ammeterReading' : 'guideStatus_voltmeterReading', {value: number(Math.abs(reading), 5)});
  return t(key === 'ammeter' ? 'guideStatus_ammeterNoReading' : 'guideStatus_voltmeterNoReading');
}

export function learningGuideHtml(key, circuit) {
  if (!key) return '';
  const steps = [1, 2, 3].map(index => `<li>${e(t(`guide_${key}_step${index}`))}</li>`).join('');
  return `<section class="panel learning-guide" aria-labelledby="learning-guide-title" aria-live="polite"><div class="learning-guide-heading"><span class="eyebrow">${t('learningGuide')}</span><button class="icon-button" type="button" data-action="dismiss-guide" data-editor-focus="learning-guide-toggle" aria-label="${t('hideGuide')}">×</button></div><h2 id="learning-guide-title">${e(t(`guide_${key}_title`))}</h2><p>${e(t(`guide_${key}_intro`))}</p><ol>${steps}</ol><p class="learning-guide-status"><strong>${t('guideStatusLabel')}</strong> ${e(guideStatus(key, circuit))}</p></section>`;
}