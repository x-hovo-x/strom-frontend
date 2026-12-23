import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'src/game/campaign.json');
const campaign = JSON.parse(fs.readFileSync(file, 'utf8'));
const tr = (de, en, ru) => ({de, en, ru});
const round = value => Math.round(value * 10000) / 10000;

function calculation(level) {
  const c = level.chapterId;
  const i = level.id % 4;
  const variant = (level.id - 1) % 10;
  const u = [6, 9, 12, 9][i] + [0, 0.5, 1][variant % 3];
  const r1 = [100, 150, 220, 330][i] + [0, 50, 100][variant % 3];
  const r2 = [200, 300, 470, 680][(i + 1) % 4] + [0, 100, 200][variant % 3];
  let title;
  let prompt;
  let formula;
  let unit;
  let answer;
  let tolerance;
  let values;
  let hints;
  if (c === 1 && level.id % 4 === 0) {
    title = tr('Berechne die Stromstärke', 'Calculate the current', 'Рассчитай силу тока');
    prompt = tr(`Eine ideale ${u}-V-Quelle ist mit einem ${r1}-Ω-Widerstand verbunden. Welche Stromstärke fließt?`, `An ideal ${u} V source is connected to a ${r1} Ω resistor. What current flows?`, `Источник ${u} В подключён к резистору ${r1} Ом. Какова сила тока?`);
    formula = 'I = U / R'; unit = 'A'; answer = round(u / r1); tolerance = 0.0002; values = {voltage: u, resistance: r1};
    hints = [tr('Gesucht ist I; bekannt sind U und R.', 'Find I; U and R are known.', 'Нужно найти I; известны U и R.'), tr('Verwende das Ohmsche Gesetz: I = U / R.', 'Use Ohm’s law: I = U / R.', 'Используй закон Ома: I = U / R.'), tr(`${u} V / ${r1} Ω = ${answer} A.`, `${u} V / ${r1} Ω = ${answer} A.`, `${u} В / ${r1} Ом = ${answer} А.`)];
  } else if (c === 1 && level.id % 4 === 1) {
    const amps = [0.02, 0.03, 0.04, 0.05][i];
    answer = round(amps * r1);
    title = tr('Spannung aus Stromstärke und Widerstand', 'Find voltage from current and resistance', 'Найди напряжение по току и сопротивлению');
    prompt = tr(`Durch einen ${r1}-Ω-Widerstand fließen ${amps} A. Welche Spannung liegt an?`, `A ${r1} Ω resistor carries ${amps} A. What voltage is across it?`, `Через резистор ${r1} Ом течёт ток ${amps} А. Каково напряжение на нём?`);
    formula = 'U = R × I'; unit = 'V'; tolerance = 0.01; values = {resistance: r1, current: amps};
    hints = [tr('Spannung wird in Volt (V) gemessen.', 'Voltage is measured in volts (V).', 'Напряжение измеряется в вольтах (В).'), tr('Verwende U = R × I.', 'Use U = R × I.', 'Используй U = R × I.'), tr(`${r1} Ω × ${amps} A = ${answer} V.`, `${r1} Ω × ${amps} A = ${answer} V.`, `${r1} Ом × ${amps} А = ${answer} В.`)];
  } else if (c === 1 && level.id % 4 === 2) {
    const current = [0.02, 0.03, 0.04, 0.05][i];
    answer = round(u / current);
    title = tr('Widerstand mit dem Ohmschen Gesetz', 'Find resistance using Ohm’s law', 'Найди сопротивление по закону Ома');
    prompt = tr(`An einem Bauteil liegen ${u} V an; es fließen ${current} A. Welchen Widerstand hat es?`, `A component has ${u} V across it and carries ${current} A. What is its resistance?`, `На элементе ${u} В, через него течёт ${current} А. Каково его сопротивление?`);
    formula = 'R = U / I'; unit = 'Ω'; tolerance = 0.02; values = {voltage: u, current};
    hints = [tr('Widerstand beschreibt, wie stark ein Bauteil den Strom begrenzt.', 'Resistance describes how strongly a component limits current.', 'Сопротивление показывает, насколько элемент ограничивает ток.'), tr('Stelle U = R × I nach R um: R = U / I.', 'Rearrange U = R × I to find R: R = U / I.', 'Вырази R из U = R × I: R = U / I.'), tr(`${u} V / ${current} A = ${answer} Ω.`, `${u} V / ${current} A = ${answer} Ω.`, `${u} В / ${current} А = ${answer} Ом.`)];
  } else if (c === 1) {
    answer = round(u / (r1 + r2));
    title = tr('Strom in einer Reihenschaltung', 'Current in a series circuit', 'Ток в последовательной цепи');
    prompt = tr(`Ein ${r1}-Ω- und ein ${r2}-Ω-Widerstand liegen in Reihe an ${u} V. Wie groß ist der Strom?`, `${r1} Ω and ${r2} Ω resistors are in series across ${u} V. What current flows?`, `Резисторы ${r1} Ом и ${r2} Ом соединены последовательно с источником ${u} В. Каков ток?`);
    formula = 'I = U / (R1 + R2)'; unit = 'A'; tolerance = 0.0002; values = {voltage: u, resistance1: r1, resistance2: r2};
    hints = [tr('In Reihe addieren sich die Widerstände.', 'Resistances add in series.', 'При последовательном соединении сопротивления складываются.'), tr('Berechne zuerst R_gesamt, dann I = U / R_gesamt.', 'First find R_total, then I = U / R_total.', 'Сначала найди R_общ, затем I = U / R_общ.'), tr(`${u} V / (${r1} Ω + ${r2} Ω) = ${answer} A.`, `${u} V / (${r1} Ω + ${r2} Ω) = ${answer} A.`, `${u} В / (${r1} Ом + ${r2} Ом) = ${answer} А.`)];
  } else if (c === 2) {
    const amps = [0.02, 0.03, 0.04, 0.05][i];
    answer = round(amps * r1);
    title = tr('Spannung aus Stromstärke und Widerstand', 'Find voltage from current and resistance', 'Найди напряжение по току и сопротивлению');
    prompt = tr(`Durch einen ${r1}-Ω-Widerstand fließen ${amps} A. Welche Spannung liegt an?`, `A ${r1} Ω resistor carries ${amps} A. What voltage is across it?`, `Через резистор ${r1} Ом течёт ток ${amps} А. Каково напряжение на нём?`);
    formula = 'U = R × I'; unit = 'V'; tolerance = 0.01; values = {resistance: r1, current: amps};
    hints = [tr('Spannung wird in Volt (V) gemessen.', 'Voltage is measured in volts (V).', 'Напряжение измеряется в вольтах (В).'), tr('Verwende U = R × I.', 'Use U = R × I.', 'Используй U = R × I.'), tr(`${r1} Ω × ${amps} A = ${answer} V.`, `${r1} Ω × ${amps} A = ${answer} V.`, `${r1} Ом × ${amps} А = ${answer} В.`)];
  } else if (c === 3) {
    const current = [0.02, 0.03, 0.04, 0.05][i];
    answer = round(u / current);
    title = tr('Widerstand mit dem Ohmschen Gesetz', 'Find resistance using Ohm’s law', 'Найди сопротивление по закону Ома');
    prompt = tr(`An einem Bauteil liegen ${u} V an; es fließen ${current} A. Welchen Widerstand hat es?`, `A component has ${u} V across it and carries ${current} A. What is its resistance?`, `На элементе ${u} В, через него течёт ${current} А. Каково его сопротивление?`);
    formula = 'R = U / I'; unit = 'Ω'; tolerance = 0.02; values = {voltage: u, current};
    hints = [tr('Widerstand beschreibt, wie stark ein Bauteil den Strom begrenzt.', 'Resistance describes how strongly a component limits current.', 'Сопротивление показывает, насколько элемент ограничивает ток.'), tr('Stelle U = R × I nach R um: R = U / I.', 'Rearrange U = R × I to find R: R = U / I.', 'Вырази R из U = R × I: R = U / I.'), tr(`${u} V / ${current} A = ${answer} Ω.`, `${u} V / ${current} A = ${answer} Ω.`, `${u} В / ${current} А = ${answer} Ом.`)];
  } else if (c === 4 && i === 0) {
    title = tr('Gesamtwiderstand in Reihe', 'Total resistance in series', 'Общее сопротивление при последовательном соединении');
    prompt = tr(`${r1} Ω und ${r2} Ω sind in Reihe geschaltet. Wie groß ist der Gesamtwiderstand?`, `${r1} Ω and ${r2} Ω are connected in series. What is the total resistance?`, `${r1} Ом и ${r2} Ом соединены последовательно. Чему равно общее сопротивление?`);
    formula = 'R_total = R1 + R2'; unit = 'Ω'; answer = r1 + r2; tolerance = 0; values = {resistance1: r1, resistance2: r2};
    hints = [tr('Durch alle Bauteile fließt derselbe Strom.', 'The same current flows through every component.', 'Через все элементы течёт одинаковый ток.'), tr('Addiere die Einzelwiderstände.', 'Add the individual resistances.', 'Сложи сопротивления.'), tr(`${r1} Ω + ${r2} Ω = ${answer} Ω.`, `${r1} Ω + ${r2} Ω = ${answer} Ω.`, `${r1} Ом + ${r2} Ом = ${answer} Ом.`)];
  } else if (c === 4 && i === 1) {
    const voltage = round(u * r1 / (r1 + r2));
    answer = voltage;
    title = tr('Spannungsteilung in Reihe', 'Voltage division in series', 'Распределение напряжения при последовательном соединении');
    prompt = tr(`Zwei Widerstände ${r1} Ω und ${r2} Ω liegen in Reihe an ${u} V. Welche Spannung liegt am ersten Widerstand?`, `Two resistors, ${r1} Ω and ${r2} Ω, are in series across ${u} V. What voltage is across the first resistor?`, `Резисторы ${r1} Ом и ${r2} Ом соединены последовательно с источником ${u} В. Какое напряжение на первом резисторе?`);
    formula = 'U1 = U × R1 / (R1 + R2)'; unit = 'V'; tolerance = 0.02; values = {voltage: u, resistance1: r1, resistance2: r2};
    hints = [tr('In einer Reihenschaltung teilt sich die Spannung auf.', 'Voltage is divided across series components.', 'В последовательной цепи напряжение распределяется между элементами.'), tr('Der größere Widerstand erhält den größeren Spannungsanteil.', 'The larger resistance receives the larger share of voltage.', 'На большем сопротивлении падает большая часть напряжения.'), tr(`${u} V × ${r1} Ω / (${r1} Ω + ${r2} Ω) = ${answer} V.`, `${u} V × ${r1} Ω / (${r1} Ω + ${r2} Ω) = ${answer} V.`, `${u} В × ${r1} Ом / (${r1} Ом + ${r2} Ом) = ${answer} В.`)];
  } else if (c === 4 && i === 2) {
    answer = round(u / (r1 + r2));
    title = tr('Reihenstrom bestimmen', 'Find series current', 'Найди ток в последовательной цепи');
    prompt = tr(`Eine ${u}-V-Quelle speist ${r1} Ω und ${r2} Ω in Reihe. Wie groß ist der gemeinsame Strom?`, `A ${u} V source feeds ${r1} Ω and ${r2} Ω in series. What is the shared current?`, `Источник ${u} В питает резисторы ${r1} Ом и ${r2} Ом последовательно. Найди общий ток.`);
    formula = 'I = U / (R1 + R2)'; unit = 'A'; tolerance = 0.0002; values = {voltage: u, resistance1: r1, resistance2: r2};
    hints = [tr('In Reihe ist die Stromstärke durch beide Widerstände gleich.', 'In series, both resistors carry the same current.', 'При последовательном соединении через оба резистора течёт одинаковый ток.'), tr('Addiere zuerst die Widerstände und teile dann U durch R_gesamt.', 'Add the resistances first, then divide U by R_total.', 'Сначала сложи сопротивления, затем раздели U на R_общ.'), tr(`${u} V / (${r1} Ω + ${r2} Ω) = ${answer} A.`, `${u} V / (${r1} Ω + ${r2} Ω) = ${answer} A.`, `${u} В / (${r1} Ом + ${r2} Ом) = ${answer} А.`)];
  } else if (c === 4) {
    const current = u / (r1 + r2);
    answer = round(current * current * r2);
    title = tr('Leistung am Reihenwiderstand', 'Power in a series resistor', 'Мощность на резисторе в последовательной цепи');
    prompt = tr(`In einer Reihenschaltung aus ${r1} Ω und ${r2} Ω an ${u} V: Welche Leistung wird im zweiten Widerstand umgesetzt?`, `In a series circuit of ${r1} Ω and ${r2} Ω across ${u} V, how much power is dissipated by the second resistor?`, `В последовательной цепи ${r1} Ом и ${r2} Ом при ${u} В: какая мощность выделяется на втором резисторе?`);
    formula = 'P2 = I² × R2'; unit = 'W'; tolerance = 0.0002; values = {voltage: u, resistance1: r1, resistance2: r2};
    hints = [tr('Durch beide Bauteile fließt derselbe Strom.', 'The same current flows through both components.', 'Через оба элемента течёт одинаковый ток.'), tr('Berechne I = U / (R1 + R2), danach P2 = I² × R2.', 'Find I = U / (R1 + R2), then P2 = I² × R2.', 'Найди I = U / (R1 + R2), затем P2 = I² × R2.'), tr(`I ≈ ${round(current)} A; P2 = ${answer} W.`, `I ≈ ${round(current)} A; P2 = ${answer} W.`, `I ≈ ${round(current)} А; P2 = ${answer} Вт.`)];
  } else if (c === 5 && i === 0) {
    answer = round(1 / (1 / r1 + 1 / r2));
    title = tr('Ersatzwiderstand parallel', 'Equivalent resistance in parallel', 'Эквивалентное сопротивление параллельной цепи');
    prompt = tr(`${r1} Ω und ${r2} Ω liegen parallel. Berechne den Ersatzwiderstand.`, `${r1} Ω and ${r2} Ω are in parallel. Calculate the equivalent resistance.`, `${r1} Ом и ${r2} Ом соединены параллельно. Найди эквивалентное сопротивление.`);
    formula = '1 / R_total = 1 / R1 + 1 / R2'; unit = 'Ω'; tolerance = 0.01; values = {resistance1: r1, resistance2: r2};
    hints = [tr('Jeder parallele Zweig hat dieselbe Spannung.', 'Each parallel branch has the same voltage.', 'Напряжение на параллельных ветвях одинаково.'), tr('Nutze 1/R_total = 1/R1 + 1/R2.', 'Use 1/R_total = 1/R1 + 1/R2.', 'Используй 1/R_общ = 1/R1 + 1/R2.'), tr(`Der Ersatzwiderstand ist etwa ${answer} Ω.`, `The equivalent resistance is about ${answer} Ω.`, `Эквивалентное сопротивление примерно равно ${answer} Ом.`)];
  } else if (c === 5 && i === 1) {
    const current = round(u / r1);
    answer = current;
    title = tr('Strom in einem Parallelzweig', 'Current in a parallel branch', 'Ток в параллельной ветви');
    prompt = tr(`Ein ${r1}-Ω-Zweig liegt parallel an ${u} V. Welche Stromstärke fließt in diesem Zweig?`, `A ${r1} Ω branch is connected in parallel across ${u} V. What branch current flows?`, `Ветвь с сопротивлением ${r1} Ом подключена параллельно к ${u} В. Найди ток этой ветви.`);
    formula = 'I_branch = U / R_branch'; unit = 'A'; tolerance = 0.0002; values = {voltage: u, resistance: r1};
    hints = [tr('Jeder ideale Parallelzweig hat die Quellspannung.', 'Each ideal parallel branch has the source voltage.', 'На каждой идеальной параллельной ветви действует напряжение источника.'), tr('Wende das Ohmsche Gesetz nur auf diesen Zweig an.', 'Apply Ohm’s law to this branch only.', 'Примени закон Ома только к этой ветви.'), tr(`${u} V / ${r1} Ω = ${answer} A.`, `${u} V / ${r1} Ω = ${answer} A.`, `${u} В / ${r1} Ом = ${answer} А.`)];
  } else if (c === 5 && i === 2) {
    const branch1 = round(u / r1);
    const branch2 = round(u / r2);
    answer = round(branch1 + branch2);
    title = tr('Gesamtstrom der Parallelzweige', 'Total current in parallel branches', 'Общий ток параллельных ветвей');
    prompt = tr(`Zwei parallele Widerstände ${r1} Ω und ${r2} Ω liegen an ${u} V. Wie groß ist der Quellstrom?`, `Two parallel resistors, ${r1} Ω and ${r2} Ω, are across ${u} V. What is the source current?`, `Два параллельных резистора ${r1} Ом и ${r2} Ом подключены к ${u} В. Найди ток источника.`);
    formula = 'I_total = U / R1 + U / R2'; unit = 'A'; tolerance = 0.0003; values = {voltage: u, resistance1: r1, resistance2: r2};
    hints = [tr('Der Quellstrom ist die Summe der Zweigströme.', 'Source current is the sum of branch currents.', 'Ток источника равен сумме токов ветвей.'), tr('Berechne jeden Zweig mit I = U / R und addiere.', 'Find each branch current with I = U / R and add them.', 'Найди ток каждой ветви по I = U / R и сложи.'), tr(`${branch1} A + ${branch2} A = ${answer} A.`, `${branch1} A + ${branch2} A = ${answer} A.`, `${branch1} А + ${branch2} А = ${answer} А.`)];
  } else if (c === 5) {
    const current = round(u / r1) + round(u / r2);
    answer = round(u * current);
    title = tr('Leistung der Parallelschaltung', 'Power of a parallel circuit', 'Мощность параллельной цепи');
    prompt = tr(`Die Widerstände ${r1} Ω und ${r2} Ω liegen parallel an ${u} V. Welche Gesamtleistung nimmt die Schaltung auf?`, `Resistors ${r1} Ω and ${r2} Ω are in parallel across ${u} V. What total power does the circuit use?`, `Резисторы ${r1} Ом и ${r2} Ом соединены параллельно при ${u} В. Какова общая мощность цепи?`);
    formula = 'P_total = U × I_total'; unit = 'W'; tolerance = 0.02; values = {voltage: u, resistance1: r1, resistance2: r2};
    hints = [tr('Die Gesamtleistung ist die Summe der Zweigleistungen.', 'Total power is the sum of branch powers.', 'Общая мощность равна сумме мощностей ветвей.'), tr('Berechne zuerst den Gesamtstrom und dann P = U × I.', 'Find total current first, then use P = U × I.', 'Сначала найди общий ток, затем используй P = U × I.'), tr(`${u} V × ${current} A = ${answer} W.`, `${u} V × ${current} A = ${answer} W.`, `${u} В × ${current} А = ${answer} Вт.`)];
  } else if (c === 6 && i === 0) {
    const power = round(u * u / r1);
    const hours = 2 + level.id % 3;
    answer = round(power * hours);
    title = tr('Elektrische Energie berechnen', 'Calculate electrical energy', 'Рассчитай электрическую энергию');
    prompt = tr(`Ein Gerät nimmt ${power} W auf und läuft ${hours} h. Wie viel Energie verbraucht es in Wh?`, `A device uses ${power} W for ${hours} h. How much energy does it use in Wh?`, `Прибор мощностью ${power} Вт работает ${hours} ч. Сколько энергии он потребляет в Вт·ч?`);
    formula = 'E = P × t'; unit = 'Wh'; tolerance = 0.02; values = {power, durationHours: hours};
    hints = [tr('Energie hängt von Leistung und Betriebsdauer ab.', 'Energy depends on power and operating time.', 'Энергия зависит от мощности и времени работы.'), tr('Verwende E = P × t; Watt mal Stunde ergibt Wattstunde.', 'Use E = P × t; watts multiplied by hours gives watt-hours.', 'Используй E = P × t; ватт, умноженный на час, даёт ватт-час.'), tr(`${power} W × ${hours} h = ${answer} Wh.`, `${power} W × ${hours} h = ${answer} Wh.`, `${power} Вт × ${hours} ч = ${answer} Вт·ч.`)];
  } else if (c === 6 && i === 1) {
    const current = [0.2, 0.3, 0.4, 0.5][i];
    answer = round(u * current);
    title = tr('Leistung aus Spannung und Strom', 'Power from voltage and current', 'Мощность по напряжению и току');
    prompt = tr(`Ein Verbraucher arbeitet bei ${u} V und ${current} A. Welche elektrische Leistung nimmt er auf?`, `A load operates at ${u} V and ${current} A. What electrical power does it use?`, `Потребитель работает при ${u} В и ${current} А. Какую электрическую мощность он потребляет?`);
    formula = 'P = U × I'; unit = 'W'; tolerance = 0.01; values = {voltage: u, current};
    hints = [tr('Leistung beschreibt Energie pro Zeit.', 'Power describes energy per unit time.', 'Мощность — это энергия за единицу времени.'), tr('Multipliziere Spannung und Stromstärke.', 'Multiply voltage by current.', 'Умножь напряжение на силу тока.'), tr(`${u} V × ${current} A = ${answer} W.`, `${u} V × ${current} A = ${answer} W.`, `${u} В × ${current} А = ${answer} Вт.`)];
  } else if (c === 6 && i === 2) {
    const input = 100;
    const useful = 80;
    answer = useful / input * 100;
    title = tr('Wirkungsgrad berechnen', 'Calculate efficiency', 'Рассчитай КПД');
    prompt = tr(`Ein Gerät nimmt ${input} W auf und gibt ${useful} W als Nutzleistung ab. Wie groß ist sein Wirkungsgrad in Prozent?`, `A device takes ${input} W and delivers ${useful} W of useful power. What is its efficiency in percent?`, `Устройство потребляет ${input} Вт и отдаёт ${useful} Вт полезной мощности. Каков его КПД в процентах?`);
    formula = 'η = P_useful / P_input × 100%'; unit = '%'; tolerance = 0; values = {inputPower: input, usefulPower: useful};
    hints = [tr('Der Wirkungsgrad vergleicht Nutzleistung mit Eingangsleistung.', 'Efficiency compares useful power to input power.', 'КПД сравнивает полезную и входную мощность.'), tr('Teile P_nutz durch P_zu und multipliziere mit 100%.', 'Divide P_useful by P_input and multiply by 100%.', 'Раздели P_полезн на P_вход и умножь на 100%.'), tr(`${useful} W / ${input} W × 100% = ${answer}%.`, `${useful} W / ${input} W × 100% = ${answer}%.`, `${useful} Вт / ${input} Вт × 100% = ${answer}%.`)];
  } else if (c === 6) {
    const energyKwh = 0.5;
    const price = 0.35;
    answer = round(energyKwh * price);
    title = tr('Stromkosten abschätzen', 'Estimate electricity cost', 'Оцени стоимость электроэнергии');
    prompt = tr(`Ein Haushalt verbraucht ${energyKwh} kWh. Bei ${price} € pro kWh: Welche Kosten entstehen?`, `A household uses ${energyKwh} kWh. At ${price} € per kWh, what is the cost?`, `Дом потребил ${energyKwh} кВт·ч. При цене ${price} € за кВт·ч какова стоимость?`);
    formula = 'cost = E × price'; unit = '€'; tolerance = 0.001; values = {energyKwh, pricePerKwh: price};
    hints = [tr('Energieverbrauch und Preis müssen dieselbe Energieeinheit verwenden.', 'Energy use and price must use matching energy units.', 'Потребление энергии и цена должны использовать одинаковые единицы.'), tr('Multipliziere kWh mit dem Preis pro kWh.', 'Multiply kWh by the price per kWh.', 'Умножь кВт·ч на цену за кВт·ч.'), tr(`${energyKwh} kWh × ${price} €/kWh = ${answer} €.`, `${energyKwh} kWh × ${price} €/kWh = ${answer} €.`, `${energyKwh} кВт·ч × ${price} €/кВт·ч = ${answer} €.`)];
  } else if (c === 7) {
    const amps = [0.1, 0.2, 0.25, 0.3][i];
    answer = round(u * amps);
    title = tr('Schutzgrenze einschätzen', 'Estimate a protection limit', 'Оцени предел защиты');
    prompt = tr(`Ein virtueller Schutzschalter ist auf ${amps} A eingestellt. Welche maximale Leistung entspricht das bei ${u} V Kleinspannung?`, `A virtual breaker is set to ${amps} A. What maximum power is that at ${u} V low voltage?`, `Виртуальный автомат настроен на ${amps} А. Какой максимальной мощности это соответствует при безопасном напряжении ${u} В?`);
    formula = 'P = U × I'; unit = 'W'; tolerance = 0.01; values = {voltage: u, currentLimit: amps};
    hints = [tr('Es geht um eine sichere Simulation mit Kleinspannung.', 'This is a safe low-voltage simulation.', 'Это безопасная симуляция низкого напряжения.'), tr('Leistung ist Spannung mal Stromstärke: P = U × I.', 'Power equals voltage times current: P = U × I.', 'Мощность равна напряжению, умноженному на ток: P = U × I.'), tr(`${u} V × ${amps} A = ${answer} W.`, `${u} V × ${amps} A = ${answer} W.`, `${u} В × ${amps} А = ${answer} Вт.`)];
  } else if (c === 8 && i === 0) {
    const vf = 2;
    const resistor = [330, 390, 470, 560][i];
    answer = round((u - vf) / resistor);
    title = tr('LED-Strom bestimmen', 'Find the LED current', 'Рассчитай ток светодиода');
    prompt = tr(`Eine LED hat vereinfacht ${vf} V Durchlassspannung. Bei ${u} V Quelle und ${resistor} Ω Vorwiderstand: Wie groß ist der Strom?`, `An LED drops ${vf} V in this simplified model. With a ${u} V source and ${resistor} Ω resistor, what current flows?`, `В упрощённой модели падение на светодиоде равно ${vf} В. Источник ${u} В и резистор ${resistor} Ом: какой ток течёт?`);
    formula = 'I = (U_source − U_LED) / R'; unit = 'A'; tolerance = 0.0002; values = {voltage: u, forwardVoltage: vf, resistance: resistor};
    hints = [tr('Der Vorwiderstand nimmt die Differenz zwischen Quellen- und LED-Spannung auf.', 'The resistor takes the difference between source and LED voltage.', 'Резистор ограничивает напряжение, оставшееся после светодиода.'), tr('Berechne erst U_R = U_source − U_LED, dann I = U_R / R.', 'First find U_R = U_source − U_LED, then I = U_R / R.', 'Сначала найди U_R = U_ист − U_LED, затем I = U_R / R.'), tr(`(${u} V − ${vf} V) / ${resistor} Ω = ${answer} A.`, `(${u} V − ${vf} V) / ${resistor} Ω = ${answer} A.`, `(${u} В − ${vf} В) / ${resistor} Ом = ${answer} А.`)];
  } else if (c === 8 && i === 1) {
    const source = 9;
    const fixed = 10000;
    const ldr = 20000;
    answer = round(source * ldr / (fixed + ldr));
    title = tr('Spannung am Lichtsensor', 'Voltage at a light sensor', 'Напряжение на датчике освещённости');
    prompt = tr(`Ein Spannungsteiler hat ${source} V, ${fixed} Ω Festwiderstand und ${ldr} Ω LDR. Welche Spannung liegt am LDR?`, `A voltage divider has ${source} V, a ${fixed} Ω fixed resistor, and a ${ldr} Ω LDR. What voltage is across the LDR?`, `Делитель напряжения: ${source} В, постоянный резистор ${fixed} Ом и фоторезистор ${ldr} Ом. Каково напряжение на фоторезисторе?`);
    formula = 'U_LDR = U × R_LDR / (R_fixed + R_LDR)'; unit = 'V'; tolerance = 0.01; values = {voltage: source, fixedResistance: fixed, ldrResistance: ldr};
    hints = [tr('Der Widerstand des LDR ändert sich mit der Beleuchtung.', 'An LDR’s resistance changes with illumination.', 'Сопротивление фоторезистора зависит от освещённости.'), tr('Die gesuchte Spannung liegt über dem LDR-Widerstand im Teiler.', 'The target voltage is across the LDR in the divider.', 'Искомое напряжение снимается с фоторезистора в делителе.'), tr(`${source} V × ${ldr} Ω / (${fixed} Ω + ${ldr} Ω) = ${answer} V.`, `${source} V × ${ldr} Ω / (${fixed} Ω + ${ldr} Ω) = ${answer} V.`, `${source} В × ${ldr} Ом / (${fixed} Ом + ${ldr} Ом) = ${answer} В.`)];
  } else if (c === 8) {
    const source = 9;
    const saturation = 0.2;
    const load = 330;
    answer = round((source - saturation) / load);
    title = tr('Laststrom eines geschalteten Transistors', 'Switched transistor load current', 'Ток нагрузки транзистора-ключа');
    prompt = tr(`Ein Transistor schaltet eine ${load}-Ω-Last bei ${source} V. Im eingeschalteten Zustand fallen ${saturation} V am Transistor ab. Wie groß ist der Laststrom?`, `A transistor switches a ${load} Ω load at ${source} V. It drops ${saturation} V when on. What load current flows?`, `Транзистор переключает нагрузку ${load} Ом при ${source} В. Во включённом состоянии на нём падает ${saturation} В. Найди ток нагрузки.`);
    formula = 'I_load = (U_source − U_CE) / R_load'; unit = 'A'; tolerance = 0.0002; values = {voltage: source, saturationVoltage: saturation, resistance: load};
    hints = [tr('Im eingeschalteten Zustand bleibt eine kleine Spannung am Transistor.', 'A small voltage remains across the transistor when it is on.', 'Во включённом состоянии на транзисторе остаётся небольшое напряжение.'), tr('Ziehe U_CE von der Quelle ab und teile durch den Lastwiderstand.', 'Subtract U_CE from the source voltage and divide by the load resistance.', 'Вычти U_CE из напряжения источника и раздели на сопротивление нагрузки.'), tr(`(${source} V − ${saturation} V) / ${load} Ω = ${answer} A.`, `(${source} V − ${saturation} V) / ${load} Ω = ${answer} A.`, `(${source} В − ${saturation} В) / ${load} Ом = ${answer} А.`)];
  } else if (c === 9 && level.id % 3 === 0) {
    const n1 = 100;
    const n2 = 50 + 25 * (level.id % 4);
    answer = round(u * n2 / n1);
    title = tr('Transformatorübersetzung', 'Transformer ratio', 'Коэффициент трансформации');
    prompt = tr(`Ein idealer Wechselstrom-Transformator hat ${n1} Primär- und ${n2} Sekundärwindungen. Bei ${u} V Eingang: Welche Sekundärspannung ergibt sich?`, `An ideal AC transformer has ${n1} primary and ${n2} secondary turns. With ${u} V input, what is the secondary voltage?`, `Идеальный трансформатор переменного тока имеет ${n1} витков первичной и ${n2} вторичной обмотки. Найди выходное напряжение при ${u} В на входе.`);
    formula = 'U2 / U1 = N2 / N1'; unit = 'V'; tolerance = 0.01; values = {voltage: u, turnsPrimary: n1, turnsSecondary: n2};
    hints = [tr('Diese Näherung gilt für Wechselspannung, nicht für Gleichstrom.', 'This approximation applies to AC, not DC.', 'Это приближение применимо к переменному, а не постоянному току.'), tr('U2 = U1 × N2 / N1.', 'U2 = U1 × N2 / N1.', 'U2 = U1 × N2 / N1.'), tr(`${u} V × ${n2} / ${n1} = ${answer} V.`, `${u} V × ${n2} / ${n1} = ${answer} V.`, `${u} В × ${n2} / ${n1} = ${answer} В.`)];
  } else if (c === 9) {
    const turns = [40, 60, 80, 120][i];
    const flux = [0.02, 0.03, 0.04, 0.05][i];
    const seconds = 0.1;
    answer = round(turns * flux / seconds);
    title = tr('Induktionsspannung berechnen', 'Calculate induced voltage', 'Рассчитай индукционное напряжение');
    prompt = tr(`Der Fluss durch eine Spule mit ${turns} Windungen ändert sich um ${flux} Wb in ${seconds} s. Wie groß ist der Betrag der induzierten Spannung?`, `Flux through a ${turns}-turn coil changes by ${flux} Wb in ${seconds} s. What is the induced-voltage magnitude?`, `Поток через катушку с ${turns} витками меняется на ${flux} Вб за ${seconds} с. Чему равен модуль наведённого напряжения?`);
    formula = '|U_ind| = N × |ΔΦ| / Δt'; unit = 'V'; tolerance = 0.02; values = {turns, fluxChange: flux, duration: seconds};
    hints = [tr('Induktion entsteht bei einer zeitlichen Änderung des magnetischen Flusses.', 'Induction occurs when magnetic flux changes over time.', 'Индукция возникает при изменении магнитного потока со временем.'), tr('Nutze |U_ind| = N × |ΔΦ| / Δt.', 'Use |U_ind| = N × |ΔΦ| / Δt.', 'Используй |U_ind| = N × |ΔΦ| / Δt.'), tr(`${turns} × ${flux} Wb / ${seconds} s = ${answer} V.`, `${turns} × ${flux} Wb / ${seconds} s = ${answer} V.`, `${turns} × ${flux} Вб / ${seconds} с = ${answer} В.`)];
  } else if (c === 10 && level.id <= 92) {
    const lamps = level.id - 90;
    const lampPower = 6;
    const voltage = 12;
    answer = round(lamps * lampPower / voltage);
    title = tr('Gesamtstrom der Raumbeleuchtung', 'Total current for room lighting', 'Общий ток освещения комнат');
    prompt = tr(`${lamps} parallele Lampen benötigen je ${lampPower} W bei ${voltage} V. Wie groß ist der Gesamtstrom?`, `${lamps} parallel lamps each use ${lampPower} W at ${voltage} V. What is the total current?`, `${lamps} параллельные лампы мощностью ${lampPower} Вт каждая работают при ${voltage} В. Найди общий ток.`);
    formula = 'I_total = n × P_lamp / U'; unit = 'A'; tolerance = 0.01; values = {lampCount: lamps, powerPerLamp: lampPower, voltage};
    hints = [tr('Bei Parallelschaltung addieren sich die Ströme der Zweige.', 'In parallel branches, the currents add.', 'При параллельном соединении токи ветвей складываются.'), tr('Berechne I je Lampe mit I = P / U und multipliziere mit der Lampenzahl.', 'Find each lamp’s current with I = P / U, then multiply by the number of lamps.', 'Найди ток одной лампы по I = P / U и умножь на число ламп.'), tr(`${lamps} × ${lampPower} W / ${voltage} V = ${answer} A.`, `${lamps} × ${lampPower} W / ${voltage} V = ${answer} A.`, `${lamps} × ${lampPower} Вт / ${voltage} В = ${answer} А.`)];
  } else if (c === 10 && level.id <= 94) {
    const power = 10;
    const baselineHours = 6;
    const automaticHours = level.id === 93 ? 2 : 3;
    answer = power * (baselineHours - automaticHours);
    title = tr('Energie durch Bewegungslicht sparen', 'Energy saved by motion lighting', 'Экономия энергии с датчиком движения');
    prompt = tr(`Eine ${power}-W-Lampe würde ${baselineHours} h leuchten. Mit Bewegungssteuerung leuchtet sie ${automaticHours} h. Wie viele Wh werden gespart?`, `A ${power} W lamp would run for ${baselineHours} h. Motion control reduces this to ${automaticHours} h. How many Wh are saved?`, `Лампа ${power} Вт без датчика работала бы ${baselineHours} ч, а с датчиком движения — ${automaticHours} ч. Сколько Вт·ч экономится?`);
    formula = 'E_saved = P × (t_base − t_auto)'; unit = 'Wh'; tolerance = 0; values = {power, baselineHours, automaticHours};
    hints = [tr('Nur die verkürzte Betriebszeit spart Energie.', 'Only the reduced operating time saves energy.', 'Энергию экономит только сокращение времени работы.'), tr('Berechne zuerst die gesparte Zeit und multipliziere sie mit P.', 'Find the saved time first, then multiply it by P.', 'Сначала найди сэкономленное время, затем умножь на P.'), tr(`${power} W × (${baselineHours} h − ${automaticHours} h) = ${answer} Wh.`, `${power} W × (${baselineHours} h − ${automaticHours} h) = ${answer} Wh.`, `${power} Вт × (${baselineHours} ч − ${automaticHours} ч) = ${answer} Вт·ч.`)];
  } else if (c === 10 && level.id === 95) {
    const power = 1000;
    const hours = 1.5;
    answer = power * hours;
    title = tr('Energiebedarf der Heizung', 'Heating energy demand', 'Потребление энергии отоплением');
    prompt = tr(`Ein Heizgerät mit ${power} W läuft ${hours} h. Wie viel Energie benötigt es?`, `A ${power} W heater runs for ${hours} h. How much energy does it use?`, `Обогреватель мощностью ${power} Вт работает ${hours} ч. Сколько энергии он потребляет?`);
    formula = 'E = P × t'; unit = 'Wh'; tolerance = 0; values = {power, durationHours: hours};
    hints = [tr('Die Leistung wird hier als konstant angenommen.', 'Assume constant power for this estimate.', 'Для этой оценки мощность считается постоянной.'), tr('Watt mal Stunde ergibt Wattstunde.', 'Watts multiplied by hours gives watt-hours.', 'Ватты, умноженные на часы, дают ватт-часы.'), tr(`${power} W × ${hours} h = ${answer} Wh.`, `${power} W × ${hours} h = ${answer} Wh.`, `${power} Вт × ${hours} ч = ${answer} Вт·ч.`)];
  } else if (c === 10 && level.id === 96) {
    const power = 5;
    const hours = 24;
    answer = power * hours;
    title = tr('Standby-Energie des Alarms', 'Alarm standby energy', 'Энергия сигнализации в режиме ожидания');
    prompt = tr(`Ein Alarmsensor benötigt im Modell ${power} W und bleibt ${hours} h aktiv. Wie viel Energie wird verbraucht?`, `An alarm system uses ${power} W in this model and stays active for ${hours} h. How much energy is used?`, `В модели сигнализация потребляет ${power} Вт и работает ${hours} ч. Сколько энергии расходуется?`);
    formula = 'E = P × t'; unit = 'Wh'; tolerance = 0; values = {power, durationHours: hours};
    hints = [tr('Auch kleine Dauerleistungen summieren sich über die Zeit.', 'Even small continuous power adds up over time.', 'Даже небольшая постоянная мощность накапливает расход энергии.'), tr('Multipliziere Leistung mit der gesamten Betriebsdauer.', 'Multiply power by the full operating time.', 'Умножь мощность на всё время работы.'), tr(`${power} W × ${hours} h = ${answer} Wh.`, `${power} W × ${hours} h = ${answer} Wh.`, `${power} Вт × ${hours} ч = ${answer} Вт·ч.`)];
  } else if (c === 10 && level.id === 97) {
    const power = 60;
    const voltage = 24;
    answer = round(power / voltage);
    title = tr('Strom des Rollladenmotors', 'Current for the blind motor', 'Ток двигателя жалюзи');
    prompt = tr(`Ein vereinfachter Rollladenmotor nimmt ${power} W bei ${voltage} V auf. Wie groß ist sein Strom?`, `A simplified blind motor uses ${power} W at ${voltage} V. What current does it draw?`, `Упрощённая модель двигателя жалюзи потребляет ${power} Вт при ${voltage} В. Найди ток.`);
    formula = 'I = P / U'; unit = 'A'; tolerance = 0.01; values = {power, voltage};
    hints = [tr('Motoren sind hier nur als elektrische Last modelliert.', 'Motors are treated only as electrical loads here.', 'Здесь двигатель моделируется только как электрическая нагрузка.'), tr('Stelle P = U × I nach I um.', 'Rearrange P = U × I to find I.', 'Вырази I из P = U × I.'), tr(`${power} W / ${voltage} V = ${answer} A.`, `${power} W / ${voltage} V = ${answer} A.`, `${power} Вт / ${voltage} В = ${answer} А.`)];
  } else if (c === 10 && level.id === 98) {
    const light = 15;
    const alarm = 5;
    const sensor = 1;
    answer = light + alarm + sensor;
    title = tr('Leistung der Sicherheitsgeräte', 'Power of security devices', 'Мощность устройств безопасности');
    prompt = tr(`Licht (${light} W), Alarm (${alarm} W) und Sensor (${sensor} W) laufen gleichzeitig. Wie hoch ist ihre Gesamtleistung?`, `A light (${light} W), alarm (${alarm} W), and sensor (${sensor} W) run together. What is their total power?`, `Одновременно работают свет (${light} Вт), сигнализация (${alarm} Вт) и датчик (${sensor} Вт). Найди общую мощность.`);
    formula = 'P_total = P1 + P2 + P3'; unit = 'W'; tolerance = 0; values = {lightPower: light, alarmPower: alarm, sensorPower: sensor};
    hints = [tr('Bei gleichzeitig laufenden Geräten addieren sich ihre Leistungen.', 'When devices run together, their powers add.', 'Мощности одновременно работающих устройств складываются.'), tr('Addiere die drei Leistungswerte.', 'Add the three power values.', 'Сложи три значения мощности.'), tr(`${light} W + ${alarm} W + ${sensor} W = ${answer} W.`, `${light} W + ${alarm} W + ${sensor} W = ${answer} W.`, `${light} Вт + ${alarm} Вт + ${sensor} Вт = ${answer} Вт.`)];
  } else if (c === 10 && level.id === 99) {
    const panelPower = 200;
    const sunHours = 3;
    const factor = 0.75;
    answer = panelPower * sunHours * factor;
    title = tr('Tagesertrag der Solarzelle', 'Daily solar-panel yield', 'Суточная выработка солнечной панели');
    prompt = tr(`Eine ${panelPower}-W-Solarzelle arbeitet ${sunHours} h mit dem mittleren Faktor ${factor}. Wie viel Wh erzeugt sie?`, `A ${panelPower} W solar panel operates for ${sunHours} h at an average factor of ${factor}. How many Wh does it generate?`, `Солнечная панель ${panelPower} Вт работает ${sunHours} ч при среднем коэффициенте ${factor}. Сколько Вт·ч она вырабатывает?`);
    formula = 'E = P_rated × t × factor'; unit = 'Wh'; tolerance = 0; values = {ratedPower: panelPower, sunHours, factor};
    hints = [tr('Die Nennleistung gilt nicht während der gesamten Zeit unverändert.', 'Rated power is not sustained unchanged for the whole period.', 'Номинальная мощность не сохраняется неизменной всё время.'), tr('Multipliziere Nennleistung, Sonnenstunden und Faktor.', 'Multiply rated power, sunlight hours, and factor.', 'Умножь номинальную мощность, часы солнца и коэффициент.'), tr(`${panelPower} W × ${sunHours} h × ${factor} = ${answer} Wh.`, `${panelPower} W × ${sunHours} h × ${factor} = ${answer} Wh.`, `${panelPower} Вт × ${sunHours} ч × ${factor} = ${answer} Вт·ч.`)];
  } else if (c === 10) {
    const capacity = 240;
    const load = 60;
    answer = capacity / load;
    title = tr('Notstromdauer des Speichers', 'Backup time from battery storage', 'Время резервного питания от аккумулятора');
    prompt = tr(`Ein idealisierter Speicher enthält ${capacity} Wh. Die kritischen Geräte benötigen ${load} W. Wie viele Stunden reicht die Energie?`, `An idealized battery stores ${capacity} Wh. Critical devices use ${load} W. How many hours will it last?`, `В идеализированном аккумуляторе запасено ${capacity} Вт·ч. Важные устройства потребляют ${load} Вт. На сколько часов хватит заряда?`);
    formula = 't = E / P'; unit = 'h'; tolerance = 0; values = {capacityWh: capacity, loadPower: load};
    hints = [tr('Hier wird ein idealer Speicher ohne Verluste angenommen.', 'Assume an ideal battery with no losses for this estimate.', 'Для этой оценки предполагается идеальный аккумулятор без потерь.'), tr('Teile den Energieinhalt durch die Leistung: t = E / P.', 'Divide stored energy by power: t = E / P.', 'Раздели запас энергии на мощность: t = E / P.'), tr(`${capacity} Wh / ${load} W = ${answer} h.`, `${capacity} Wh / ${load} W = ${answer} h.`, `${capacity} Вт·ч / ${load} Вт = ${answer} ч.`)];
  } else {
    const watts = 20 + 5 * i;
    const hours = 2 + level.id % 4;
    answer = watts * hours;
    title = tr('Energie im Smart Home berechnen', 'Calculate smart-home energy use', 'Рассчитай энергопотребление умного дома');
    prompt = tr(`Eine Beleuchtungsgruppe benötigt ${watts} W und läuft ${hours} h. Wie viel Energie verbraucht sie in Wh?`, `A lighting group uses ${watts} W and runs for ${hours} h. How much energy does it use in Wh?`, `Группа освещения потребляет ${watts} Вт и работает ${hours} ч. Сколько энергии она потребляет в Вт·ч?`);
    formula = 'E = P × t'; unit = 'Wh'; tolerance = 0; values = {power: watts, durationHours: hours};
    hints = [tr('Energie hängt von Leistung und Betriebsdauer ab.', 'Energy depends on power and operating time.', 'Энергия зависит от мощности и времени работы.'), tr('Multipliziere Leistung mit Betriebszeit: E = P × t.', 'Multiply power by operating time: E = P × t.', 'Умножь мощность на время работы: E = P × t.'), tr(`${watts} W × ${hours} h = ${answer} Wh.`, `${watts} W × ${hours} h = ${answer} Wh.`, `${watts} Вт × ${hours} ч = ${answer} Вт·ч.`)];
  }
  return {title, prompt, formula, unit, answer, tolerance, values, hints};
}

for (const level of campaign.levels) {
  const calc = calculation(level);
  level.activities = {
    connect: {
      title: tr('Baue die Lösung', 'Build the solution', 'Собери решение'),
      instructions: tr(`Baue den Stromkreis oder das System für diese Mission. ${level.instructions.de}`, `Build the circuit or system for this mission. ${level.instructions.en}`, `Собери цепь или систему для этой миссии. ${level.instructions.ru}`),
      hints: [
        tr('Beginne mit dem Ziel: Welche Bauteile oder Geräte müssen zusammenarbeiten?', 'Start with the objective: which components or devices must work together?', 'Начни с цели: какие элементы или устройства должны работать вместе?'),
        tr('Echte Klemmen- oder Signalverbindungen sind nötig; die Position allein verbindet nichts.', 'Use actual terminals or signal links; position alone creates no connection.', 'Нужны реальные клеммы или сигнальные соединения: одно расположение связи не создаёт.'),
        tr('Prüfe jede Verbindung und vergleiche das Ergebnis mit den Lernzielen.', 'Check every connection and compare the result with the learning objectives.', 'Проверь каждое соединение и сравни результат с учебными целями.'),
      ],
    },
    repair: {
      title: tr('Finde den Fehler', 'Find the mistake', 'Найди ошибку'),
      instructions: tr('Ein Fehler wurde in deinen funktionierenden Entwurf eingebaut. Untersuche den Strom- oder Signalweg und stelle die geforderte Funktion wieder her.', 'A fault was introduced into your working design. Inspect the current or signal path and restore the required behavior.', 'В рабочий проект внесена неисправность. Проверь путь тока или сигнала и восстанови требуемую работу.'),
      fault: 'auto',
      hints: [
        tr('Suche nach einer Unterbrechung im Strom- oder Signalweg.', 'Look for an interruption in the current or signal path.', 'Найди разрыв в пути тока или сигнала.'),
        tr('Prüfe die fehlende Verbindung und danach das Verhalten unter den Missionsbedingungen.', 'Check the missing connection, then test behavior under the mission conditions.', 'Проверь разорванное соединение, затем поведение при условиях миссии.'),
        tr('Verbinde die offenen Endpunkte wieder und prüfe alle Missionsbedingungen.', 'Reconnect the open endpoints and check all mission requirements.', 'Соедини разомкнутые точки и проверь все требования миссии.'),
      ],
    },
    calculate: calc,
  };
  delete level.calculation;
}

for (const level of campaign.levels) {
  for (const kind of ['connect', 'repair', 'calculate']) {
    const activity = level.activities[kind];
    if (!activity || activity.hints.length !== 3) throw new Error(`Invalid ${kind} activity in level ${level.id}`);
    for (const language of ['de', 'en', 'ru']) {
      if (!activity.title?.[language] || activity.hints.some(hint => !hint[language])) throw new Error(`Missing ${language} text in level ${level.id}`);
      if (kind === 'calculate' ? !activity.prompt?.[language] : !activity.instructions?.[language]) throw new Error(`Missing ${language} prompt in level ${level.id}`);
    }
    if (kind === 'calculate' && (!Number.isFinite(activity.answer) || !activity.formula || !activity.unit || !Number.isFinite(activity.tolerance))) throw new Error(`Invalid calculation in level ${level.id}`);
  }
}

fs.writeFileSync(file, `${JSON.stringify(campaign, null, 2)}\n`);
console.log(`Authored connect, repair and calculate activities for ${campaign.levels.length} missions.`);