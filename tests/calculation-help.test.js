import test from 'node:test';
import assert from 'node:assert/strict';
import campaign from '../src/game/campaign.json' with {type: 'json'};
import {FORMULA_REFERENCES, renderCalculationHelp} from '../src/game/calculation-help.js';
import {MESSAGES} from '../src/game/locales.js';

const formulaKey = formula => formula.replace(/\s+/g, '');

function translator(language) {
  return (key, params = {}) => {
    const template = MESSAGES[language][key];
    assert.ok(template, `missing ${language} translation: ${key}`);
    return Object.entries(params).reduce((value, [name, replacement]) => value.replaceAll(`{${name}}`, replacement), template);
  };
}

test('all 100 calculation activities have a localized formula clue and symbol guide', () => {
  const formulas = new Set();
  for (const level of campaign.levels) {
    const activity = level.activities.calculate;
    assert.ok(activity.formula, `level ${level.id} has no formula`);
    formulas.add(formulaKey(activity.formula));
    assert.ok(FORMULA_REFERENCES[formulaKey(activity.formula)], `level ${level.id} has no topic-specific guide for ${activity.formula}`);

    for (const language of ['de', 'en', 'ru']) {
      const markup = renderCalculationHelp(activity, translator(language));
      assert.ok(markup.includes('activity-formula-equation'));
      assert.ok(markup.includes(language === 'de' ? 'Formelhilfe' : language === 'en' ? 'Formula guide' : 'Подсказка по формуле'));
      assert.ok(markup.includes('activity-formula-symbols'));
      assert.ok(!markup.includes('calculationHint_'), `untranslated clue for level ${level.id} (${language})`);
      assert.ok(!markup.includes('calculationSymbol_'), `untranslated symbol for level ${level.id} (${language})`);
      assert.ok(!markup.includes(MESSAGES[language].calculationSymbolUnknown.split('{symbol}')[0]), `unknown formula symbol on level ${level.id} (${language})`);
    }
  }
  assert.ok(formulas.size >= 20, `expected broad formula coverage, got ${formulas.size}`);
});

test('formula help uses intermediate relationships for multistep electrical calculations', () => {
  const guides = Object.values(FORMULA_REFERENCES);
  assert.ok(guides.some(guide => guide.relation === 'calculationRelation_seriesCurrent'));
  assert.ok(guides.some(guide => guide.relation === 'calculationRelation_parallelCurrent'));
  assert.ok(guides.some(guide => guide.relation === 'calculationRelation_parallelResistance'));
  assert.ok(guides.some(guide => guide.relation === 'calculationRelation_transformer'));
  assert.ok(guides.some(guide => guide.relation === 'calculationRelation_energy'));
});

test('advanced induction and transformer calculations explain scope and required quantities', () => {
  const induction = campaign.levels.find(level => formulaKey(level.activities.calculate.formula).includes('ΔΦ')).activities.calculate;
  const inductionHelp = renderCalculationHelp(induction, translator('en'));
  assert.ok(inductionHelp.includes('Faraday’s law'));
  assert.ok(inductionHelp.includes('webers (Wb)'));
  assert.ok(inductionHelp.includes('seconds (s)'));

  const transformer = campaign.levels.find(level => formulaKey(level.activities.calculate.formula).includes('N2/N1')).activities.calculate;
  const transformerHelp = renderCalculationHelp(transformer, translator('de'));
  assert.ok(transformerHelp.includes('Wechselstrom'));
  assert.ok(transformerHelp.includes('Windungszahlen'));
});

test('new calculation guidance has no accidental Cyrillic in German or English entries', () => {
  for (const language of ['de', 'en']) {
    for (const [key, value] of Object.entries(MESSAGES[language])) {
      if (key.startsWith('calculation')) assert.ok(!/[А-Яа-яЁё]/.test(value), `${key} has mixed-language ${language} text`);
    }
  }
});

test('custom formulas remain visible, receive generic guidance and are escaped', () => {
  const activity = {formula: '<img src=x onerror=alert(1)>', answer: 42};
  const markup = renderCalculationHelp(activity, translator('en'));
  assert.ok(markup.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!markup.includes('<img'));
  assert.ok(markup.includes(MESSAGES.en.calculationHint_generic));
  assert.ok(!markup.includes('42'));
});

test('missing or oversized formulas provide safe guidance instead of rendering unbounded text', () => {
  for (const activity of [{}, {formula: 'x'.repeat(241)}]) {
    const markup = renderCalculationHelp(activity, translator('en'));
    assert.ok(markup.includes(MESSAGES.en.calculationFormulaMissing));
    assert.ok(markup.includes(MESSAGES.en.calculationHint_generic));
    assert.ok(!markup.includes('x'.repeat(100)));
  }
});