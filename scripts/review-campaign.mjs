import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const campaignPath = path.join(root, 'src/game/campaign.json');
const reviewPath = path.join(root, 'src/game/content-review.json');
const campaign = JSON.parse(fs.readFileSync(campaignPath, 'utf8'));
const reviewedContent = fs.existsSync(reviewPath)
  ? JSON.parse(fs.readFileSync(reviewPath, 'utf8'))
  : {version: 1, levels: []};

const calculationPrompts = {
  current: {
    de: 'Berechne die Stromstärke I mit I = U / R. Gib das Ergebnis in A ein.',
    en: 'Calculate current I using I = U / R. Enter the result in A.',
    ru: 'Вычисли силу тока I по формуле I = U / R. Введи результат в А.',
  },
  resistance: {
    de: 'Berechne den Widerstand R mit R = U / I. Gib das Ergebnis in Ω ein.',
    en: 'Calculate resistance R using R = U / I. Enter the result in Ω.',
    ru: 'Вычисли сопротивление R по формуле R = U / I. Введи результат в Ω.',
  },
  voltage: {
    de: 'Berechne die Spannung U mit U = R × I. Gib das Ergebnis in V ein.',
    en: 'Calculate voltage U using U = R × I. Enter the result in V.',
    ru: 'Вычисли напряжение U по формуле U = R × I. Введи результат в В.',
  },
  power: {
    de: 'Berechne die elektrische Leistung P mit P = U × I. Gib das Ergebnis in W ein.',
    en: 'Calculate electrical power P using P = U × I. Enter the result in W.',
    ru: 'Вычисли электрическую мощность P по формуле P = U × I. Введи результат в Вт.',
  },
  energy: {
    de: 'Berechne die elektrische Energie E mit E = P × t. Gib das Ergebnis in J ein.',
    en: 'Calculate electrical energy E using E = P × t. Enter the result in J.',
    ru: 'Вычисли электрическую энергию E по формуле E = P × t. Введи результат в Дж.',
  },
  time: {
    de: 'Berechne die idealisierte Laufzeit t mit t = Q / I. Gib das Ergebnis in s ein.',
    en: 'Calculate the idealized runtime t using t = Q / I. Enter the result in s.',
    ru: 'Вычисли идеальное время работы t по формуле t = Q / I. Введи результат в с.',
  },
};

const explicitReviewIds = new Set([28, 63, 64, 75, 84, 89, 90]);
const localizedFields = ['title', 'description', 'instructions', 'objectives', 'learningObjectives', 'hints'];
const hasStableReference = level => localizedFields.some(field => {
  const value = level[field];
  const texts = Array.isArray(value) ? value.flatMap(item => Object.values(item || {})) : Object.values(value || {});
  return texts.some(text => typeof text === 'string' && /\b[rcl]\d+\b/i.test(text));
});

const affectedLevels = campaign.levels.filter(level => level.calculation || explicitReviewIds.has(level.id) || hasStableReference(level));
const snapshotIds = new Set(reviewedContent.levels.map(level => level.id));
for (const level of affectedLevels) {
  if (!snapshotIds.has(level.id)) reviewedContent.levels.push(structuredClone(level));
}
reviewedContent.levels.sort((a, b) => a.id - b.id);

function updateText(level, field, language, index, value) {
  if (Array.isArray(level[field])) level[field][index][language] = value;
  else level[field][language] = value;
}

for (const level of campaign.levels) {
  if (level.calculation) {
    const prompt = calculationPrompts[level.calculation.quantity];
    if (!prompt) throw new Error(`Missing localized calculation prompt for level ${level.id}`);
    level.calculation.prompt = structuredClone(prompt);
  }
  for (const field of localizedFields) {
    const content = level[field];
    if (!content) continue;
    const texts = Array.isArray(content) ? content : [content];
    for (const entry of texts) {
      for (const language of ['de', 'en', 'ru']) {
        if (typeof entry?.[language] === 'string') {
          entry[language] = entry[language].replace(/\br(\d+)\b/gi, (_, index) => `R${index}`);
        }
      }
    }
  }
}

const byId = new Map(campaign.levels.map(level => [level.id, level]));
Object.assign(byId.get(28).instructions, {
  de: 'Stelle den Widerstand so ein, dass durch die 100-Ω-Lampe bei 9 V ein Strom von 30 mA fließt.',
  en: 'Adjust the resistance so the 100 Ω lamp carries 30 mA at 9 V.',
  ru: 'Настрой сопротивление так, чтобы через лампу 100 Ом при 9 В шёл ток 30 мА.',
});
Object.assign(byId.get(63).instructions, {
  de: 'Wähle den 20-V-Bereich und miss die an den Widerstand angelegte Spannung von 12 V.',
  en: 'Select the 20 V range and measure the 12 V across the resistor.',
  ru: 'Выбери диапазон 20 В и измерь напряжение 12 В на резисторе.',
});
Object.assign(byId.get(64).description, {
  de: 'Der virtuelle Schutzschalter prüft den Strom bei jeder Berechnung und löst bei Überstrom sofort aus. Eine reale Zeit-Strom-Kennlinie wird nicht modelliert.',
  en: 'The virtual breaker checks current on each circuit solve and trips immediately on overload. It does not model a real time-current trip curve.',
  ru: 'Виртуальный выключатель проверяет ток при каждом расчёте цепи и сразу срабатывает при перегрузке. Реальная времятоковая характеристика не моделируется.',
});

updateText(byId.get(75), 'hints', 'de', 2, 'Setze die Beleuchtungsstärke auf 1 und verbinde Sensor und Lampe in Reihe.');
updateText(byId.get(75), 'hints', 'en', 2, 'Set the light level to 1 and wire the sensor and lamp in series.');
updateText(byId.get(75), 'hints', 'ru', 2, 'Установи уровень освещённости 1 и соедини датчик с лампой последовательно.');

updateText(byId.get(84), 'instructions', 'de', 0, 'Stelle die Nennspannung auf 12 V und die Beleuchtungsstärke auf 0,5; verbinde dann 300 Ω.');
updateText(byId.get(84), 'instructions', 'en', 0, 'Set the nominal voltage to 12 V and the light level to 0.5, then connect 300 Ω.');
updateText(byId.get(84), 'hints', 'de', 2, 'Stelle 12 V und eine Beleuchtungsstärke von 0,5 ein; verwende eine Last von 300 Ω.');
updateText(byId.get(84), 'hints', 'en', 2, 'Set 12 V and a light level of 0.5; use a 300 Ω load.');
updateText(byId.get(84), 'hints', 'ru', 2, 'Установи 12 В и уровень освещённости 0,5; используй нагрузку 300 Ом.');

updateText(byId.get(89), 'instructions', 'de', 0, 'Stelle die Nennspannung auf 12 V und die Beleuchtungsstärke auf 0,75; verbinde eine Last von 300 Ω.');
updateText(byId.get(89), 'instructions', 'en', 0, 'Set the nominal voltage to 12 V and the light level to 0.75; connect a 300 Ω load.');
updateText(byId.get(89), 'instructions', 'ru', 0, 'Установи номинальное напряжение 12 В и уровень освещённости 0,75; подключи нагрузку 300 Ом.');

updateText(byId.get(90), 'instructions', 'de', 0, 'Versorge Motor, Spule und Heizwiderstand mit je 600 Ω parallel aus der 12-V-Solarmodellquelle bei einer Beleuchtungsstärke von 0,75.');
updateText(byId.get(90), 'instructions', 'en', 0, 'Supply a 600 Ω motor, coil and heater in parallel from the 12 V solar model at a light level of 0.75.');
updateText(byId.get(90), 'instructions', 'ru', 0, 'Подключи параллельно двигатель, катушку и нагреватель по 600 Ом к модели солнечного источника 12 В при уровне освещённости 0,75.');

fs.writeFileSync(campaignPath, `${JSON.stringify(campaign, null, 2)}\n`);
fs.writeFileSync(reviewPath, `${JSON.stringify(reviewedContent, null, 2)}\n`);
console.log(`Reviewed ${affectedLevels.length} campaign lessons; ${campaign.levels.filter(level => level.calculation).length} now have localized calculation prompts.`);