import {componentByType} from './catalog.js';
import {escapeHtml as e, localized, number, t} from './locales.js';

const warningTitle = code => {
  const key = `simulationWarningTitle_${code}`;
  return t(key) === key ? t('simulationWarningTitle_generic') : t(key);
};

const warningDescription = code => {
  const key = `simulationWarning_${code}`;
  return t(key) === key ? t('simulationWarning_generic') : t(key);
};

function componentLink(id, circuit) {
  const component = circuit.components.find(item => item.id === id);
  if (!component) return '';
  const name = localized(componentByType(component.type)?.name) || component.type;
  return `<button type="button" class="diagnostic-component-link" data-diagnostic-component="${e(id)}">${e(name)} <small>${e(id)}</small></button>`;
}

function diagnosticLinks(ids, circuit) {
  const links = [...new Set(ids)].map(id => componentLink(id, circuit)).filter(Boolean);
  return links.length ? `<div class="diagnostic-component-links" aria-label="${t('affectedComponents')}">${links.join('')}</div>` : '';
}

function diagnosticsHtml(state) {
  const result = state.result;
  if (!result) return '';
  const circuit = state.history.value;
  const fault = result.fault;
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  const groups = new Map();
  for (const warning of warnings) {
    const code = typeof warning?.code === 'string' ? warning.code : 'unknown';
    if (!groups.has(code)) groups.set(code, []);
    if (typeof warning?.componentId === 'string') groups.get(code).push(warning.componentId);
  }
  if (!fault && groups.size === 0) return '';
  const faultKey = `fault_${fault?.code}`;
  const faultText = t(faultKey) === faultKey ? t('fault_generic') : t(faultKey);
  return `<section class="panel simulation-diagnostics" aria-labelledby="diagnostics-heading"><h2 id="diagnostics-heading">${t('diagnostics')}</h2>${fault ? `<div class="diagnostic-fault" role="alert"><p>${e(faultText)}</p>${fault.componentId ? diagnosticLinks([fault.componentId], circuit) : ''}</div>` : ''}${groups.size ? `<div class="diagnostic-groups">${[...groups].map(([code, ids]) => `<details class="diagnostic-group"><summary><span>${e(warningTitle(code))}</span><small>${ids.length}</small></summary><p>${e(warningDescription(code))}</p>${diagnosticLinks(ids, circuit)}</details>`).join('')}</div>` : ''}</section>`;
}

function row(label, value, unit, digits = 4) {
  const rendered = Number.isFinite(value)
    ? `${number(value, digits)} <small>${e(unit)}</small>`
    : `<span class="measurement-na">${t('notAvailable')}</span>`;
  return `<div class="measurement"><span>${e(label)}</span><strong>${rendered}</strong></div>`;
}

function unavailableState(state, result) {
  if (state.simulation === 'stopped') return t('startToMeasure');
  if (!result) return t('readingsUnavailable');
  if (!result.ok && result.fault?.code === 'overloaded') return t('protectionTrippedReadings');
  if (!result.ok) return t('readingsUnavailable');
  return '';
}

export function simulationViewHtml(state) {
  const result = state.result;
  const available = state.simulation !== 'stopped' && result?.ok;
  const selectedComponent = state.selectedKind === 'component'
    ? state.history.value.components.find(item => item.id === state.selected)
    : null;
  const selected = available && selectedComponent ? result.components?.[selectedComponent.id] : null;
  const stateMessage = unavailableState(state, result);
  const stateLabel = state.simulation === 'paused' && available ? t('pausedReadings')
    : state.simulation === 'running' && available ? t('liveReadings') : '';
  const totals = available ? `<h3>${t('circuitTotals')}</h3>${row(t('sourceCurrentTotal'), result.sourceCurrent, 'A')}${row(t('equivalentResistance'), result.equivalentResistance, 'Ω')}${row(t('absorbedPower'), result.totalPower, 'W')}<p class="measurement-explanation">${t('sourceCurrentNote')} ${t('absorbedPowerNote')} ${t('equivalentResistanceNote')}</p>` : '';
  const meterReading = selectedComponent?.type === 'multimeter' && selected
    ? `<div class="meter-display"><strong>${t('meterReading')}: ${number(selected.meterReading)} ${selected.meterMode === 'current' ? 'A' : 'V'}</strong><span>${t('range')}: ${number(selected.meterRange)} ${selected.meterMode === 'current' ? 'A' : 'V'}</span>${selected.overrange ? `<p class="meter-overrange" role="alert">${t('meterOverrange')}</p>` : ''}</div>` : '';
  const componentReadings = selected ? `<div class="selected-measurements"><h3>${t('componentReadings')} · ${e(localized(componentByType(selectedComponent.type)?.name) || selectedComponent.type)}</h3>${meterReading}${row(t('voltage'), selected.voltage, 'V')}${row(t('current'), selected.current, 'A')}${row(t('power'), selected.power, 'W')}<p class="measurement-explanation">${t(selectedComponent.type === 'transistor' ? 'transistorSignNote' : 'componentSignNote')}</p>${selectedComponent.type === 'relay' ? `<p class="measurement-explanation">${t('relayPowerNote')}</p>` : ''}</div>` : '';
  return `<section class="panel simulation-measurements" aria-labelledby="measurements-heading"><h2 id="measurements-heading">${t('measurements')}</h2>${stateLabel ? `<p class="simulation-reading-state ${state.simulation}" role="status">${stateLabel}</p>` : ''}${stateMessage ? `<p class="measurement-unavailable" role="status">${stateMessage}</p>` : ''}${totals}${componentReadings}${available && !selected ? `<p class="measurement-explanation">${t('selectForReadings')}</p>` : ''}</section>${diagnosticsHtml(state)}`;
}