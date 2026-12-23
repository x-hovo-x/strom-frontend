const formulaGuides = {
  'U=R×I': {hint: 'calculationHint_ohmsLaw'},
  'R=U/I': {hint: 'calculationHint_ohmsLaw'},
  'I=U/(R1+R2)': {hint: 'calculationHint_seriesCurrent', relation: 'calculationRelation_seriesCurrent'},
  'I=U/R': {hint: 'calculationHint_current'},
  'P2=I²×R2': {hint: 'calculationHint_resistorPower', relation: 'calculationRelation_resistorPower'},
  'R_total=R1+R2': {hint: 'calculationHint_seriesResistance'},
  'U1=U×R1/(R1+R2)': {hint: 'calculationHint_voltageDivider'},
  'I_branch=U/R_branch': {hint: 'calculationHint_parallelBranch'},
  'I_total=U/R1+U/R2': {hint: 'calculationHint_parallelCurrent', relation: 'calculationRelation_parallelCurrent'},
  'P_total=U×I_total': {hint: 'calculationHint_totalPower'},
  '1/R_total=1/R1+1/R2': {hint: 'calculationHint_parallelResistance', relation: 'calculationRelation_parallelResistance'},
  'cost=E×price': {hint: 'calculationHint_cost', relation: 'calculationRelation_cost'},
  'E=P×t': {hint: 'calculationHint_energy', relation: 'calculationRelation_energy'},
  'P=U×I': {hint: 'calculationHint_power'},
  'η=P_useful/P_input×100%': {hint: 'calculationHint_efficiency'},
  'I_load=(U_source−U_CE)/R_load': {hint: 'calculationHint_transistor', relation: 'calculationRelation_transistor'},
  'I=(U_source−U_LED)/R': {hint: 'calculationHint_led', relation: 'calculationRelation_led'},
  'U_LDR=U×R_LDR/(R_fixed+R_LDR)': {hint: 'calculationHint_ldr'},
  'U2/U1=N2/N1': {hint: 'calculationHint_transformer', relation: 'calculationRelation_transformer'},
  '|U_ind|=N×|ΔΦ|/Δt': {hint: 'calculationHint_induction'},
  'I_total=n×P_lamp/U': {hint: 'calculationHint_lightingCurrent', relation: 'calculationRelation_lightingCurrent'},
  'E_saved=P×(t_base−t_auto)': {hint: 'calculationHint_energySaved'},
  'I=P/U': {hint: 'calculationHint_currentFromPower'},
  'P_total=P1+P2+P3': {hint: 'calculationHint_powerSum'},
  'E=P_rated×t×factor': {hint: 'calculationHint_adjustedEnergy', relation: 'calculationRelation_adjustedEnergy'},
  't=E/P': {hint: 'calculationHint_runtime', relation: 'calculationRelation_runtime'},
};

const symbolLabels = {
  U: 'calculationSymbol_voltage', U1: 'calculationSymbol_primaryVoltage', U2: 'calculationSymbol_secondaryVoltage',
  U_source: 'calculationSymbol_sourceVoltage', U_CE: 'calculationSymbol_collectorVoltage', U_LED: 'calculationSymbol_ledVoltage',
  U_ind: 'calculationSymbol_inducedVoltage',
  U_LDR: 'calculationSymbol_ldrVoltage', R: 'calculationSymbol_resistance', R1: 'calculationSymbol_resistance1',
  R2: 'calculationSymbol_resistance2', R_total: 'calculationSymbol_totalResistance', R_branch: 'calculationSymbol_branchResistance',
  R_load: 'calculationSymbol_loadResistance', R_fixed: 'calculationSymbol_fixedResistance', R_LDR: 'calculationSymbol_ldrResistance',
  I: 'calculationSymbol_current', I_total: 'calculationSymbol_totalCurrent', I_branch: 'calculationSymbol_branchCurrent',
  I_load: 'calculationSymbol_loadCurrent', P: 'calculationSymbol_power', P_total: 'calculationSymbol_totalPower', P1: 'calculationSymbol_power1',
  P2: 'calculationSymbol_power2', P3: 'calculationSymbol_power3', P_lamp: 'calculationSymbol_lampPower',
  P_rated: 'calculationSymbol_ratedPower', P_useful: 'calculationSymbol_usefulPower', P_input: 'calculationSymbol_inputPower',
  E: 'calculationSymbol_energy', E_saved: 'calculationSymbol_savedEnergy', t: 'calculationSymbol_time',
  t_base: 'calculationSymbol_baselineTime', t_auto: 'calculationSymbol_automatedTime', cost: 'calculationSymbol_cost',
  price: 'calculationSymbol_energyPrice', factor: 'calculationSymbol_fraction', η: 'calculationSymbol_efficiency',
  N: 'calculationSymbol_turns', Φ: 'calculationSymbol_flux', ΔΦ: 'calculationSymbol_fluxChange', Δt: 'calculationSymbol_timeInterval',
  n: 'calculationSymbol_lampCount',
};

const normalizeFormula = formula => formula.replace(/\s+/g, '');
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export const FORMULA_REFERENCES = Object.freeze(Object.fromEntries(
  Object.entries(formulaGuides).map(([formula, guide]) => [normalizeFormula(formula), guide]),
));

function formulaSymbols(formula) {
  const tokens = formula.match(/ΔΦ|Δt|[A-Za-zΑ-ω]+(?:_[A-Za-z0-9]+)?|Φ|η/g) || [];
  return [...new Set(tokens)];
}

export function renderCalculationHelp(activity, translate) {
  const rawFormula = typeof activity?.formula === 'string' ? activity.formula.trim() : '';
  const formula = rawFormula.length <= 240 ? rawFormula : '';
  const guide = formula ? FORMULA_REFERENCES[normalizeFormula(formula)] : null;
  const symbols = formulaSymbols(formula);
  const t = (key, params = {}) => escape(translate(key, params));
  const formulaMarkup = formula
    ? `<code class="activity-formula-equation">${escape(formula)}</code>`
    : `<p class="activity-formula-missing">${t('calculationFormulaMissing')}</p>`;
  const symbolMarkup = symbols.length
    ? `<dl class="activity-formula-symbols">${symbols.map(symbol => {
      const key = symbolLabels[symbol];
      const label = key ? t(key) : t('calculationSymbolUnknown', {symbol});
      return `<div><dt><code>${escape(symbol)}</code></dt><dd>${label}</dd></div>`;
    }).join('')}</dl>`
    : '';
  const method = guide?.hint ? `<p class="activity-formula-clue">${t(guide.hint)}</p>` : `<p class="activity-formula-clue">${t('calculationHint_generic')}</p>`;
  const relation = guide?.relation ? `<p class="activity-formula-relation"><strong>${t('calculationRelationLabel')}</strong> ${t(guide.relation)}</p>` : '';

  return `<section class="activity-formula-help" aria-labelledby="activity-formula-help-title">
    <h3 id="activity-formula-help-title">${t('calculationFormulaHelp')}</h3>
    ${formulaMarkup}
    ${method}
    ${relation}
    ${symbols.length ? `<h4>${t('calculationFormulaSymbols')}</h4>${symbolMarkup}` : ''}
    <h4>${t('calculationFormulaSteps')}</h4>
    <ol>
      <li>${t('calculationFormulaStepTarget')}</li>
      <li>${t('calculationFormulaStepSubstitute')}</li>
      <li>${t('calculationFormulaStepUnits')}</li>
    </ol>
  </section>`;
}