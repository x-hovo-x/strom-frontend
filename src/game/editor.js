import {componentByType, COMPONENTS, createComponent} from './catalog.js';
import {escapeHtml as e, localized, number, t} from './locales.js';
import {clone} from './state.js';
import {MAX_WIRE_POINTS, WIRE_POINT_LIMIT} from './circuit-validation.js';
import {routeWire} from './wire-routing.js';

const COLORS = ['#566ce8', '#e39b34', '#e36387', '#22a59a', '#8e66cd'];
const units = { voltage: 'V', resistance: 'Ω', onResistance: 'Ω', rating: 'A', forwardVoltage: 'V', thresholdVoltage: 'V', pickupVoltage: 'V', maxCurrent: 'A', temperature: '°C', light: '' };
const SVG_NS = 'http://www.w3.org/2000/svg';
const COMPONENT_LIMIT = 150;
const POSITION_LIMIT = 9000;
const editorInteractions = new WeakMap();
export const componentId = () => `c_${crypto.randomUUID()}`;

export function disposeEditorInteractions(root) {
  const dispose = editorInteractions.get(root);
  editorInteractions.delete(root);
  dispose?.();
}

export function terminalPosition(component, terminal) {
  const names = componentByType(component.type)?.terminals || ['p', 'n'];
  const index = names.indexOf(terminal);
  let dx = index === 0 ? -70 : 70;
  let dy = 0;
  if (names.length === 3) { dx = index === 0 ? -70 : 70; dy = index === 0 ? 0 : (index === 1 ? -28 : 28); }
  if (names.length === 4) { dx = index < 2 ? -70 : 70; dy = index % 2 ? 28 : -28; }
  const angle = (component.rotation || 0) * Math.PI / 180;
  return { x: component.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: component.y + dx * Math.sin(angle) + dy * Math.cos(angle) };
}

export function wirePath(circuit, wire) {
  const vertices = routeWire(circuit, wire, terminalPosition, componentByType);
  return vertices.length ? [`M ${vertices[0].x} ${vertices[0].y}`, ...vertices.slice(1).map(routePoint => `L ${routePoint.x} ${routePoint.y}`)].join(' ') : '';
}

function wireVertices(circuit, wire) {
  return routeWire(circuit, wire, terminalPosition, componentByType);
}

function segmentMidpoint(circuit, wire, segmentIndex) {
  const vertices = wireVertices(circuit, wire);
  if (vertices.length < 2) return {x: 0, y: 0};
  const index = Math.max(0, Math.min(vertices.length - 2, segmentIndex));
  const from = vertices[index];
  const to = vertices[index + 1];
  return {x: (from.x + to.x) / 2, y: (from.y + to.y) / 2};
}

function endpointPosition(circuit, wire, side) {
  const [componentId, terminal] = wire[side].split(':');
  const component = circuit.components.find(item => item.id === componentId);
  return component ? terminalPosition(component, terminal) : null;
}

function routeHandlesHtml(circuit, wire, reconnecting = null) {
  const selected = wire.points || [];
  const endpoints = ['from', 'to'].map(side => {
    const location = endpointPosition(circuit, wire, side);
    if (!location) return '';
    const active = reconnecting?.wireId === wire.id && reconnecting.side === side;
    return `<circle class="wire-endpoint-handle ${active ? 'reconnecting' : ''}" data-wire-endpoint="${e(wire.id)}" data-endpoint-side="${side}" data-editor-focus="wire-endpoint:${e(wire.id)}:${side}" role="button" tabindex="0" aria-label="${e(t('wireEndpointHandle', {side: t(`wireEndpoint_${side}`)}))}" aria-pressed="${active}" cx="${location.x}" cy="${location.y}" r="12"/>`;
  }).join('');
  const handles = selected.map((routePoint, index) => `<circle class="wire-bend-point" data-bend-point="${e(wire.id)}" data-point-index="${index}" data-editor-focus="bend:${e(wire.id)}:${index}" role="button" tabindex="0" aria-label="${e(t('bendPointLabel', { n: index + 1 }))}" cx="${routePoint.x}" cy="${routePoint.y}" r="10"/>`).join('');
  const terminals = circuit.components.flatMap(component => (componentByType(component.type)?.terminals || []).map(terminal => terminalPosition(component, terminal)));
  const segmentCount = Math.max(1, wireVertices(circuit, wire).length - 1);
  const insertions = Array.from({length: segmentCount}, (_, index) => {
    const location = segmentMidpoint(circuit, wire, index);
    if (terminals.some(terminal => Math.hypot(location.x - terminal.x, location.y - terminal.y) < 20)) return '';
    return `<circle class="wire-bend-insert" data-bend-insert="${e(wire.id)}" data-segment-index="${index}" data-editor-focus="bend-insert:${e(wire.id)}:${index}" role="button" tabindex="0" aria-label="${e(t('insertBendPoint'))}" cx="${location.x}" cy="${location.y}" r="8"/>`;
  }).join('');
  return `<g class="wire-route-controls" data-route-controls="${e(wire.id)}" aria-label="${e(t('wireRouteControls'))}">${insertions}${handles}${endpoints}</g>`;
}

function refreshWireGroup(group, circuit, wire) {
  const path = wirePath(circuit, wire);
  group.querySelectorAll('.wire-hit, .wire-line, .wire-flow').forEach(item => item.setAttribute('d', path));
  const terminals = circuit.components.flatMap(component => (componentByType(component.type)?.terminals || []).map(terminal => terminalPosition(component, terminal)));
  const controls = [...group.ownerSVGElement.querySelectorAll('[data-route-controls]')].filter(item => item.dataset.routeControls === wire.id);
  controls.forEach(control => {
    control.querySelectorAll('[data-bend-point]').forEach(handle => {
      const routePoint = wire.points?.[Number(handle.dataset.pointIndex)];
      if (routePoint) { handle.setAttribute('cx', routePoint.x); handle.setAttribute('cy', routePoint.y); }
    });
    control.querySelectorAll('[data-bend-insert]').forEach(handle => {
      const segmentIndex = Number(handle.dataset.segmentIndex);
      if (segmentIndex >= wireVertices(circuit, wire).length - 1) {
        handle.remove();
        return;
      }
      const location = segmentMidpoint(circuit, wire, segmentIndex);
      if (terminals.some(terminal => Math.hypot(location.x - terminal.x, location.y - terminal.y) < 20)) {
        handle.remove();
        return;
      }
      handle.setAttribute('cx', location.x); handle.setAttribute('cy', location.y);
    });
    control.querySelectorAll('[data-wire-endpoint]').forEach(handle => {
      const location = endpointPosition(circuit, wire, handle.dataset.endpointSide);
      if (location) { handle.setAttribute('cx', location.x); handle.setAttribute('cy', location.y); }
    });
  });
}

export function componentArt(type, lit = false, brightness = 1, closed = false, tripped = false) {
  const stroke = 'fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
  if (['battery', 'storage'].includes(type)) return `<g ${stroke}><path d="M-36 0h19m34 0h19M-17-23v46M-5-13v26M5-23v46M17-13v26"/><path d="M-34-20h10m-5-5v10" stroke-width="2"/></g>`;
  if (['bulb', 'led'].includes(type)) return `<g ${stroke}><circle r="24" fill="${lit ? '#ffdb69' : '#f1f3f8'}" fill-opacity="${lit ? .15 + .85 * brightness : 1}"/><path d="m-11-11 22 22m0-22-22 22M-37 0h13m48 0h13"/>${lit ? `<path d="M0-34v-6m0 74v6m-34-40h-6m74 0h6m-64-27-5-5m54 54 5 5m-54 0 5-5m49-49-5 5" stroke="#e3a328" opacity="${brightness}"/>` : ''}</g>`;
  if (['switch', 'motion', 'door', 'controller'].includes(type)) return `<g ${stroke}><path d="M-38 12h16m44 0h16M-22 12 ${closed ? '22 12' : '20-12'}"/><circle cx="-22" cy="12" r="3"/><circle cx="22" cy="12" r="3"/></g>`;
  if (['ammeter', 'voltmeter', 'multimeter'].includes(type)) return `<g ${stroke}><path d="M-39 0h15m48 0h15"/><circle r="24"/></g><text text-anchor="middle" y="8" font-size="${type === 'multimeter' ? 18 : 24}" fill="currentColor" font-weight="700">${type === 'ammeter' ? 'A' : type === 'voltmeter' ? 'V' : 'M'}</text>`;
  if (['resistor', 'potentiometer', 'ldr', 'ntc', 'heater'].includes(type)) return `<g ${stroke}><path d="M-39 0h13m52 0h13"/><rect x="-26" y="-12" width="52" height="24" rx="3" fill="#ffefd2"/>${type !== 'resistor' ? '<path d="M-14 25 15-26m-10 2 10-2-1 10"/>' : '<path d="M-12-10v20M0-10v20m12-20v20" stroke="#c49049"/>'}</g>`;
  if (type === 'capacitor') return `<g ${stroke}><path d="M-38 0h30m16 0h30M-8-24v48M8-24v48"/></g>`;
  if (type === 'diode') return `<g ${stroke}><path d="M-38 0h22m32 0h22M-16-20 16 0l-32 20zM16-21v42"/></g>`;
  if (['motor', 'generator'].includes(type)) return `<g ${stroke}><circle r="25"/><path d="M-40 0h15m50 0h15"/></g><text text-anchor="middle" y="8" font-size="24" fill="currentColor" font-weight="700">${type === 'motor' ? 'M' : 'G'}</text>`;
  if (type === 'solar') return `<g ${stroke}><path d="m-27-20-10 40h74L27-20zM-22 0h44M-9-20l-4 40M9-20l4 40"/></g>`;
  if (['coil', 'relay', 'transformer'].includes(type)) return `<g ${stroke}><path d="M-40 5h8c0-35 16-35 16 0 0-35 16-35 16 0 0-35 16-35 16 0 0-35 16-35 16 0h8"/></g>`;
  if (type === 'transistor') return `<g ${stroke}><circle r="29"/><path d="M-39 0h25M-14-19v38m0-9 37 19m-37-39 37-19M17 16l6 13-14-1"/></g>`;
  if (type === 'fuse' || type === 'breaker') return `<g ${stroke}><path d="M-40 0h15m50 0h15"/><rect x="-25" y="-13" width="50" height="26" rx="5"/>${tripped ? '<path d="m-15 17 30-34" stroke="#d15b52" stroke-width="5"/>' : type === 'breaker' ? '<path d="m-15 0 24-12" stroke="#5268bd"/>' : ''}</g>`;
  return `<g ${stroke}><rect x="-27" y="-24" width="54" height="48" rx="12"/><path d="M-40 0h13m54 0h13M-10 0h20M0-10v20"/></g>`;
}

export function libraryHtml(available) {
  return `<aside class="component-library panel"><div class="panel-heading"><span class="mini-icon">▦</span><h2>${t('components')}</h2></div><div class="library-grid">${COMPONENTS.filter(item => available.includes(item.type)).map(item => `<div class="library-item" title="${e(localized(item.description))}"><button type="button" class="library-add" data-add="${e(item.type)}"><svg viewBox="-50 -45 100 90" aria-hidden="true">${componentArt(item.type)}</svg><span>${e(localized(item.name))}</span><small>${t('add')} ＋</small></button><button type="button" class="library-drag-handle" data-drag-add="${e(item.type)}" draggable="true" aria-label="${e(t('dragComponent', { name: localized(item.name) }))}" title="${e(t('dragComponent', { name: localized(item.name) }))}">⠿</button></div>`).join('')}</div></aside>`;
}

function nodeHtml(component, state, highlightedTerminals = new Set()) {
  const definition = componentByType(component.type);
  if (!definition) return '';
  const componentName = localized(definition.name);
  const componentResult = state.simulation !== 'stopped' ? state.result?.components?.[component.id] : null;
  const measurement = state.result?.ok ? componentResult : null;
  const tripped = (component.type === 'fuse' || component.type === 'breaker') && componentResult?.tripped === true;
  const lit = state.result?.ok && !!measurement?.lit;
  const brightness = component.type === 'led' ? Math.min(1, Math.abs(measurement?.current || 0) / (component.params.maxCurrent || .02)) : Math.min(1, Math.sqrt(Math.max(0, measurement?.power || 0) / .81));
  const reference = /^[rlc]\d+$/.test(component.id) ? component.id.toUpperCase() : '';
  const nameLines = componentName.split(/\s+/).reduce((lines, word) => {
    const last = lines.at(-1);
    if (last && `${last} ${word}`.length <= 15) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);
  const visibleNameLines = nameLines.length <= 2 ? nameLines : [nameLines[0], `${nameLines[1].slice(0, 13)}…`];
  const nameY = visibleNameLines.length > 1 ? 27 : 34;
  return `<g data-component="${e(component.id)}" data-component-reference="${e(reference)}" data-editor-focus="component:${e(component.id)}" class="circuit-component ${state.selectedKind === 'component' && state.selected === component.id ? 'selected' : ''} ${lit && brightness > .1 ? 'illuminated' : ''}" transform="translate(${component.x} ${component.y}) rotate(${component.rotation || 0})" tabindex="0" role="button" aria-label="${e(`${componentName}${reference ? `, ${reference}` : ''}`)}">
    <rect class="component-card" x="-62" y="-49" width="124" height="98" rx="19"/>
    <text class="component-reference" x="43" y="-31" text-anchor="middle">${reference}</text>
    <g transform="translate(0 -6) scale(.8)">${componentArt(component.type, lit, brightness, component.params.closed, tripped)}</g>
    <text class="component-name" text-anchor="middle" y="${nameY}">${visibleNameLines.map((line, index) => `<tspan x="0" dy="${index ? 11 : 0}">${e(line)}</tspan>`).join('')}</text>
    <text class="component-reading ${tripped ? 'component-tripped' : ''}" text-anchor="middle" y="67">${tripped ? t('tripped') : component.type === 'multimeter' && measurement ? `${number(measurement.meterReading)} ${measurement.meterMode === 'current' ? 'A' : 'V'}${measurement.overrange ? ' ⚠' : ''}` : measurement ? `${number(measurement.voltage)} V · ${number(Math.abs(measurement.current), 4)} A` : valueLabel(component)}</text>
  </g>`;
}

function terminalLayerHtml(circuit, state, highlightedTerminals) {
  return `<g class="terminal-layers">${circuit.components.map(component => {
    const definition = componentByType(component.type);
    if (!definition) return '';
    return `<g class="terminal-layer" data-terminal-component="${e(component.id)}" transform="translate(${component.x} ${component.y}) rotate(${component.rotation || 0})">${definition.terminals.map(name => {
      const position = terminalPosition({...component, x: 0, y: 0, rotation: 0}, name);
      return `<g class="terminal ${state.pending === `${component.id}:${name}` ? 'pending' : ''} ${highlightedTerminals.has(`${component.id}:${name}`) ? 'wire-endpoint-selected' : ''}" data-terminal="${e(`${component.id}:${name}`)}" data-editor-focus="terminal:${e(component.id)}:${e(name)}" transform="translate(${position.x} ${position.y})" tabindex="0" role="button" aria-label="${e(`${localized(definition.name)}: ${t('terminal', {name})}`)}"><circle class="terminal-hit" r="16"/><circle r="7"/><text x="0" y="-13" text-anchor="middle">${e(name)}</text></g>`;
    }).join('')}</g>`;
  }).join('')}</g>`;
}

function terminalLabel(circuit, endpoint) {
  const [id, terminal] = endpoint.split(':');
  const connected = circuit.components.find(item => item.id === id);
  const definition = connected && componentByType(connected.type);
  return connected && definition ? `${localized(definition.name)} · ${t('terminal', { name: terminal })}` : endpoint;
}

function valueLabel(component) {
  if (component.type === 'multimeter') return `${number(component.params.range)} ${component.params.mode === 'current' ? 'A' : 'V'}`;
  if (component.params.voltage !== undefined) return `${number(component.params.voltage)} V`;
  if (component.type === 'switch') return t(component.params.closed ? 'closed' : 'open');
  if (component.params.resistance !== undefined) return `${number(component.params.resistance)} Ω`;
  if (component.params.rating !== undefined) return `${number(component.params.rating)} A`;
  return '';
}

function switchActionHtml(component, location) {
  return `<button type="button" class="primary switch-action" data-switch-toggle="${e(component.id)}" data-editor-focus="switch-toggle-${location}:${e(component.id)}">${t(component.params.closed ? 'openSwitch' : 'closeSwitch')}</button>`;
}

function switchStateHtml(component) {
  return t(component.params.closed ? 'switchStateClosed' : 'switchStateOpen');
}

export function workspaceHtml(state) {
  const circuit = state.history.value;
  const view = state.viewport;
  const powered = state.simulation === 'running' && state.result?.ok;
  const flowing = powered ? flowingWires(circuit, state.result) : new Set();
  const selectedWire = state.selectedKind === 'wire' ? circuit.wires.find(item => item.id === state.selected) : null;
  const highlightedTerminals = new Set(selectedWire ? [selectedWire.from, selectedWire.to] : []);
  const selectedSwitch = state.selectedKind === 'component'
    ? circuit.components.find(item => item.id === state.selected && item.type === 'switch') : null;
  const workspaceTip = state.reconnecting ? 'wireReconnectTip' : selectedSwitch ? 'switchSelectionTip' : selectedWire ? 'wireSelectionTip' : state.pending ? 'connectNext' : 'editorTip';
  return `<div class="workspace-shell"><div class="workspace-label"><span class="status-dot ${powered ? 'active' : ''}"></span>${t(state.simulation === 'running' ? 'running' : state.simulation === 'paused' ? 'paused' : 'stopped')}</div><svg id="circuit-workspace" class="circuit-workspace" viewBox="${view.x} ${view.y} ${view.width} ${view.height}" aria-label="${t('laboratory')}" tabindex="0"><defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#cbd7df"/></pattern></defs><rect x="-10000" y="-10000" width="20000" height="20000" fill="url(#grid)"/>
    ${circuit.components.map(component => nodeHtml(component, state, highlightedTerminals)).join('')}
    <g class="wires ${powered ? 'energized' : ''}">${circuit.wires.map((wire, index) => {
      const selected = selectedWire?.id === wire.id;
      const path = wirePath(circuit, wire);
      return `<g class="wire-group ${selected ? 'selected' : ''}" data-wire="${e(wire.id)}" data-route-point-count="${wire.points?.length || 0}" data-editor-focus="wire:${e(wire.id)}" role="${selected ? 'group' : 'button'}" tabindex="${selected ? '-1' : '0'}" aria-label="${e(t('wireLabel', {from: terminalLabel(circuit, wire.from), to: terminalLabel(circuit, wire.to)}))}"><path class="wire-hit" d="${path}"/><path class="wire-outline" d="${path}"/><path class="wire-line" stroke="${COLORS[index % COLORS.length]}" d="${path}"/>${flowing.has(wire.id) ? `<path class="wire-flow" d="${path}"/>` : ''}</g>`;
    }).join('')}</g>
    ${terminalLayerHtml(circuit, state, highlightedTerminals)}
    ${selectedWire ? routeHandlesHtml(circuit, selectedWire, state.reconnecting) : ''}</svg>${selectedSwitch ? `<div class="workspace-switch-control" role="group" aria-label="${e(localized(componentByType('switch').name))}"><div><strong>${e(localized(componentByType('switch').name))}</strong><span data-switch-state>${switchStateHtml(selectedSwitch)}</span></div>${switchActionHtml(selectedSwitch, 'workspace')}</div>` : ''}<div class="zoom-controls"><button data-zoom="in" aria-label="${t('zoomIn')}">＋</button><button data-zoom="fit" aria-label="${t('fit')}">⌖</button><button data-zoom="out" aria-label="${t('zoomOut')}">−</button></div><p class="workspace-tip">${t(workspaceTip)}</p></div>`;
}

function flowingWires(circuit, result) {
  const adjacent = new Map();
  const currents = new Map();
  for (const component of circuit.components) for (const [pin, current] of Object.entries(result.components[component.id]?.terminalCurrents || {})) currents.set(`${component.id}:${pin}`, current);
  for (const wire of circuit.wires) for (const terminal of [wire.from, wire.to]) {
    if (!adjacent.has(terminal)) adjacent.set(terminal, []);
    adjacent.get(terminal).push(wire);
  }
  const active = new Set();
  for (const wire of circuit.wires) {
    const visited = new Set([wire.from]);
    const pending = [wire.from];
    let current = 0;
    while (pending.length) {
      const terminal = pending.pop();
      current += currents.get(terminal) || 0;
      for (const edge of adjacent.get(terminal) || []) {
        if (edge.id === wire.id) continue;
        const other = edge.from === terminal ? edge.to : edge.from;
        if (!visited.has(other)) { visited.add(other); pending.push(other); }
      }
    }
    // Ideal redundant wire loops have no uniquely determined branch currents.
    if (!visited.has(wire.to) && Math.abs(current) > 1e-8) active.add(wire.id);
  }
  return active;
}

export function inspectorHtml(state) {
  const circuit = state.history.value;
  const component = state.selectedKind === 'component' ? circuit.components.find(item => item.id === state.selected) : null;
  const wire = state.selectedKind === 'wire' ? circuit.wires.find(item => item.id === state.selected) : null;
  if (wire) {
    const bendCount = wire.points?.length || 0;
    return `<section class="panel inspector"><h2>${t('wireSelected')}</h2><p class="muted wire-endpoints">${e(t('wireEnds', { from: terminalLabel(circuit, wire.from), to: terminalLabel(circuit, wire.to) }))}</p><p class="muted wire-route-help">${t('wireRouteHelp', { count: bendCount })}</p><p class="muted wire-endpoint-help">${t(state.reconnecting?.wireId === wire.id ? 'wireReconnectTip' : 'wireEndpointHelp')}</p><div class="wire-route-actions"><button type="button" data-route-action="add" data-editor-focus="wire-add-bend:${e(wire.id)}" ${bendCount >= MAX_WIRE_POINTS ? 'disabled' : ''}>＋ ${t('addBendPoint')}</button><button type="button" data-route-action="remove-last" data-editor-focus="wire-remove-bend:${e(wire.id)}" ${bendCount === 0 ? 'disabled' : ''}>− ${t('removeBendPoint')}</button><button type="button" data-route-action="reset" data-editor-focus="wire-reset-route:${e(wire.id)}" ${bendCount === 0 ? 'disabled' : ''}>${t('resetWireRoute')}</button></div><button class="danger-quiet" data-action="remove" data-editor-focus="wire-remove:${e(wire.id)}" aria-label="${t('removeWire')}">${t('removeWire')}</button></section>`;
  }
  if (!component) return `<section class="panel inspector"><h2>${t('properties')}</h2><p class="muted">${t('selectComponent')}</p></section>`;
  const definition = componentByType(component.type);
  return `<section class="panel inspector"><h2>${e(localized(definition.name))}</h2><p class="muted">${e(localized(definition.description))}</p>${Object.entries(component.params).filter(([key]) => !(component.type === 'switch' && key === 'closed') && (key in units || key === 'closed' || (component.type === 'multimeter' && ['mode', 'range'].includes(key)))).map(([key, value]) => key === 'closed' ? `<label class="toggle-line"><span>${t('closed')}</span><input type="checkbox" data-param="closed" data-editor-focus="param:${e(component.id)}:closed" ${value ? 'checked' : ''}></label>` : key === 'mode' && component.type === 'multimeter' ? `<label class="field">${t('meterMode')}<select data-param="mode" data-editor-focus="param:${e(component.id)}:mode"><option value="voltage" ${value === 'voltage' ? 'selected' : ''}>${t('voltage')}</option><option value="current" ${value === 'current' ? 'selected' : ''}>${t('current')}</option></select></label>` : `<label class="field">${t(key)} ${key === 'range' ? `(${component.params.mode === 'current' ? 'A' : 'V'})` : units[key] ? `(${units[key]})` : ''}<input type="number" data-param="${key}" data-editor-focus="param:${e(component.id)}:${e(key)}" value="${value}" step="any" min="${key === 'temperature' ? '-80' : key === 'light' ? '0' : '.000001'}" ${key === 'light' ? 'max="1"' : ''}></label>`).join('')}${component.type === 'switch' ? `<div class="inspector-switch-control"><span class="switch-current-state" data-switch-state>${switchStateHtml(component)}</span>${switchActionHtml(component, 'inspector')}</div>` : ''}${component.type === 'multimeter' && state.result?.components?.[component.id]?.overrange ? `<p class="meter-overrange" role="alert">${t('meterOverrange')}</p>` : ''}<div class="button-row"><button data-action="rotate" data-editor-focus="component-rotate:${e(component.id)}">↻ ${t('rotate')}</button><button class="danger-quiet" data-action="remove" data-editor-focus="component-remove:${e(component.id)}">${t('remove')}</button></div></section>`;
}

export function bindEditor(root, state, { mutate, render, changed }) {
  disposeEditorInteractions(root);
  const svg = root.querySelector('#circuit-workspace');
  if (!svg) return;
  const point = event => new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  let cancelActiveGesture = null;
  const dispose = () => cancelActiveGesture?.(false);
  editorInteractions.set(root, dispose);
  const placementBounds = (recenter = false) => {
    const view = state.viewport;
    const insetX = 70;
    const insetY = 60;
    if (recenter) {
      if (view.x + view.width - insetX < -POSITION_LIMIT) view.x = -POSITION_LIMIT - view.width + insetX;
      if (view.x + insetX > POSITION_LIMIT) view.x = POSITION_LIMIT - insetX;
      if (view.y + view.height - insetY < -POSITION_LIMIT) view.y = -POSITION_LIMIT - view.height + insetY;
      if (view.y + insetY > POSITION_LIMIT) view.y = POSITION_LIMIT - insetY;
    }
    const bounds = {
      minX: Math.max(-POSITION_LIMIT, view.x + insetX),
      maxX: Math.min(POSITION_LIMIT, view.x + view.width - insetX),
      minY: Math.max(-POSITION_LIMIT, view.y + insetY),
      maxY: Math.min(POSITION_LIMIT, view.y + view.height - insetY),
    };
    return bounds.minX <= bounds.maxX && bounds.minY <= bounds.maxY ? bounds : null;
  };
  const clampPoint = (location, bounds) => ({
    x: Math.max(bounds.minX, Math.min(bounds.maxX, location.x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, location.y)),
  });
  const clampRoutePoint = location => ({
    x: Math.max(-WIRE_POINT_LIMIT, Math.min(WIRE_POINT_LIMIT, location.x)),
    y: Math.max(-WIRE_POINT_LIMIT, Math.min(WIRE_POINT_LIMIT, location.y)),
  });
  const insertBendPoint = (circuit, wireId, segmentIndex = 0) => {
    const wire = circuit.wires.find(item => item.id === wireId);
    if (!wire || (wire.points?.length || 0) >= MAX_WIRE_POINTS) return false;
    const pointIndex = Math.max(0, Math.min(wire.points?.length || 0, segmentIndex));
    const location = clampRoutePoint(segmentMidpoint(circuit, wire, pointIndex));
    wire.points ||= [];
    wire.points.splice(pointIndex, 0, location);
    return true;
  };
  const removeBendPoint = (circuit, wireId, pointIndex) => {
    const wire = circuit.wires.find(item => item.id === wireId);
    if (!wire?.points?.length || pointIndex < 0 || pointIndex >= wire.points.length) return false;
    wire.points.splice(pointIndex, 1);
    if (!wire.points.length) delete wire.points;
    return true;
  };
  const refreshDraftWires = draft => {
    svg.querySelectorAll('[data-wire]').forEach(group => {
      const wire = draft.wires.find(item => item.id === group.dataset.wire);
      if (wire) refreshWireGroup(group, draft, wire);
    });
    draft.components.forEach(component => {
      const layer = svg.querySelector(`[data-terminal-component="${CSS.escape(component.id)}"]`);
      if (layer) layer.setAttribute('transform', `translate(${component.x} ${component.y}) rotate(${component.rotation || 0})`);
    });
  };
  const beginBendDrag = (handle, event) => {
    const wireId = handle.dataset.bendPoint;
    const pointIndex = Number(handle.dataset.pointIndex);
    state.selected = wireId;
    state.selectedKind = 'wire';
    state.pending = null;
    const draft = clone(state.history.value);
    const wire = draft.wires.find(item => item.id === wireId);
    const original = wire?.points?.[pointIndex];
    if (!original) return;
    handle.focus({preventScroll: true});
    const start = point(event);
    const pointerId = event.pointerId;
    let active = true;
    let moved = false;
    const cleanup = () => {
      if (!active) return;
      active = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('keydown', onKeyDown);
      svg.removeEventListener('lostpointercapture', onLostCapture);
      if (cancelActiveGesture === abort) cancelActiveGesture = null;
      if (svg.hasPointerCapture?.(pointerId)) svg.releasePointerCapture(pointerId);
    };
    const move = next => {
      if (!active || next.pointerId !== pointerId) return;
      const location = point(next);
      if (Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) > 3) moved = true;
      wire.points[pointIndex] = clampRoutePoint({x: original.x + location.x - start.x, y: original.y + location.y - start.y});
      const group = svg.querySelector(`[data-wire="${CSS.escape(wireId)}"]`);
      if (group) refreshWireGroup(group, draft, wire);
    };
    const finish = next => {
      if (!active || next.pointerId !== pointerId) return;
      cleanup();
      if (moved) { state.history.commit(draft); changed(); }
      render();
    };
    const abort = renderAfter => {
      if (!active) return;
      cleanup();
      if (renderAfter) render();
    };
    const onCancel = next => { if (next.pointerId === pointerId) abort(true); };
    const onLostCapture = next => { if (next.pointerId === pointerId) abort(true); };
    const onBlur = () => abort(true);
    const onKeyDown = next => { if (next.key === 'Escape') { next.preventDefault(); abort(true); } };
    cancelActiveGesture?.(false);
    cancelActiveGesture = abort;
    try { svg.setPointerCapture(pointerId); } catch { /* Window listeners still handle cancellation. */ }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onBlur);
    document.addEventListener('keydown', onKeyDown);
    svg.addEventListener('lostpointercapture', onLostCapture);
    event.preventDefault();
  };
  const fitView = () => {
    const circuit = state.history.value;
    const bounds = [
      ...circuit.components.map(item => ({x: item.x, y: item.y})),
      ...circuit.wires.flatMap(wire => wireVertices(circuit, wire)),
    ];
    if (!bounds.length) state.viewport = {x: 0, y: 0, width: 1000, height: 620};
    else {
      const left = Math.min(...bounds.map(item => item.x)) - 130;
      const top = Math.min(...bounds.map(item => item.y)) - 140;
      const width = Math.max(350, Math.max(...bounds.map(item => item.x)) + 130 - left);
      const height = Math.max(250, Math.max(...bounds.map(item => item.y)) + 140 - top);
      const aspect = svg.clientWidth / svg.clientHeight;
      state.viewport = {x: left, y: top, width: Math.max(width, height * aspect), height: Math.max(height, width / aspect)};
    }
    render();
  };
  const connect = terminal => {
    if (state.reconnecting) {
      reconnectEndpoint(state.reconnecting.wireId, state.reconnecting.side, terminal);
      return;
    }
    if (!state.pending) { state.pending = terminal; render(); return; }
    if (terminal !== state.pending) {
      const from = state.pending;
      mutate(circuit => {
        if (circuit.wires.length < 400 && !circuit.wires.some(wire => (wire.from === from && wire.to === terminal) || (wire.to === from && wire.from === terminal))) circuit.wires.push({ id: `w_${crypto.randomUUID()}`, from, to: terminal });
      });
    }
    state.pending = null;
    render();
  };
  const reconnectEndpoint = (wireId, side, terminal) => {
    const wire = state.history.value.wires.find(item => item.id === wireId);
    const [componentId, terminalName] = String(terminal).split(':');
    const component = state.history.value.components.find(item => item.id === componentId);
    const validTerminal = componentByType(component?.type)?.terminals?.includes(terminalName);
    if (!wire || !validTerminal) return false;
    if (wire[side] === terminal) {
      state.reconnecting = null;
      render();
      return false;
    }
    const other = wire[side === 'from' ? 'to' : 'from'];
    const duplicate = terminal === other || state.history.value.wires.some(item => item.id !== wireId
      && ((item.from === terminal && item.to === other) || (item.to === terminal && item.from === other)));
    if (duplicate) {
      state.reconnecting = null;
      state.notice = 'wireAlreadyConnected';
      render();
      return false;
    }
    state.reconnecting = null;
    state.pending = null;
    state.selected = wireId;
    state.selectedKind = 'wire';
    mutate(circuit => {
      const selectedWire = circuit.wires.find(item => item.id === wireId);
      if (selectedWire) selectedWire[side] = terminal;
    });
    return true;
  };
  const beginEndpointDrag = (handle, event) => {
    const wireId = handle.dataset.wireEndpoint;
    const side = handle.dataset.endpointSide;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    let active = true;
    let moved = false;
    let highlightedTerminal = null;
    const cleanup = () => {
      if (!active) return;
      active = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('keydown', onKeyDown);
      svg.removeEventListener('lostpointercapture', onLostCapture);
      highlightedTerminal?.classList.remove('wire-reconnect-target');
      handle.classList.remove('dragging');
      if (cancelActiveGesture === abort) cancelActiveGesture = null;
      if (svg.hasPointerCapture?.(pointerId)) svg.releasePointerCapture(pointerId);
    };
    const abort = renderAfter => {
      if (!active) return;
      cleanup();
      if (renderAfter) render();
    };
    const onMove = next => {
      if (!active || next.pointerId !== pointerId) return;
      if (Math.hypot(next.clientX - startX, next.clientY - startY) > 3) moved = true;
      if (!moved) return;
      const location = point(next);
      handle.setAttribute('cx', location.x);
      handle.setAttribute('cy', location.y);
      handle.classList.add('dragging');
      const terminal = document.elementFromPoint(next.clientX, next.clientY)?.closest('[data-terminal]') || null;
      if (terminal !== highlightedTerminal) {
        highlightedTerminal?.classList.remove('wire-reconnect-target');
        highlightedTerminal = terminal;
        highlightedTerminal?.classList.add('wire-reconnect-target');
      }
    };
    const onUp = next => {
      if (!active || next.pointerId !== pointerId) return;
      if (!moved) {
        cleanup();
        state.selected = wireId;
        state.selectedKind = 'wire';
        state.pending = null;
        state.reconnecting = {wireId, side};
        render();
        return;
      }
      const terminal = document.elementFromPoint(next.clientX, next.clientY)?.closest('[data-terminal]')?.dataset.terminal;
      cleanup();
      if (terminal) reconnectEndpoint(wireId, side, terminal);
      else render();
    };
    const onCancel = next => { if (next.pointerId === pointerId) abort(true); };
    const onLostCapture = next => { if (next.pointerId === pointerId) abort(true); };
    const onBlur = () => abort(true);
    const onKeyDown = next => { if (next.key === 'Escape') { next.preventDefault(); abort(true); } };
    cancelActiveGesture?.(false);
    cancelActiveGesture = abort;
    try { svg.setPointerCapture(pointerId); } catch { /* Window listeners still handle cancellation. */ }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onBlur);
    document.addEventListener('keydown', onKeyDown);
    svg.addEventListener('lostpointercapture', onLostCapture);
  };
  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    const endpointHandle = event.target.closest('[data-wire-endpoint]');
    if (endpointHandle) { event.preventDefault(); event.stopPropagation(); beginEndpointDrag(endpointHandle, event); return; }
    const bendHandle = event.target.closest('[data-bend-point]');
    if (bendHandle) { event.preventDefault(); event.stopPropagation(); beginBendDrag(bendHandle, event); return; }
    const insertionHandle = event.target.closest('[data-bend-insert]');
    if (insertionHandle) {
      event.preventDefault(); event.stopPropagation();
      const wireId = insertionHandle.dataset.bendInsert;
      const segmentIndex = Number(insertionHandle.dataset.segmentIndex);
      state.selected = wireId; state.selectedKind = 'wire'; state.pending = null;
      mutate(circuit => { insertBendPoint(circuit, wireId, segmentIndex); });
      return;
    }
    const terminal = event.target.closest('[data-terminal]');
    if (terminal) { event.preventDefault(); terminal.focus({ preventScroll: true }); connect(terminal.dataset.terminal); return; }
    const wire = event.target.closest('[data-wire]');
    if (wire) { event.preventDefault(); wire.focus({ preventScroll: true }); state.selected = wire.dataset.wire; state.selectedKind = 'wire'; state.pending = null; render(); return; }
    const node = event.target.closest('[data-component]');
    if (node) node.focus({ preventScroll: true });
    const start = point(event);
    const originalView = { ...state.viewport };
    const draft = clone(state.history.value);
    const component = draft.components.find(item => item.id === node?.dataset.component);
    const original = component ? { x: component.x, y: component.y } : null;
    const pointerId = event.pointerId;
    let moved = false;
    let active = true;
    const cleanup = () => {
      if (!active) return;
      active = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('keydown', onKeyDown);
      svg.removeEventListener('lostpointercapture', onLostCapture);
      if (cancelActiveGesture === abort) cancelActiveGesture = null;
      if (svg.hasPointerCapture?.(pointerId)) svg.releasePointerCapture(pointerId);
    };
    const move = next => {
      if (!active || next.pointerId !== pointerId) return;
      const current = point(next);
      if (Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) > 3) moved = true;
      if (component) {
        component.x = Math.max(-POSITION_LIMIT, Math.min(POSITION_LIMIT, original.x + current.x - start.x));
        component.y = Math.max(-POSITION_LIMIT, Math.min(POSITION_LIMIT, original.y + current.y - start.y));
        node.setAttribute('transform', `translate(${component.x} ${component.y}) rotate(${component.rotation || 0})`);
        refreshDraftWires(draft);
      } else {
        const bounds = svg.getBoundingClientRect();
        state.viewport.x = originalView.x - (next.clientX - event.clientX) * originalView.width / bounds.width;
        state.viewport.y = originalView.y - (next.clientY - event.clientY) * originalView.height / bounds.height;
        svg.setAttribute('viewBox', `${state.viewport.x} ${state.viewport.y} ${state.viewport.width} ${state.viewport.height}`);
      }
    };
    const finish = next => {
      if (!active || next.pointerId !== pointerId) return;
      cleanup();
      if (component) {
        state.selected = component.id;
        state.selectedKind = 'component';
        if (moved) { state.history.commit(draft); changed(); }
      } else if (!moved) { state.selected = null; state.selectedKind = null; state.pending = null; }
      render();
    };
    const abort = renderAfter => {
      if (!active) return;
      if (component) node.setAttribute('transform', `translate(${original.x} ${original.y}) rotate(${component.rotation || 0})`);
      state.viewport = originalView;
      cleanup();
      if (renderAfter) render();
    };
    const onPointerCancel = next => { if (next.pointerId === pointerId) abort(true); };
    const onLostCapture = next => { if (next.pointerId === pointerId) abort(true); };
    const onBlur = () => abort(true);
    const onKeyDown = next => { if (next.key === 'Escape') { next.preventDefault(); abort(true); } };
    cancelActiveGesture?.(false);
    cancelActiveGesture = abort;
    try { svg.setPointerCapture(pointerId); } catch { /* Window listeners still handle cancellation. */ }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', onBlur);
    document.addEventListener('keydown', onKeyDown);
    svg.addEventListener('lostpointercapture', onLostCapture);
    event.preventDefault();
  });
  svg.addEventListener('click', event => {
    if (!state.reconnecting) return;
    const terminal = event.target.closest('[data-terminal]');
    if (!terminal) return;
    event.preventDefault();
    event.stopPropagation();
    reconnectEndpoint(state.reconnecting.wireId, state.reconnecting.side, terminal.dataset.terminal);
  });
  const zoom = (factor, center = { x: state.viewport.x + state.viewport.width / 2, y: state.viewport.y + state.viewport.height / 2 }) => {
    const view = state.viewport;
    const width = Math.min(2500, Math.max(350, view.width * factor));
    const ratio = width / view.width;
    state.viewport = { x: center.x - (center.x - view.x) * ratio, y: center.y - (center.y - view.y) * ratio, width, height: view.height * ratio };
    render();
  };
  root.querySelectorAll('[data-zoom]').forEach(button => button.onclick = () => {
    if (button.dataset.zoom === 'fit') {
      fitView();
    }
    else zoom(button.dataset.zoom === 'in' ? .8 : 1.25);
  });
  svg.addEventListener('wheel', event => { event.preventDefault(); zoom(event.deltaY > 0 ? 1.1 : .9, point(event)); }, { passive: false });
  const add = (type, location) => {
    if (state.history.value.components.length >= COMPONENT_LIMIT || ![...root.querySelectorAll('[data-add]')].some(item => item.dataset.add === type)) return false;
    const bounds = placementBounds(!location);
    if (!bounds) return false;
    const id = componentId();
    state.selected = id;
    state.selectedKind = 'component';
    const offset = state.history.value.components.length % 5;
    const center = { x: state.viewport.x + state.viewport.width / 2 + offset * 24, y: state.viewport.y + state.viewport.height / 2 + offset * 18 };
    const position = clampPoint(location || center, bounds);
    mutate(circuit => circuit.components.push(createComponent(type, id, position.x, position.y)));
    return true;
  };
  root.querySelectorAll('[data-add]').forEach(button => {
    button.onclick = () => add(button.dataset.add);
  });
  root.querySelectorAll('[data-drag-add]').forEach(handle => {
    const type = handle.dataset.dragAdd;
    handle.ondragstart = event => {
      if (!event.dataTransfer || !type) return;
      event.dataTransfer.setData('text/component', type);
      event.dataTransfer.effectAllowed = 'copy';
    };
    let suppressClick = false;
    let clickReset = null;
    const suppressNextClick = () => {
      suppressClick = true;
      if (clickReset) clearTimeout(clickReset);
      clickReset = setTimeout(() => { suppressClick = false; }, 0);
    };
    handle.onclick = event => {
      if (suppressClick) { event.preventDefault(); suppressClick = false; return; }
      add(type);
    };
    handle.ondragend = suppressNextClick;
    handle.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary) return;
      if (event.pointerType === 'mouse') return;
      event.preventDefault();
      cancelActiveGesture?.(false);
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      const preview = document.createElementNS(SVG_NS, 'g');
      preview.classList.add('placement-preview');
      preview.setAttribute('aria-hidden', 'true');
      const card = document.createElementNS(SVG_NS, 'rect');
      card.setAttribute('class', 'placement-preview-card');
      card.setAttribute('x', '-62'); card.setAttribute('y', '-49');
      card.setAttribute('width', '124'); card.setAttribute('height', '98');
      card.setAttribute('rx', '19');
      const art = document.createElementNS(SVG_NS, 'g');
      art.setAttribute('transform', 'translate(0 -6) scale(.8)');
      art.innerHTML = componentArt(type);
      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('class', 'placement-preview-label');
      label.setAttribute('text-anchor', 'middle'); label.setAttribute('y', '34');
      label.textContent = localized(componentByType(type).name);
      preview.append(card, art, label);
      svg.append(preview);
      let active = true;
      let moved = false;
      let onWorkspace = false;
      let location = null;
      let valid = false;
      const update = next => {
        if (!active || next.pointerId !== pointerId) return;
        if (Math.hypot(next.clientX - startX, next.clientY - startY) > 4) moved = true;
        const target = document.elementFromPoint(next.clientX, next.clientY);
        onWorkspace = target?.closest('#circuit-workspace') === svg;
        const bounds = placementBounds();
        valid = onWorkspace && !!bounds && state.history.value.components.length < COMPONENT_LIMIT;
        if (onWorkspace && bounds) {
          location = clampPoint(point(next), bounds);
          preview.setAttribute('transform', `translate(${location.x} ${location.y})`);
          preview.setAttribute('visibility', 'visible');
          preview.classList.toggle('valid', valid);
          preview.classList.toggle('invalid', !valid);
          svg.classList.toggle('drop-target-valid', valid);
          svg.classList.toggle('drop-target-invalid', !valid);
        } else {
          location = null;
          preview.setAttribute('visibility', 'hidden');
          preview.classList.remove('valid', 'invalid');
          svg.classList.remove('drop-target-valid', 'drop-target-invalid');
        }
      };
      const cleanup = () => {
        if (!active) return;
        active = false;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('blur', onBlur);
        document.removeEventListener('keydown', onKeyDown);
        handle.removeEventListener('lostpointercapture', onLostCapture);
        preview.remove();
        svg.classList.remove('drop-target-valid', 'drop-target-invalid');
        if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
        if (cancelActiveGesture === abort) cancelActiveGesture = null;
      };
      const abort = renderAfter => {
        if (!active) return;
        suppressNextClick();
        cleanup();
        if (renderAfter) render();
      };
      const onMove = next => update(next);
      const onUp = next => {
        if (!active || next.pointerId !== pointerId) return;
        update(next);
        const shouldDrop = valid;
        const shouldTap = !moved && !onWorkspace;
        const dropLocation = location;
        suppressNextClick();
        cleanup();
        if (shouldDrop) add(type, dropLocation);
        else if (shouldTap) add(type);
      };
      const onCancel = next => { if (next.pointerId === pointerId) abort(true); };
      const onLostCapture = next => { if (next.pointerId === pointerId) abort(true); };
      const onBlur = () => abort(true);
      const onKeyDown = next => { if (next.key === 'Escape') { next.preventDefault(); abort(true); } };
      cancelActiveGesture = abort;
      try { handle.setPointerCapture(pointerId); } catch { /* Window listeners still handle cancellation. */ }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('blur', onBlur);
      document.addEventListener('keydown', onKeyDown);
      handle.addEventListener('lostpointercapture', onLostCapture);
    };
  });
  svg.ondragover = event => event.preventDefault();
  svg.ondblclick = event => {
    const id = event.target.closest('[data-component]')?.dataset.component;
    const component = state.history.value.components.find(item => item.id === id);
    if (component?.type === 'switch') mutate(circuit => { const selected = circuit.components.find(item => item.id === id); selected.params.closed = !selected.params.closed; });
  };
  svg.ondrop = event => { event.preventDefault(); const type = event.dataTransfer.getData('text/component'); if (COMPONENTS.some(item => item.type === type)) add(type, point(event)); };
  root.querySelectorAll('[data-param]').forEach(input => input.onchange = () => {
    if (!input.checkValidity()) { input.reportValidity(); return; }
    const value = input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    mutate(circuit => { const component = circuit.components.find(item => item.id === state.selected); if (component) component.params[input.dataset.param] = value; });
  });
  root.querySelectorAll('[data-switch-toggle]').forEach(button => button.onclick = () => {
    const id = button.dataset.switchToggle;
    if (state.selectedKind !== 'component' || state.selected !== id) return;
    mutate(circuit => {
      const component = circuit.components.find(item => item.id === id && item.type === 'switch');
      if (component) component.params.closed = !component.params.closed;
    });
  });
  svg.onkeydown = event => {
    if (event.key === 'Escape' && state.reconnecting) {
      event.preventDefault(); event.stopPropagation();
      state.reconnecting = null;
      render();
      return;
    }
    const endpointHandle = event.target.closest('[data-wire-endpoint]');
    if (endpointHandle && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); event.stopPropagation();
      state.selected = endpointHandle.dataset.wireEndpoint;
      state.selectedKind = 'wire';
      state.pending = null;
      state.reconnecting = {wireId: endpointHandle.dataset.wireEndpoint, side: endpointHandle.dataset.endpointSide};
      render();
      return;
    }
    const bendHandle = event.target.closest('[data-bend-point]');
    if (bendHandle) {
      const keyDeltas = {ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12]};
      if (keyDeltas[event.key]) {
        event.preventDefault(); event.stopPropagation();
        const [dx, dy] = keyDeltas[event.key];
        const wireId = bendHandle.dataset.bendPoint;
        const pointIndex = Number(bendHandle.dataset.pointIndex);
        mutate(circuit => {
          const routePoint = circuit.wires.find(item => item.id === wireId)?.points?.[pointIndex];
          if (routePoint) Object.assign(routePoint, clampRoutePoint({x: routePoint.x + dx, y: routePoint.y + dy}));
        });
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault(); event.stopPropagation();
        const wireId = bendHandle.dataset.bendPoint;
        const pointIndex = Number(bendHandle.dataset.pointIndex);
        mutate(circuit => { removeBendPoint(circuit, wireId, pointIndex); });
        root.querySelector('#circuit-workspace')?.focus({preventScroll: true});
        return;
      }
    }
    const insertionHandle = event.target.closest('[data-bend-insert]');
    if (insertionHandle && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); event.stopPropagation();
      const wireId = insertionHandle.dataset.bendInsert;
      const segmentIndex = Number(insertionHandle.dataset.segmentIndex);
      state.selected = wireId; state.selectedKind = 'wire'; state.pending = null;
      mutate(circuit => { insertBendPoint(circuit, wireId, segmentIndex); });
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      const terminal = event.target.closest('[data-terminal]');
      const wire = event.target.closest('[data-wire]');
      const node = event.target.closest('[data-component]');
      if (terminal) connect(terminal.dataset.terminal);
      else if (wire) { state.selected = wire.dataset.wire; state.selectedKind = 'wire'; state.pending = null; render(); }
      else if (node) { state.selected = node.dataset.component; state.selectedKind = 'component'; render(); }
      event.preventDefault();
    }
    const focusedNode = event.target.closest('[data-component]');
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) && focusedNode) {
      event.preventDefault();
      const id = focusedNode.dataset.component;
      const component = state.history.value.components.find(item => item.id === id);
      if (!component) return;
      const x = Math.max(-POSITION_LIMIT, Math.min(POSITION_LIMIT, component.x + (event.key === 'ArrowLeft' ? -12 : event.key === 'ArrowRight' ? 12 : 0)));
      const y = Math.max(-POSITION_LIMIT, Math.min(POSITION_LIMIT, component.y + (event.key === 'ArrowUp' ? -12 : event.key === 'ArrowDown' ? 12 : 0)));
      if (x === component.x && y === component.y) return;
      state.selected = id;
      state.selectedKind = 'component';
      mutate(circuit => { const selected = circuit.components.find(item => item.id === id); if (selected) { selected.x = x; selected.y = y; } });
    }
  };
  root.querySelectorAll('[data-route-action]').forEach(button => button.onclick = () => {
    const wireId = state.selectedKind === 'wire' ? state.selected : null;
    if (!wireId) return;
    const action = button.dataset.routeAction;
    if (action === 'add') {
      const wire = state.history.value.wires.find(item => item.id === wireId);
      const points = wire?.points || [];
      if (points.length >= MAX_WIRE_POINTS) return;
      const circuit = state.history.value;
      const vertices = wireVertices(circuit, wire);
      let segmentIndex = 0;
      let longest = -1;
      for (let index = 0; index < vertices.length - 1; index++) {
        const length = Math.hypot(vertices[index + 1].x - vertices[index].x, vertices[index + 1].y - vertices[index].y);
        if (length > longest) { longest = length; segmentIndex = index; }
      }
      mutate(next => { insertBendPoint(next, wireId, segmentIndex); });
    } else if (action === 'remove-last') {
      const wire = state.history.value.wires.find(item => item.id === wireId);
      mutate(next => { removeBendPoint(next, wireId, (wire?.points?.length || 0) - 1); });
    } else if (action === 'reset') {
      mutate(next => { const wire = next.wires.find(item => item.id === wireId); if (wire) delete wire.points; });
    }
  });
}