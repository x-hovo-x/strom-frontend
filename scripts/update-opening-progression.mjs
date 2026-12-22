import {readFile, writeFile} from 'node:fs/promises';

const campaignPath = new URL('../src/game/campaign.json', import.meta.url);
const campaign = JSON.parse(await readFile(campaignPath, 'utf8'));
const levels = new Map(campaign.levels.map(level => [level.id, level]));

if (campaign.levels.length !== 100 || [...levels.keys()].some((id, index) => id !== index + 1)) {
  throw new Error('Expected the existing ordered 100-level campaign; no changes written.');
}

const localized = (de, en, ru) => ({de, en, ru});

const repair = levels.get(2);
repair.title = localized('Repariere den Stromkreis', 'Repair the circuit', 'Почини цепь');
repair.description = localized('Ein Draht ist bereits verbunden. Finde den fehlenden Rückweg.', 'One wire is already connected. Find the missing return path.', 'Один провод уже подключён. Найди недостающий обратный путь.');
repair.instructions = localized('Repariere den begonnenen Stromkreis. Lass die vorhandene Verbindung bestehen und ergänze den fehlenden Draht.', 'Repair the started circuit. Keep the existing connection and add the missing wire.', 'Почини начатую цепь. Оставь готовое соединение и добавь недостающий провод.');
repair.objectives = localized('Die Lampe leuchtet, sobald Hin- und Rückweg geschlossen sind.', 'The lamp lights when both the outgoing and return paths are complete.', 'Лампа загорится, когда прямой и обратный пути будут замкнуты.');
repair.hints = [
  localized('Strom fließt nur in einem geschlossenen Kreis.', 'Current flows only in a closed loop.', 'Ток течёт только в замкнутой цепи.'),
  localized('Verfolge den Weg vom einen Batteriepol durch die Lampe bis zum anderen Pol.', 'Trace the path from one battery terminal, through the bulb, to the other terminal.', 'Проследи путь от одного полюса батареи через лампу к другому полюсу.'),
  localized('Verbinde den noch freien Lampenanschluss mit dem freien Batteriepol.', "Connect the bulb's unconnected terminal to the battery's free terminal.", 'Соедини свободный вывод лампы со свободным полюсом батареи.'),
];
repair.starter.wires = [{id: 'existing-lead', from: 'source:p', to: 'load:p'}];

const switchMission = levels.get(3);
switchMission.title = localized('Schalte das Licht ein und aus', 'Switch the light on and off', 'Включай и выключай свет');
switchMission.description = localized('Ein Schalter soll die Lampe wirklich steuern, nicht umgehen.', 'A switch must control the lamp, not be bypassed.', 'Выключатель должен управлять лампой, а не обходить её.');
switchMission.instructions = localized('Baue den Schalter in Reihe ein. Schließe ihn und prüfe, dass die Lampe leuchtet; öffne ihn und prüfe, dass sie ausgeht.', 'Put the switch in series. Close it and check that the lamp lights; open it and check that it goes out.', 'Включи выключатель последовательно. Замкни его и проверь, что лампа горит; разомкни и проверь, что она гаснет.');
switchMission.objectives = localized('Der geschlossene Schalter lässt Strom zur Lampe fließen; der offene unterbricht genau diesen Weg.', 'The closed switch lets current reach the lamp; opening it interrupts that same path.', 'Замкнутый выключатель пропускает ток к лампе, а разомкнутый прерывает именно этот путь.');
switchMission.validationRules = switchMission.validationRules.filter(rule => rule.kind !== 'switchControl');
switchMission.validationRules.push({kind: 'switchControl', componentId: 'control', targetComponentId: 'load'});

const prediction = levels.get(4);
prediction.title = localized('Erst vorhersagen: Stromstärke', 'Predict first: current', 'Сначала предскажи силу тока');
prediction.description = localized('Berechne den Strom, bevor du die Schaltung simulierst.', 'Calculate the current before running the circuit.', 'Рассчитай ток до запуска симуляции цепи.');
prediction.instructions = localized('Die Quelle liefert 6 V und die Lampe hat 200 Ω. Gib zuerst deine Vorhersage in Ampere ein und bestätige sie; baue danach den Stromkreis und vergleiche.', 'The source is 6 V and the lamp is 200 Ω. Enter and confirm your prediction in amperes first; then build the circuit and compare.', 'Источник даёт 6 В, сопротивление лампы — 200 Ом. Сначала введи и подтверди прогноз в амперах, затем собери цепь и сравни результат.');
prediction.objectives = localized('Verwende I = U / R. Die richtige Vorhersage und ein funktionierender Stromkreis sind beide erforderlich.', 'Use I = U / R. Both the correct prediction and a working circuit are required.', 'Используй I = U / R. Для выполнения нужны и правильный прогноз, и работающая цепь.');
prediction.hints = [
  localized('Du kennst die Spannung U und den Widerstand R. Gesucht ist die Stromstärke I.', 'You know voltage U and resistance R. The unknown is current I.', 'Известны напряжение U и сопротивление R. Нужно найти силу тока I.'),
  localized('Das Ohmsche Gesetz lautet I = U / R. Setze Volt und Ohm ein.', "Ohm's law gives I = U / R. Substitute volts and ohms.", 'По закону Ома I = U / R. Подставь вольты и омы.'),
  localized('I = 6 V / 200 Ω = 0,03 A = 30 mA.', 'I = 6 V / 200 Ω = 0.03 A = 30 mA.', 'I = 6 В / 200 Ом = 0,03 А = 30 мА.'),
];
prediction.calculation = {
  quantity: 'current',
  prompt: localized('Welche Stromstärke erwartest du? (A)', 'What current do you predict? (A)', 'Какую силу тока ты прогнозируешь? (А)'),
  answer: 0.03,
  tolerance: 0.001,
  unit: 'A',
};

const measurement = levels.get(5);
measurement.title = localized('Strom messen', 'Measure the current', 'Измерь силу тока');
measurement.description = localized('Ein Amperemeter muss in Reihe liegen, damit es den Strom im Lampenzweig misst.', 'An ammeter must be in series to measure current through the lamp branch.', 'Амперметр подключают последовательно, чтобы измерить ток в ветви лампы.');
measurement.instructions = localized('Die Lampe ist bereits eingeschaltet. Füge das Amperemeter in Reihe ein: wähle den Draht zwischen Batterie und Lampe und verschiebe ein Drahtende zum Messgerät. Verbinde den freien Anschluss wieder mit der Lampe.', 'The lamp circuit is already closed. Insert the ammeter in series: select the wire between battery and lamp and move one wire end to the meter. Connect the freed terminal to the meter’s other terminal.', 'Цепь лампы уже замкнута. Включи амперметр последовательно: выбери провод между батареей и лампой и перенеси его конец к прибору. Соедини освободившийся вывод со второй клеммой амперметра.');
measurement.objectives = localized('Das Amperemeter liegt in Reihe mit der Lampe und zeigt etwa 0,09 A.', 'The ammeter is in series with the lamp and reads about 0.09 A.', 'Амперметр подключён последовательно с лампой и показывает около 0,09 А.');
measurement.requiredComponents = {battery: 1, bulb: 1, ammeter: 1};
measurement.availableComponents = ['battery', 'bulb', 'ammeter'];
measurement.starter.components = [
  {id: 'source', type: 'battery', x: 120, y: 220, rotation: 0, params: {voltage: 9}},
  {id: 'load', type: 'bulb', x: 420, y: 220, rotation: 0, params: {resistance: 100}},
  {id: 'meter', type: 'ammeter', x: 700, y: 220, rotation: 0, params: {}},
];
measurement.starter.wires = [
  {id: 'source-lead', from: 'source:p', to: 'load:p'},
  {id: 'return-lead', from: 'load:n', to: 'source:n'},
];
measurement.validationRules = [
  {kind: 'powered', type: 'bulb', count: 1},
  {kind: 'meterPlacement', componentId: 'meter', targetComponentId: 'load', mode: 'current'},
  {kind: 'branchCurrent', componentId: 'meter', value: 0.09, tolerance: 0.002},
];

const design = levels.get(6);
design.title = localized('Entwirf den gewünschten Strom', 'Design for a target current', 'Настрой цепь на нужный ток');
design.description = localized('Berechne den benötigten Widerstand und stelle ihn ein.', 'Calculate and set the resistance you need.', 'Рассчитай и установи нужное сопротивление.');
design.instructions = localized('Bei 9 V soll ein Strom von 0,03 A fließen. Berechne zuerst den Widerstand, bestätige deine Vorhersage und stelle dann den Widerstand ein.', 'At 9 V, the target current is 0.03 A. Calculate the resistance first, confirm your prediction, then set the resistor.', 'При напряжении 9 В нужен ток 0,03 А. Сначала рассчитай сопротивление, подтверди прогноз, затем настрой резистор.');
design.objectives = localized('Die Vorhersage muss stimmen; die gebaute Schaltung muss 0,03 A und 300 Ω erreichen.', 'The prediction must be correct; the built circuit must reach 0.03 A and 300 Ω.', 'Прогноз должен быть правильным; собранная цепь должна обеспечивать 0,03 А и 300 Ом.');
design.hints = [
  localized('Gesucht ist R; bekannt sind Spannung U und gewünschter Strom I.', 'The unknown is R; you know voltage U and target current I.', 'Нужно найти R; известны напряжение U и требуемый ток I.'),
  localized('Forme U = R × I um: R = U / I.', 'Rearrange U = R × I to get R = U / I.', 'Преобразуй U = R × I: получится R = U / I.'),
  localized('R = 9 V / 0,03 A = 300 Ω.', 'R = 9 V / 0.03 A = 300 Ω.', 'R = 9 В / 0,03 А = 300 Ом.'),
];
design.requiredComponents = {battery: 1, resistor: 1};
design.availableComponents = ['battery', 'resistor'];
design.starter.components = [
  {id: 'source', type: 'battery', x: 120, y: 220, rotation: 0, params: {voltage: 9}},
  {id: 'load', type: 'resistor', x: 420, y: 220, rotation: 0, params: {resistance: 200}},
];
design.starter.wires = [];
design.validationRules = [
  {kind: 'powered', type: 'resistor', count: 1},
  {kind: 'sourceCurrent', value: 0.03, tolerance: 0.001},
  {kind: 'equivalentResistance', value: 300, tolerance: 10},
];
design.calculation = {
  quantity: 'resistance',
  prompt: localized('Welcher Widerstand ist nötig? (Ω)', 'What resistance is required? (Ω)', 'Какое сопротивление требуется? (Ом)'),
  answer: 300,
  tolerance: 1,
  unit: 'Ω',
};

for (let id = 7; id <= 10; id++) {
  const practice = levels.get(id);
  practice.optionalPractice = true;
  practice.prerequisites = [6];
}
levels.get(11).prerequisites = [6];

await writeFile(campaignPath, `${JSON.stringify(campaign, null, 2)}\n`);
console.log('Updated opening campaign path: missions 1–6 required, missions 7–10 optional practice.');