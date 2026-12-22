import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const campaignPath = resolve(root, 'src/game/campaign.json');
const previousCampaignPath = resolve(root, 'src/game/campaign.v1.json');
const snapshotPath = resolve(root, 'src/game/learning-hints.json');
const campaign = JSON.parse(readFileSync(campaignPath, 'utf8'));
const previousCampaign = JSON.parse(readFileSync(previousCampaignPath, 'utf8'));
const previousHints = Object.fromEntries(previousCampaign.levels
  .filter(level => level.hints.length === 1)
  .map(level => [String(level.id), level.hints]));

const suggestions = {
  1: [
    [
      'Ein Stromkreis braucht einen geschlossenen Weg von der Quelle durch den Verbraucher zurück zur Quelle.',
      'A circuit needs a complete path from the source, through the load, and back to the source.',
      'Цепи нужен замкнутый путь от источника через нагрузку обратно к источнику.',
    ],
    [
      'Verfolge die beiden Anschlüsse der Lampe einzeln. Jeder braucht eine Verbindung zu einem anderen Pol der Batterie.',
      'Trace the bulb’s two terminals separately. Each needs a connection to a different battery terminal.',
      'Проследи отдельно оба вывода лампы. Каждый нужно соединить с отдельным полюсом батареи.',
    ],
  ],
  2: [
    [
      'Bei einer Glühlampe zählt der vollständige Stromweg, nicht eine bestimmte Polung.',
      'For a bulb, the complete current path matters; its polarity does not.',
      'Для лампы важен полный путь тока, а не полярность.',
    ],
    [
      'Wenn die Lampe nicht leuchtet, suche nach einer offenen Stelle im Hin- oder Rückweg.',
      'If the bulb stays dark, look for a break in either the outgoing or return path.',
      'Если лампа не горит, найди разрыв в прямом или обратном пути.',
    ],
  ],
  3: [
    [
      'Ein Schalter öffnet oder schließt einen Weg im Stromkreis.',
      'A switch opens or closes a path in the circuit.',
      'Выключатель размыкает или замыкает путь в цепи.',
    ],
    [
      'Setze den Schalter in denselben Weg wie den Verbraucher, damit er den Stromfluss unterbrechen kann.',
      'Place the switch in the same path as the load so it can interrupt the current.',
      'Поставь выключатель на один путь с нагрузкой, чтобы он мог прервать ток.',
    ],
  ],
  4: [
    [
      'Ein offener Schalter unterbricht den Stromkreis; ein geschlossener Schalter verbindet seine Kontakte.',
      'An open switch breaks the circuit; a closed switch joins its contacts.',
      'Разомкнутый выключатель прерывает цепь, а замкнутый соединяет контакты.',
    ],
    [
      'Prüfe zuerst den Schalterzustand und verfolge dann den gesamten Rückweg zur Quelle.',
      'Check the switch state first, then trace the full return path to the source.',
      'Сначала проверь состояние выключателя, затем проследи весь обратный путь к источнику.',
    ],
  ],
  5: [
    [
      'Metallische Leiter lassen Ladungen leichter fließen; ein Isolator kann den Weg unterbrechen.',
      'Conductors let charge flow more easily; an insulator can break the path.',
      'Проводники облегчают движение зарядов, а изолятор может разорвать путь.',
    ],
    [
      'Suche die Stelle, an der der Stromkreis offen ist, und ersetze dort den unterbrochenen Abschnitt durch einen Leiter.',
      'Find where the circuit is open and replace the broken section with a conductor.',
      'Найди разрыв цепи и замени прерванный участок проводником.',
    ],
  ],
  6: [
    [
      'Strom fließt nur, wenn die Quelle und der Verbraucher einen geschlossenen Weg bilden.',
      'Current flows only when the source and load form a complete path.',
      'Ток течёт только тогда, когда источник и нагрузка образуют замкнутый путь.',
    ],
    [
      'Kontrolliere jede Verbindung vom ersten Pol der Quelle durch alle Bauteile bis zum zweiten Pol.',
      'Check every connection from one source terminal, through all components, to the other terminal.',
      'Проверь каждое соединение от одного вывода источника через все компоненты до другого вывода.',
    ],
  ],
  7: [
    [
      'Ein Verbraucher wandelt elektrische Energie um; ohne geschlossenen Kreis kann kein dauerhafter Strom fließen.',
      'A load converts electrical energy; without a closed circuit, steady current cannot flow.',
      'Нагрузка преобразует электрическую энергию; без замкнутой цепи постоянный ток течь не может.',
    ],
    [
      'Verfolge den Weg durch Quelle, Verbraucher und Rückleitung. Achte auf offene Schalter oder fehlende Drähte.',
      'Trace the path through source, load, and return. Look for an open switch or a missing wire.',
      'Проследи путь через источник, нагрузку и обратное соединение. Проверь выключатели и недостающие провода.',
    ],
  ],
  8: [
    [
      'Eine Reihenschaltung besitzt nur einen Stromweg; eine Unterbrechung stoppt den Strom überall.',
      'A series circuit has one current path; a break stops current everywhere.',
      'В последовательной цепи только один путь тока; разрыв останавливает ток во всей цепи.',
    ],
    [
      'Prüfe, ob jedes Bauteil Ende an Ende im selben geschlossenen Weg liegt.',
      'Check that every component is connected end to end in the same closed path.',
      'Проверь, что все компоненты соединены последовательно в одном замкнутом пути.',
    ],
  ],
  9: [
    [
      'Eine Parallelschaltung hat getrennte Zweige, die dieselben beiden Knoten verbinden.',
      'A parallel circuit has separate branches joining the same two nodes.',
      'В параллельной цепи отдельные ветви соединяют одну и ту же пару узлов.',
    ],
    [
      'Vergleiche die Start- und Endknoten der Zweige. Eine bloße räumliche Nähe ist keine elektrische Verbindung.',
      'Compare the start and end nodes of each branch. Nearby parts are not electrically connected by position alone.',
      'Сравни начальные и конечные узлы ветвей. Близкое расположение компонентов не означает соединение.',
    ],
  ],
  10: [
    [
      'In einem geschlossenen Stromkreis fließt derselbe Strom durch alle Bauteile eines unverzweigten Weges.',
      'In a closed circuit, the same current passes through every component on an unbranched path.',
      'В замкнутой цепи через все компоненты неразветвлённого пути течёт одинаковый ток.',
    ],
    [
      'Folge dem Weg Klemme für Klemme. Jeder Abschnitt muss Teil desselben geschlossenen Kreises sein.',
      'Follow the path terminal by terminal. Every section must belong to the same closed loop.',
      'Проследи путь от клеммы к клемме. Каждый участок должен входить в одну замкнутую цепь.',
    ],
  ],
  11: [
    [
      'Ein Amperemeter misst Stromstärke und wird deshalb in Reihe in den Stromweg eingefügt.',
      'An ammeter measures current, so it must be inserted in series in the current path.',
      'Амперметр измеряет силу тока, поэтому его включают последовательно в цепь.',
    ],
    [
      'Öffne den Stromweg an einer Stelle und setze das Amperemeter dort ein, damit der Strom durch das Messgerät fließt.',
      'Open the path at one point and place the ammeter there so the current passes through the meter.',
      'Разомкни путь в одном месте и установи там амперметр, чтобы ток проходил через прибор.',
    ],
  ],
  12: [
    [
      'Einheiten helfen, Messwerte richtig zu lesen: 1 A entspricht 1000 mA.',
      'Units help you read measurements: 1 A equals 1000 mA.',
      'Единицы помогают читать измерения: 1 А равен 1000 мА.',
    ],
    [
      'Lass das Amperemeter in Reihe und vergleiche seine Anzeige in Ampere mit dem Zielwert.',
      'Keep the ammeter in series and compare its reading in amperes with the target.',
      'Оставь амперметр включённым последовательно и сравни показание в амперах с целевым значением.',
    ],
  ],
  13: [
    [
      'In einer Reihenschaltung ist die Stromstärke an jeder Stelle gleich.',
      'Current is the same at every point in a series circuit.',
      'В последовательной цепи сила тока одинакова в каждой точке.',
    ],
    [
      'Setze das Amperemeter in den gemeinsamen Weg und prüfe, ob alle Bauteile dort hintereinander liegen.',
      'Place the ammeter in the shared path and check that all components lie one after another there.',
      'Установи амперметр в общий путь и проверь, что все компоненты стоят там последовательно.',
    ],
  ],
  14: [
    [
      'Ein Voltmeter misst die Spannung zwischen zwei Punkten und wird parallel zum Bauteil angeschlossen.',
      'A voltmeter measures the potential difference between two points and connects in parallel across a component.',
      'Вольтметр измеряет напряжение между двумя точками и подключается параллельно компоненту.',
    ],
    [
      'Verbinde je einen Anschluss des Voltmeters mit jedem Ende der Lampe; unterbrich dafür nicht den Hauptstromweg.',
      'Connect one voltmeter terminal to each end of the bulb; do not break the main current path.',
      'Подключи по одному выводу вольтметра к каждому концу лампы, не разрывая основной путь тока.',
    ],
  ],
  15: [
    [
      'Bei Widerständen in Reihe teilt sich die Quellspannung auf die Bauteile auf.',
      'In a series circuit, the source voltage is shared across the resistors.',
      'В последовательной цепи напряжение источника распределяется между сопротивлениями.',
    ],
    [
      'Das Voltmeter gehört parallel zum gesuchten Widerstand. Prüfe danach, ob der Messwert zur Spannungsteilung passt.',
      'Connect the voltmeter across the target resistor, then check whether the reading matches the voltage division.',
      'Подключи вольтметр параллельно нужному резистору и проверь, соответствует ли показание делению напряжения.',
    ],
  ],
  16: [
    [
      'Strom misst man in Reihe, Spannung parallel zum Bauteil.',
      'Measure current in series and voltage in parallel across the component.',
      'Ток измеряют последовательно, а напряжение — параллельно компоненту.',
    ],
    [
      'Prüfe die beiden Messgeräte getrennt: Der Stromweg muss durch das Amperemeter führen, das Voltmeter überbrückt das Bauteil.',
      'Check each meter separately: the current path must pass through the ammeter, while the voltmeter spans the component.',
      'Проверь приборы отдельно: путь тока должен проходить через амперметр, а вольтметр подключается к концам компонента.',
    ],
  ],
  17: [
    [
      'Eine Sicherung schützt den Stromkreis, indem sie bei zu großer Stromstärke öffnet.',
      'A fuse protects a circuit by opening it when the current is too high.',
      'Предохранитель защищает цепь, размыкая её при слишком большом токе.',
    ],
    [
      'Vergleiche die gemessene Stromstärke mit dem Nennwert der Sicherung und baue sie in Reihe ein.',
      'Compare the current with the fuse rating and place the fuse in series.',
      'Сравни ток с номиналом предохранителя и включи его последовательно.',
    ],
  ],
  18: [
    [
      'Ein größerer Gesamtwiderstand verringert bei gleicher Spannung die Stromstärke: I = U / R.',
      'With the same voltage, greater total resistance reduces current: I = U / R.',
      'При неизменном напряжении большее общее сопротивление уменьшает ток: I = U / R.',
    ],
    [
      'Füge einen Widerstand in Reihe ein und prüfe, ob der Strom unter dem Auslösewert des Schutzes liegt.',
      'Add a resistor in series and check whether current stays below the protection rating.',
      'Добавь резистор последовательно и проверь, что ток ниже номинала защиты.',
    ],
  ],
  19: [
    [
      'Ein Messgerät zeigt nur dann einen sinnvollen Strom an, wenn es Teil eines geschlossenen Stromwegs ist.',
      'A meter gives a useful current reading only when it is part of a complete current path.',
      'Прибор показывает ток, только если он включён в замкнутый путь тока.',
    ],
    [
      'Prüfe nacheinander den Schutz, den Widerstand und die Reihenschaltung des Amperemeters.',
      'Check the protection device, resistor, and ammeter’s series connection one at a time.',
      'По очереди проверь защиту, резистор и последовательное включение амперметра.',
    ],
  ],
  20: [
    [
      'Amperemeter und Voltmeter haben verschiedene Aufgaben und unterschiedliche Anschlüsse.',
      'Ammeters and voltmeters have different jobs and different connections.',
      'Амперметр и вольтметр измеряют разные величины и подключаются по-разному.',
    ],
    [
      'Führe den Hauptstromweg durch Amperemeter und Schutz; schließe das Voltmeter parallel zum Messobjekt an.',
      'Route the main current through the ammeter and protection; connect the voltmeter across the measured component.',
      'Проведи основной ток через амперметр и защиту, а вольтметр подключи параллельно измеряемому компоненту.',
    ],
  ],
  21: [
    [
      'Das Ohmsche Gesetz verbindet Spannung, Widerstand und Stromstärke: U = R × I.',
      'Ohm’s law links voltage, resistance, and current: U = R × I.',
      'Закон Ома связывает напряжение, сопротивление и ток: U = R × I.',
    ],
    [
      'Notiere die bekannten Größen mit Einheiten und stelle die Formel nach der gesuchten Größe um.',
      'Write down the known quantities with units, then rearrange the formula for the unknown.',
      'Запиши известные величины с единицами и вырази из формулы искомую величину.',
    ],
  ],
  22: [
    [
      'Das Ohmsche Gesetz kann nach jeder Größe umgestellt werden: U = R × I, I = U / R, R = U / I.',
      'Ohm’s law can be rearranged for any quantity: U = R × I, I = U / R, R = U / I.',
      'Закон Ома можно выразить для любой величины: U = R × I, I = U / R, R = U / I.',
    ],
    [
      'Setze nur Werte in passenden Einheiten ein und prüfe, ob die Einheit deines Ergebnisses stimmt.',
      'Substitute values in consistent units and check that the result has the expected unit.',
      'Подставляй величины в согласованных единицах и проверь единицу результата.',
    ],
  ],
  23: [
    [
      'Für einen Zielstrom gilt bei einer einzelnen ohmschen Last: R = U / I.',
      'For a target current through one ohmic load, use R = U / I.',
      'Для заданного тока через омическую нагрузку используй R = U / I.',
    ],
    [
      'Wandle Milliampere zuerst in Ampere um und vergleiche danach Simulation und Rechnung.',
      'Convert milliamperes to amperes first, then compare the simulation with your calculation.',
      'Сначала переведи миллиамперы в амперы, затем сравни расчёт с симуляцией.',
    ],
  ],
  24: [
    [
      'In einer Reihenschaltung teilen Widerstände die Quellspannung; ihre Teilspannungen ergeben zusammen die Quellspannung.',
      'In series, resistors share the source voltage; their voltage drops add up to the source voltage.',
      'В последовательной цепи резисторы делят напряжение источника, а падения напряжения в сумме равны ему.',
    ],
    [
      'Berechne zuerst den Spannungsabfall am bekannten Teil und ziehe ihn von der Quellspannung ab.',
      'Find the known voltage drop first, then subtract it from the source voltage.',
      'Сначала вычисли известное падение напряжения, затем вычти его из напряжения источника.',
    ],
  ],
  25: [
    [
      'Bei gleichem Widerstand steigt der Strom proportional zur Spannung.',
      'With resistance unchanged, current increases in proportion to voltage.',
      'При неизменном сопротивлении ток пропорционален напряжению.',
    ],
    [
      'Vergleiche die beiden Zustände mit I = U / R und ändere nur die geforderte Größe.',
      'Compare both states with I = U / R and change only the requested quantity.',
      'Сравни оба состояния по формуле I = U / R и изменяй только заданную величину.',
    ],
  ],
  26: [
    [
      'Bei konstantem Widerstand ändern sich Spannung und Strom im gleichen Verhältnis.',
      'At constant resistance, voltage and current change in the same ratio.',
      'При постоянном сопротивлении напряжение и ток изменяются в одинаковое число раз.',
    ],
    [
      'Berechne den neuen Strom aus der neuen Spannung und dem unveränderten Widerstand.',
      'Calculate the new current from the new voltage and unchanged resistance.',
      'Вычисли новый ток по новому напряжению и неизменному сопротивлению.',
    ],
  ],
  27: [
    [
      'Die Stromstärke hängt sowohl von der Spannung als auch vom Widerstand ab.',
      'Current depends on both voltage and resistance.',
      'Сила тока зависит и от напряжения, и от сопротивления.',
    ],
    [
      'Prüfe, welche Größe verändert wird, und verwende für den neuen Zustand I = U / R.',
      'Identify which quantity changes, then use I = U / R for the new state.',
      'Определи, какая величина меняется, и используй I = U / R для нового состояния.',
    ],
  ],
  28: [
    [
      'Ein Widerstand begrenzt den Strom; bei gleicher Spannung bedeutet mehr Widerstand weniger Strom.',
      'A resistor limits current; at the same voltage, more resistance means less current.',
      'Резистор ограничивает ток: при том же напряжении большее сопротивление означает меньший ток.',
    ],
    [
      'Vergleiche den geforderten Strom mit I = U / R und ändere den Widerstand in kleinen Schritten.',
      'Compare the target current with I = U / R and adjust resistance in small steps.',
      'Сравни целевой ток с I = U / R и меняй сопротивление небольшими шагами.',
    ],
  ],
  29: [
    [
      'Die elektrische Leistung beschreibt, wie schnell elektrische Energie umgesetzt wird.',
      'Electrical power describes how quickly electrical energy is transferred.',
      'Электрическая мощность показывает, как быстро передаётся энергия.',
    ],
    [
      'Nutze P = U × I und achte darauf, Spannung und Strom am selben Bauteil zu betrachten.',
      'Use P = U × I and make sure voltage and current refer to the same component.',
      'Используй P = U × I и убедись, что напряжение и ток относятся к одному компоненту.',
    ],
  ],
  30: [
    [
      'Leistung und Energie sind verschieden: Energie ist Leistung mal Zeit, E = P × t.',
      'Power and energy are different: energy is power multiplied by time, E = P × t.',
      'Мощность и энергия — разные величины: энергия равна мощности, умноженной на время, E = P × t.',
    ],
    [
      'Setze die Zeit in Sekunden ein, wenn das Ergebnis in Joule angegeben werden soll.',
      'Use time in seconds when you want the result in joules.',
      'Используй время в секундах, если результат нужен в джоулях.',
    ],
  ],
  31: [
    [
      'Eine Reihenschaltung hat einen gemeinsamen Stromweg und einen gemeinsamen Strom.',
      'A series circuit has one shared current path and one shared current.',
      'В последовательной цепи один общий путь и один общий ток.',
    ],
    [
      'Verbinde die Bauteile hintereinander und kontrolliere, dass kein Zweig den Weg umgeht.',
      'Connect the components one after another and check that no branch bypasses the path.',
      'Соедини компоненты последовательно и проверь, что ни одна ветвь не обходит путь.',
    ],
  ],
  32: [
    [
      'Der Gesamtwiderstand einer Reihenschaltung ist die Summe der Einzelwiderstände.',
      'Total resistance in series is the sum of the individual resistances.',
      'Общее сопротивление последовательного соединения равно сумме отдельных сопротивлений.',
    ],
    [
      'Addiere die Widerstände und vergleiche den Wert mit dem berechneten Gesamtstrom.',
      'Add the resistances and compare the result with the calculated total current.',
      'Сложи сопротивления и сравни результат с расчётным общим током.',
    ],
  ],
  33: [
    [
      'Bei einer Reihenschaltung fällt an jedem Widerstand ein Teil der Quellspannung ab.',
      'In a series circuit, each resistor takes part of the source voltage.',
      'В последовательной цепи на каждом резисторе падает часть напряжения источника.',
    ],
    [
      'Berechne den Gesamtwiderstand, dann den gemeinsamen Strom und daraus die Teilspannung.',
      'Find total resistance first, then shared current, then the voltage drop across each part.',
      'Сначала найди общее сопротивление, затем общий ток и падение напряжения на каждом участке.',
    ],
  ],
  34: [
    [
      'Bauteile liegen nur dann in Reihe, wenn sie im selben unverzweigten Strompfad liegen.',
      'Components are in series only when they share the same unbranched current path.',
      'Компоненты соединены последовательно, только если находятся на одном неразветвлённом пути тока.',
    ],
    [
      'Achte auf echte Verbindungen zwischen den Klemmen und auf einen geschlossenen Rückweg zur Quelle.',
      'Check the actual terminal connections and the complete return path to the source.',
      'Проверь соединения клемм и замкнутый обратный путь к источнику.',
    ],
  ],
  35: [
    [
      'Ein zusätzliches Bauteil in Reihe erhöht den Gesamtwiderstand.',
      'Adding another component in series increases total resistance.',
      'Дополнительный компонент последовательно увеличивает общее сопротивление.',
    ],
    [
      'Addiere alle Widerstände im gemeinsamen Stromweg, auch wenn sie im Bild weit auseinander liegen.',
      'Add every resistance in the shared path, even if the components are far apart on the workspace.',
      'Сложи все сопротивления в общем пути, даже если на поле компоненты находятся далеко друг от друга.',
    ],
  ],
  36: [
    [
      'Durch alle Bauteile eines unverzweigten Strompfads fließt dieselbe Stromstärke.',
      'The same current flows through every component in an unbranched path.',
      'Через все компоненты неразветвлённого пути течёт одинаковый ток.',
    ],
    [
      'Prüfe, ob eine Verzweigung oder eine Umgehung den gemeinsamen Weg verändert.',
      'Check whether a branch or bypass changes the shared path.',
      'Проверь, не меняет ли общий путь разветвление или обходное соединение.',
    ],
  ],
  37: [
    [
      'Eine offene Stelle unterbricht die ganze Reihenschaltung.',
      'One open connection interrupts the entire series circuit.',
      'Один разрыв прерывает всю последовательную цепь.',
    ],
    [
      'Prüfe den Zustand jedes Schalters und verfolge den Stromweg bis zur Quelle zurück.',
      'Check each switch and trace the current path all the way back to the source.',
      'Проверь каждый выключатель и проследи путь тока обратно к источнику.',
    ],
  ],
  38: [
    [
      'Eine Parallelschaltung besitzt mehrere Zweige zwischen denselben beiden Knoten.',
      'A parallel circuit has multiple branches between the same two nodes.',
      'В параллельной цепи несколько ветвей соединяют одну и ту же пару узлов.',
    ],
    [
      'Vergleiche Anfang und Ende jedes Zweigs; beide Enden müssen an den passenden gemeinsamen Knoten liegen.',
      'Compare both ends of each branch; they must meet the same pair of shared nodes.',
      'Сравни оба конца каждой ветви: они должны соединяться с одной и той же парой общих узлов.',
    ],
  ],
  39: [
    [
      'In parallelen Zweigen liegt dieselbe Spannung an, während sich der Strom aufteilt.',
      'Parallel branches have the same voltage while the current splits between them.',
      'В параллельных ветвях одинаковое напряжение, а ток распределяется.',
    ],
    [
      'Prüfe, dass die Lasten wirklich eigene Zweige bilden und nicht versehentlich in Reihe liegen.',
      'Check that the loads form separate branches rather than accidentally sitting in series.',
      'Проверь, что нагрузки образуют отдельные ветви и случайно не соединены последовательно.',
    ],
  ],
  40: [
    [
      'Ein zusätzlicher Parallelzweig bietet dem Strom einen weiteren Weg.',
      'An additional parallel branch gives current another path.',
      'Дополнительная параллельная ветвь создаёт для тока новый путь.',
    ],
    [
      'Achte darauf, dass jede Last an beiden Enden mit den richtigen Knoten verbunden ist.',
      'Make sure each load is connected at both ends to the correct nodes.',
      'Убедись, что оба конца каждой нагрузки подключены к нужным узлам.',
    ],
  ],
  41: [
    [
      'In einer Parallelschaltung kann jeder Zweig einen eigenen Verbraucher enthalten.',
      'Each branch in a parallel circuit can contain its own load.',
      'В каждой ветви параллельной цепи может быть собственная нагрузка.',
    ],
    [
      'Verfolge jeden Zweig separat zwischen den beiden gemeinsamen Knoten.',
      'Trace each branch separately between the two shared nodes.',
      'Проследи каждую ветвь отдельно между двумя общими узлами.',
    ],
  ],
  42: [
    [
      'Der Ersatzwiderstand paralleler Widerstände ergibt sich aus der Summe ihrer Kehrwerte.',
      'Equivalent resistance of parallel resistors comes from adding their reciprocals.',
      'Эквивалентное сопротивление параллельных резисторов находят через сумму обратных величин.',
    ],
    [
      'Berechne 1/R_gesamt = 1/R1 + 1/R2 und prüfe, ob der Gesamtwiderstand kleiner als jeder Einzelwiderstand ist.',
      'Calculate 1/R_total = 1/R1 + 1/R2 and check that total resistance is below each individual resistance.',
      'Вычисли 1/R_общ = 1/R1 + 1/R2 и проверь, что общее сопротивление меньше каждого отдельного.',
    ],
  ],
  43: [
    [
      'Der Gesamtstrom einer Parallelschaltung ist die Summe der Zweigströme.',
      'Total current in parallel is the sum of the branch currents.',
      'Общий ток в параллельной цепи равен сумме токов ветвей.',
    ],
    [
      'Berechne jeden Zweig mit seiner Spannung und seinem Widerstand, dann addiere die Ströme.',
      'Calculate each branch from its voltage and resistance, then add the currents.',
      'Вычисли ток каждой ветви по её напряжению и сопротивлению, затем сложи токи.',
    ],
  ],
  44: [
    [
      'Eine Zweigstromstärke gehört zu einer bestimmten Last in einem Parallelzweig.',
      'A branch current belongs to one particular load in a parallel branch.',
      'Ток ветви относится к определённой нагрузке в параллельной ветви.',
    ],
    [
      'Finde den Strom dieses Zweigs mit I = U / R; verwechsle ihn nicht mit dem Gesamtstrom.',
      'Find that branch current with I = U / R; do not confuse it with total current.',
      'Найди ток этой ветви по формуле I = U / R и не путай его с общим током.',
    ],
  ],
  45: [
    [
      'Parallele Verbraucher können unabhängig voneinander arbeiten, wenn ihre Zweige eigene Schalter haben.',
      'Parallel loads can operate independently when their branches have separate switches.',
      'Параллельные нагрузки могут работать независимо, если в ветвях стоят отдельные выключатели.',
    ],
    [
      'Ordne jedem Schalter einen Zweig zu und prüfe, ob ein anderer Zweig dabei geschlossen bleibt.',
      'Assign a switch to each branch and check that the other branch stays closed.',
      'Свяжи каждый выключатель со своей ветвью и проверь, что другая ветвь остаётся замкнутой.',
    ],
  ],
  46: [
    [
      'Die Spannung über jedem Parallelzweig entspricht der Spannung zwischen den gemeinsamen Knoten.',
      'Voltage across each parallel branch equals the voltage between the shared nodes.',
      'Напряжение на каждой параллельной ветви равно напряжению между общими узлами.',
    ],
    [
      'Schließe das Voltmeter parallel zum Zweig an und prüfe beide Anschlussknoten.',
      'Connect the voltmeter across the branch and check both connection nodes.',
      'Подключи вольтметр параллельно ветви и проверь оба узла подключения.',
    ],
  ],
  47: [
    [
      'Ein Kurzschluss umgeht die vorgesehene Last über einen nahezu widerstandslosen Weg.',
      'A short circuit bypasses the intended load through a path with almost no resistance.',
      'Короткое замыкание обходит нагрузку по пути с почти нулевым сопротивлением.',
    ],
    [
      'Suche nach einer direkten Verbindung zwischen den Quellenpolen und entferne den unbeabsichtigten Bypass.',
      'Look for a direct connection between source terminals and remove the unintended bypass.',
      'Найди прямое соединение полюсов источника и удали непреднамеренный обходной путь.',
    ],
  ],
  48: [
    [
      'Bei gleicher Spannung bedeutet ein kleinerer Ersatzwiderstand einen größeren Gesamtstrom.',
      'At the same voltage, a lower equivalent resistance means more total current.',
      'При том же напряжении меньшее эквивалентное сопротивление означает больший общий ток.',
    ],
    [
      'Berechne zuerst den Gesamtwiderstand aus den Zweigen und dann den Quellenstrom.',
      'Find the equivalent resistance from the branches first, then calculate source current.',
      'Сначала найди эквивалентное сопротивление ветвей, затем вычисли ток источника.',
    ],
  ],
  49: [
    [
      'Eine Reihenschaltung und eine Parallelschaltung verhalten sich beim Gesamtwiderstand unterschiedlich.',
      'Series and parallel networks combine resistance in different ways.',
      'В последовательном и параллельном соединениях сопротивления складываются по-разному.',
    ],
    [
      'Fasse zuerst die Teilgruppe zusammen, deren Anschlüsse dieselben Knoten oder denselben Weg teilen.',
      'Reduce the group whose terminals share the same nodes or path first.',
      'Сначала упрости группу, чьи выводы соединены с теми же узлами или одним путём.',
    ],
  ],
  50: [
    [
      'Bei einer gemischten Schaltung kannst du Teilgruppen schrittweise durch ihren Ersatzwiderstand ersetzen.',
      'In a combined circuit, reduce one group at a time to its equivalent resistance.',
      'В смешанной цепи заменяй отдельные группы эквивалентным сопротивлением по шагам.',
    ],
    [
      'Markiere zuerst, welche Bauteile wirklich in Reihe oder parallel liegen, bevor du rechnest.',
      'Identify which components are truly in series or parallel before calculating.',
      'Перед расчётом определи, какие компоненты действительно соединены последовательно или параллельно.',
    ],
  ],
  51: [
    [
      'Für eine gemischte Schaltung musst du Reihen- und Parallelgruppen in der passenden Reihenfolge vereinfachen.',
      'A combined circuit needs series and parallel groups reduced in the right order.',
      'Смешанную цепь нужно упрощать, последовательно сводя группы и параллельные участки в правильном порядке.',
    ],
    [
      'Arbeite von einer klar erkennbaren Teilgruppe nach außen und kontrolliere danach den Gesamtwiderstand.',
      'Start with a clear subnetwork and work outward, then check the total resistance.',
      'Начни с понятной части схемы и постепенно переходи к остальной, затем проверь общее сопротивление.',
    ],
  ],
  52: [
    [
      'Elektrische Leistung ist das Produkt aus Spannung und Stromstärke: P = U × I.',
      'Electrical power is voltage multiplied by current: P = U × I.',
      'Электрическая мощность равна произведению напряжения на ток: P = U × I.',
    ],
    [
      'Nutze Messwerte desselben Bauteils und achte darauf, dass das Ergebnis in Watt angegeben wird.',
      'Use readings from the same component and check that the result is in watts.',
      'Используй показания одного компонента и проверь, что результат выражен в ваттах.',
    ],
  ],
  53: [
    [
      'Die Energie eines Verbrauchers hängt von Leistung und Betriebsdauer ab: E = P × t.',
      'A load’s energy use depends on power and operating time: E = P × t.',
      'Энергия, потребляемая нагрузкой, зависит от мощности и времени работы: E = P × t.',
    ],
    [
      'Prüfe die Zeiteinheit und wandle sie passend zur gefragten Energieeinheit um.',
      'Check the time unit and convert it to match the requested energy unit.',
      'Проверь единицу времени и переведи её в соответствии с требуемой единицей энергии.',
    ],
  ],
  54: [
    [
      'Nicht jede Schaltung benötigt gleich viel Energie; Leistung und Nutzungszeit bestimmen den Verbrauch.',
      'Circuits do not all use the same energy; power and operating time determine consumption.',
      'Цепи расходуют разную энергию; потребление зависит от мощности и времени работы.',
    ],
    [
      'Vergleiche die Verbraucher anhand von P = U × I und berücksichtige, wie lange sie eingeschaltet sind.',
      'Compare loads using P = U × I and account for how long each is switched on.',
      'Сравни нагрузки по формуле P = U × I и учти, как долго каждая включена.',
    ],
  ],
  55: [
    [
      'Eine Sicherung reagiert auf die Stromstärke, nicht auf die räumliche Position eines Bauteils.',
      'A fuse responds to current, not to where a component is drawn on the workspace.',
      'Предохранитель реагирует на силу тока, а не на положение компонента на поле.',
    ],
    [
      'Baue das Schutzgerät in den Stromweg ein und vergleiche den Strom mit seinem Nennwert.',
      'Place the protective device in the current path and compare current with its rating.',
      'Включи защитное устройство в путь тока и сравни ток с его номиналом.',
    ],
  ],
  56: [
    [
      'Ein Multimeter muss auf die richtige Messgröße und einen passenden Messbereich eingestellt sein.',
      'A multimeter needs the correct measurement mode and a suitable range.',
      'Мультиметр нужно настроить на нужную величину и подходящий диапазон.',
    ],
    [
      'Wähle für Strom die Reihenschaltung und für Spannung den Parallelanschluss; achte auf eine gültige Anzeige.',
      'Use a series connection for current and a parallel connection for voltage; check that the reading is in range.',
      'Для измерения тока подключай прибор последовательно, для напряжения — параллельно; проверь диапазон.',
    ],
  ],
  57: [
    [
      'Fehlersuche wird einfacher, wenn du jeweils nur eine Verbindung oder Einstellung veränderst.',
      'Troubleshooting is easier when you change only one connection or setting at a time.',
      'Поиск неисправности проще, если менять только одно соединение или настройку за раз.',
    ],
    [
      'Lies die Diagnose und vergleiche den Stromweg, Messbereich und Schutzwert mit dem Missionsziel.',
      'Read the diagnostics and compare the current path, meter range, and protection rating with the objective.',
      'Прочитай диагностику и сравни путь тока, диапазон прибора и номинал защиты с целью задания.',
    ],
  ],
};

const localized = values => ({de: values[0], en: values[1], ru: values[2]});
const snapshot = existsSync(snapshotPath)
  ? JSON.parse(readFileSync(snapshotPath, 'utf8'))
  : {schemaVersion: 1, previousHints, authoredHints: {}};

if (JSON.stringify(snapshot.previousHints) !== JSON.stringify(previousHints)) {
  throw new Error('The saved previous-hint snapshot does not match campaign.v1.json; refusing to replace the migration baseline.');
}

snapshot.authoredHints ||= {};
let updated = 0;
for (const level of campaign.levels) {
  const id = String(level.id);
  const oldHints = snapshot.previousHints[id];
  const templates = suggestions[level.id];
  if (!oldHints || oldHints.length !== 1 || !templates) continue;

  const authored = [localized(templates[0]), localized(templates[1]), structuredClone(oldHints[0])];
  const matchesPrevious = JSON.stringify(level.hints) === JSON.stringify(oldHints);
  const matchesAuthored = JSON.stringify(level.hints) === JSON.stringify(snapshot.authoredHints[id]);
  if (!matchesPrevious && !matchesAuthored) continue;
  level.hints = authored;
  snapshot.authoredHints[id] = authored;
  updated++;
}

for (const id of Object.keys(snapshot.previousHints)) {
  if (!snapshot.authoredHints[id]) throw new Error(`Missing localized progressive hints for level ${id}`);
}

writeFileSync(campaignPath, `${JSON.stringify(campaign, null, 2)}\n`);
writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`Updated progressive hints for ${updated} levels; preserved original hints as the final step.`);