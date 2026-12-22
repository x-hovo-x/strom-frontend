import {evaluateHome, ROOMS, upgradeHome} from './home.js';
import {escapeHtml as e, number, t} from './locales.js';

const icons = {light: '☀', heater: '♨', alarm: '♢', blinds: '▤', solar: '▦', storage: '▰', sensor: '◉', controller: '⌘'};
const deviceKey = device => device.type === 'sensor' ? `sensor_${device.sensor}` : `device_${device.type}`;
const deviceIcon = device => device.type === 'sensor' ? ({motion: '◉', dark: '◐', temperature: '🌡', door: '▣', window: '▤'}[device.sensor] || icons.sensor) : icons[device.type] || '•';
const byId = devices => new Map(devices.map(device => [device.id, device]));
const optionList = (items, selected, label) => items.map(item => `<option value="${e(item.id)}" ${item.type === 'sensor' ? `data-sensor="${e(item.sensor)}"` : ''} ${item.id === selected ? 'selected' : ''}>${e(label(item))}</option>`).join('');
const deviceOptions = (items, selected, label) => `${selected && !items.some(item => item.id === selected)
  ? `<option value="${e(selected)}" selected>${t('missingDevice')} · ${e(selected)}</option>` : ''}${optionList(items, selected, label)}`;

function renderDeviceLabel(device) {
  return device ? `${t(device.room)} · ${t(deviceKey(device))}` : t('missingDevice');
}

function environmentFields(room, environment) {
  const checks = ['motion', 'dark', 'door', 'window'];
  return `${checks.map(signal => `<label class="toggle-line home-environment-toggle"><span>${t(`${signal}Input`)}</span><input id="env-${room}-${signal}" type="checkbox" data-room-environment="${room}:${signal}" ${environment[signal] ? 'checked' : ''}></label>`).join('')}<label class="field">${t('temperature')} (°C)<input id="env-${room}-temperature" data-room-environment="${room}:temperature" type="number" min="-50" max="60" value="${environment.temperature}"></label>`;
}

function ruleForm(home, rule = null, result = null) {
  const sensors = home.devices.filter(device => device.type === 'sensor');
  const darknessSensors = sensors.filter(device => device.sensor === 'dark');
  const controllers = home.devices.filter(device => device.type === 'controller');
  const actuators = home.devices.filter(device => ['light', 'heater', 'alarm', 'blinds'].includes(device.type));
  const status = rule ? result.ruleStatuses.find(item => item.id === rule.id) : null;
  const selectedSensor = home.devices.find(device => device.id === rule?.sensorId);
  const sensorSelection = rule?.sensorId || sensors[0]?.id || '';
  const controllerSelection = rule?.controllerId || controllers[0]?.id || '';
  const actuatorSelection = rule?.actuatorId || actuators[0]?.id || '';
  const reason = status?.reason ? t(`signalReason_${status.reason}`) : '';
  const stateLabel = !status?.connected ? t('ruleDisconnectedPath', {reason})
    : status.matched ? t('ruleActive') : t('ruleWaiting');
  const formId = rule ? `rule:${rule.id}` : 'add-rule';
  const prefix = rule ? `data-edit-rule data-rule-id="${e(rule.id)}"` : 'id="add-rule"';
  return `<form ${prefix} data-preserve-form data-form-key="${e(formId)}" class="automation-rule-form ${status?.connected ? '' : rule ? 'rule-disconnected' : ''}">
    <div class="inline-form rule-edit-fields">
      <label class="field">${t('sensorDevice')}<select name="sensorId" required ${sensors.length || rule?.sensorId ? '' : 'disabled'}>${sensors.length || rule?.sensorId ? deviceOptions(sensors, sensorSelection, renderDeviceLabel) : `<option value="">${t('addSensorFirst')}</option>`}</select></label>
      <label class="field">${t('controllerDevice')}<select name="controllerId" required ${controllers.length || rule?.controllerId ? '' : 'disabled'}>${controllers.length || rule?.controllerId ? deviceOptions(controllers, controllerSelection, renderDeviceLabel) : `<option value="">${t('addControllerFirst')}</option>`}</select></label>
      <label class="field">${t('then')}<select name="actuatorId" required ${actuators.length || rule?.actuatorId ? '' : 'disabled'}>${actuators.length || rule?.actuatorId ? deviceOptions(actuators, actuatorSelection, renderDeviceLabel) : `<option value="">${t('addActuatorFirst')}</option>`}</select></label>
      <label class="field">${t('darknessSensorOptional')}<select name="darkSensorId"><option value="">${t('noExtraSensor')}</option>${deviceOptions(darknessSensors, rule?.darkSensorId || '', renderDeviceLabel)}</select></label>
    </div>
    <div class="rule-form-options">
      <div class="threshold-fields" data-threshold-fields ${selectedSensor?.sensor === 'temperature' ? '' : 'hidden'}>
        <label class="toggle-line"><input name="followTarget" type="checkbox" ${rule?.threshold === undefined ? 'checked' : ''}>${t('followTarget')}</label>
        <label class="field threshold">${t('threshold')}<input name="threshold" type="number" min="-50" max="60" value="${rule?.threshold ?? home.targetTemperature}" ${rule?.threshold === undefined ? 'disabled' : ''}></label>
      </div>
      ${rule ? `<span class="rule-status ${status?.connected ? status.matched ? 'active' : '' : 'disconnected'}" role="status">${stateLabel}</span>` : ''}
      <button class="primary" type="submit" ${sensors.length && controllers.length && actuators.length ? '' : 'disabled'}>${rule ? t('updateRule') : `＋ ${t('add')}`}</button>
      ${rule ? `<button type="button" class="icon-button danger-quiet" data-rule-remove="${e(rule.id)}" aria-label="${t('remove')}">×</button>` : ''}
    </div>
  </form>`;
}

export function homeHtml(homeInput) {
  const home = upgradeHome(homeInput);
  const result = evaluateHome(home);
  const warningMessages = [...new Set(result.warnings.map(({code}) => t(`homeWarning_${code}`)))].filter(message => !message.startsWith('homeWarning_'));
  const devicesById = byId(home.devices);
  const sensors = home.devices.filter(device => device.type === 'sensor');
  const controllers = home.devices.filter(device => device.type === 'controller');
  const actuators = home.devices.filter(device => ['light', 'heater', 'alarm', 'blinds'].includes(device.type));
  const componentTypes = ['light', 'heater', 'alarm', 'blinds', 'solar', 'storage', 'sensor', 'controller'];
  const roomOptions = selected => ROOMS.map(room => `<option value="${room}" ${room === selected ? 'selected' : ''}>${t(room)}</option>`).join('');
  const sensorTypeOptions = selected => ['motion', 'dark', 'temperature', 'door', 'window'].map(sensor => `<option value="${sensor}" ${sensor === selected ? 'selected' : ''}>${t(`sensor_${sensor}`)}</option>`).join('');
  const linkSourceDevices = home.devices.filter(device => device.type === 'sensor' || device.type === 'controller');
  const linkTargetDevices = home.devices.filter(device => device.type === 'controller' || ['light', 'heater', 'alarm', 'blinds'].includes(device.type));
  const environment = home.environment;
  const isNight = ROOMS.some(room => environment.rooms[room].dark);
  const connectionLabel = connection => `${renderDeviceLabel(devicesById.get(connection.from))} → ${renderDeviceLabel(devicesById.get(connection.to))}`;

  return `<div class="home-layout">
    <section class="house-stage ${isNight ? 'night' : ''}">
      <div class="house-sky"><span class="sun-moon">${isNight ? '☾' : '☀'}</span><span class="cloud cloud-one"></span><span class="cloud cloud-two"></span></div>
      <div class="house-roof"><div class="roof-solar">▦ ▦ ▦</div><div class="chimney"></div></div>
      <div class="house-rooms">${ROOMS.map(room => {
        const roomDevices = result.devices.filter(device => device.room === room);
        const illuminated = roomDevices.some(device => device.type === 'light' && device.on);
        const roomEnvironment = environment.rooms[room];
        return `<section class="house-room ${illuminated ? 'room-lit' : ''}" data-room="${room}">
          <h3>${t(room)}</h3><div class="room-window ${roomDevices.some(device => device.type === 'blinds' && device.on) ? 'blinds-closed' : ''}"></div>
          <div class="room-furniture furniture-${room}"></div><div class="room-signal-badges" aria-label="${t('roomSignals')}">
            ${roomEnvironment.door ? `<span title="${t('doorOpen')}">▣</span>` : ''}${roomEnvironment.window ? `<span title="${t('windowOpen')}">▤</span>` : ''}
          </div>
          <div class="room-devices">${roomDevices.map(device => {
            const controlled = result.ruleStatuses.some(status => status.connected && status.actuatorId === device.id);
            const label = t(deviceKey(device));
            const title = `${label}: ${t(device.on ? 'on' : 'off')}${controlled ? ` · ${t('ruleControlled')}` : ''}`;
            const contents = `<span>${deviceIcon(device)}</span>${label}<small>${number(device.power || 0)} W</small>`;
            return ['light', 'heater', 'alarm', 'blinds', 'solar', 'storage'].includes(device.type)
              ? `<button class="device-chip ${device.on ? 'device-on' : ''}" data-device-toggle="${e(device.id)}" aria-pressed="${device.on}" ${controlled ? 'disabled' : ''} title="${e(title)}">${contents}</button>`
              : `<span class="device-chip signal-chip ${device.on ? 'device-on' : ''}" title="${e(title)}">${contents}</span>`;
          }).join('')}</div>${!roomDevices.length ? `<span class="room-empty">＋</span>` : ''}
        </section>`;
      }).join('')}</div><div class="house-ground"><span>♣</span><span>♣</span><span>♣</span></div>
    </section>
    <aside class="home-controls">
      <section class="panel"><h2>${t('environment')}</h2>
        <div class="scenario-controls" role="group" aria-label="${t('scenarios')}">
          <form data-preserve-form data-form-key="scenario-scope"><label class="field scenario-scope">${t('scenarioScope')}<select id="scenario-scope" name="scope"><option value="all">${t('allRooms')}</option>${roomOptions('')}</select></label></form>
          ${['day', 'night', 'motionTest', 'cold', 'doorTest', 'windowTest'].map(scenario => `<button type="button" data-scenario="${scenario}">${t(scenario)}</button>`).join('')}
        </div>
        <label class="toggle-line"><span>${t('security')}</span><input id="env-security" type="checkbox" data-global-environment="security" ${environment.security ? 'checked' : ''}></label>
        ${ROOMS.map(room => `<details class="room-environment" data-home-room="${room}" ${room === ROOMS[0] ? 'open' : ''}><summary>${t(room)}<small>${t('independentRoomSignals')}</small></summary><div class="room-environment-fields">${environmentFields(room, environment.rooms[room])}</div></details>`).join('')}
        <label class="field">${t('targetTemperature')} (°C)<input id="target-temperature" type="number" min="5" max="35" value="${home.targetTemperature}"></label>
        <label class="field">${t('solar')}<input id="env-solar" type="range" min="0" max="1" step=".05" data-global-environment="solar" value="${environment.solar}"></label>
      </section>
      <section class="panel"><h2>${t('energy')}</h2>${[['power', result.totalPower], ['solarPower', result.solarPower], ['batteryPower', result.batteryPower], ['grid', result.gridPower]].map(([key, value]) => `<div class="measurement"><span>${t(key)}</span><strong>${number(value)} <small>W</small></strong></div>`).join('')}</section>
    </aside>
  </div>
  <div class="automation-layout">
    <section class="panel"><h2>${t('components')}</h2><p class="muted rule-explanation">${t('homeConstructionIntro')}</p>
      <form id="add-device" data-preserve-form data-form-key="add-device" class="inline-form">
        <label class="field">${t('room')}<select name="room">${roomOptions(ROOMS[0])}</select></label>
        <label class="field">${t('device')}<select name="type" id="home-device-type">${componentTypes.map(type => `<option value="${type}">${t(`device_${type}`)}</option>`).join('')}</select></label>
        <label class="field" data-sensor-fields hidden>${t('sensorType')}<select name="sensor">${sensorTypeOptions('motion')}</select></label>
        <button class="primary" type="submit" ${home.devices.length >= 128 ? 'disabled' : ''}>＋ ${t('add')}</button>
      </form>
      <div class="device-list">${home.devices.map(device => `<div class="home-device-row"><span>${deviceIcon(device)} ${t(device.room)} · ${t(deviceKey(device))}</span><button class="icon-button danger-quiet" data-device-remove="${e(device.id)}" aria-label="${t('remove')}">×</button></div>`).join('') || `<p class="muted">${t('noDevices')}</p>`}</div>
    </section>
    <section class="panel"><h2>${t('signalConnections')}</h2><p class="muted rule-explanation">${t('signalConnectionHelp')}</p>
      <form id="add-connection" data-preserve-form data-form-key="add-connection" class="inline-form">
        <label class="field">${t('signalSource')}<select name="from" required ${linkSourceDevices.length ? '' : 'disabled'}>${linkSourceDevices.length ? optionList(linkSourceDevices, linkSourceDevices[0].id, renderDeviceLabel) : `<option value="">${t('addSensorFirst')}</option>`}</select></label>
        <span class="signal-arrow" aria-hidden="true">→</span>
        <label class="field">${t('signalTarget')}<select name="to" required ${linkTargetDevices.length ? '' : 'disabled'}>${linkTargetDevices.length ? optionList(linkTargetDevices, linkTargetDevices[0].id, renderDeviceLabel) : `<option value="">${t('addControllerFirst')}</option>`}</select></label>
        <button class="primary" type="submit" ${linkSourceDevices.length && linkTargetDevices.length && home.connections.length < 256 ? '' : 'disabled'}>＋ ${t('connect')}</button>
      </form>
      <div class="connection-list">${home.connections.map(connection => {
        const from = devicesById.get(connection.from);
        const to = devicesById.get(connection.to);
        const compatible = from && to && ((from.type === 'sensor' && to.type === 'controller')
          || (from.type === 'controller' && ['light', 'heater', 'alarm', 'blinds'].includes(to.type)));
        return `<div class="signal-link ${compatible ? '' : 'rule-disconnected'}"><span>${e(connectionLabel(connection))}<small>${t(compatible ? 'signalConnected' : 'signalDisconnected')}</small></span><button class="icon-button danger-quiet" data-connection-remove="${e(connection.id)}" aria-label="${t('remove')}">×</button></div>`;
      }).join('') || `<p class="muted">${t('noConnections')}</p>`}</div>
    </section>
    <section class="panel home-rules-panel"><h2>${t('rules')}</h2><p class="muted rule-explanation">${t('ruleOrExplanation')} ${t('rulePathExplanation')}</p>
      ${ruleForm(home)}
      <div class="rule-list">${home.rules.map(rule => ruleForm(home, rule, result)).join('') || `<p class="muted">${t('noRules')}</p>`}</div>
      ${warningMessages.length ? `<div class="home-warnings" role="status"><strong>${t('homeWarnings')}</strong><ul>${warningMessages.map(message => `<li>${e(message)}</li>`).join('')}</ul></div>` : ''}
    </section>
  </div><p class="model-note">ⓘ ${t('homeModel')}</p>`;
}

export function bindHome(root, mutate, homeInput) {
  const home = upgradeHome(homeInput);
  const controllers = home.devices.filter(device => device.type === 'controller');
  const actuators = home.devices.filter(device => ['light', 'heater', 'alarm', 'blinds'].includes(device.type));
  const bindThreshold = form => {
    const sensor = form.elements.namedItem('sensorId');
    const fields = form.querySelector('[data-threshold-fields]');
    const follow = form.elements.namedItem('followTarget');
    const threshold = form.elements.namedItem('threshold');
    if (!sensor || !fields || !follow || !threshold) return;
    const update = () => {
      const current = sensor.selectedOptions[0];
      fields.hidden = current?.dataset.sensor !== 'temperature';
      threshold.disabled = follow.checked;
    };
    sensor.onchange = update;
    follow.onchange = update;
    update();
  };
  root.querySelectorAll('#add-rule, [data-edit-rule]').forEach(bindThreshold);

  root.querySelectorAll('[data-room-environment]').forEach(input => input.onchange = () => {
    if (!input.checkValidity() || input.value === '') { input.reportValidity(); return; }
    const [room, field] = input.dataset.roomEnvironment.split(':');
    mutate(circuit => { circuit.home.environment.rooms[room][field] = input.type === 'checkbox' ? input.checked : Number(input.value); });
  });
  root.querySelectorAll('[data-global-environment]').forEach(input => input.onchange = () => {
    if (!input.checkValidity() || input.value === '') { input.reportValidity(); return; }
    mutate(circuit => { circuit.home.environment[input.dataset.globalEnvironment] = input.type === 'checkbox' ? input.checked : Number(input.value); });
  });
  const target = root.querySelector('#target-temperature');
  target.onchange = () => {
    if (!target.checkValidity() || target.value === '') { target.reportValidity(); return; }
    mutate(circuit => { circuit.home.targetTemperature = Number(target.value); });
  };

  const scenarioScope = root.querySelector('#scenario-scope');
  const scenarios = {
    day: {motion: false, dark: false, door: false, window: false, security: true},
    night: {motion: false, dark: true, door: false, window: false, security: true},
    motionTest: {motion: true, dark: false, door: false, window: false, security: true},
    cold: home => ({temperature: Math.max(-50, home.targetTemperature - 1), security: true}),
    doorTest: {motion: false, dark: false, door: true, window: false, security: true},
    windowTest: {motion: false, dark: false, door: false, window: true, security: true},
  };
  root.querySelectorAll('[data-scenario]').forEach(button => button.onclick = () => {
    const preset = scenarios[button.dataset.scenario];
    mutate(circuit => {
      const values = typeof preset === 'function' ? preset(circuit.home) : preset;
      const selected = scenarioScope.value;
      const rooms = selected === 'all' ? ROOMS : [selected];
      for (const room of rooms) for (const [field, value] of Object.entries(values)) {
        if (field !== 'security') circuit.home.environment.rooms[room][field] = value;
      }
      if (values.security !== undefined) circuit.home.environment.security = values.security;
    });
  });

  const typeSelect = root.querySelector('#home-device-type');
  const sensorFields = root.querySelector('[data-sensor-fields]');
  const updateDeviceFields = () => { sensorFields.hidden = typeSelect.value !== 'sensor'; };
  typeSelect.onchange = updateDeviceFields;
  updateDeviceFields();

  root.querySelector('#add-device').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    mutate(circuit => {
      if (circuit.home.devices.length >= 128) return;
      const type = form.get('type');
      const device = {id: `d_${crypto.randomUUID()}`, room: form.get('room'), type};
      if (type === 'sensor') device.sensor = form.get('sensor');
      else if (['light', 'solar', 'storage'].includes(type)) device.enabled = true;
      else if (['heater', 'alarm', 'blinds'].includes(type)) device.enabled = false;
      circuit.home.devices.push(device);
    });
  };

  root.querySelector('#add-connection').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    const from = form.get('from');
    const to = form.get('to');
    mutate(circuit => {
      if (circuit.home.connections.length >= 256 || from === to
        || circuit.home.connections.some(connection => connection.from === from && connection.to === to)) return;
      circuit.home.connections.push({id: `link_${crypto.randomUUID()}`, from, to});
    });
  };
  const connectionForm = root.querySelector('#add-connection');
  const connectionFrom = connectionForm.elements.namedItem('from');
  const connectionTo = connectionForm.elements.namedItem('to');
  connectionFrom.onchange = () => {
    const source = home.devices.find(device => device.id === connectionFrom.value);
    const targets = source?.type === 'sensor' ? controllers : actuators;
    const previous = connectionTo.value;
    connectionTo.innerHTML = optionList(targets, targets.some(device => device.id === previous) ? previous : targets[0]?.id, renderDeviceLabel);
    connectionTo.disabled = !targets.length;
    connectionForm.querySelector('[type="submit"]').disabled = !targets.length || home.connections.length >= 256;
  };
  connectionFrom.dispatchEvent(new Event('change'));

  const submitRule = (formElement, ruleId = null) => {
    const form = new FormData(formElement);
    const sensor = formElement.elements.namedItem('sensorId')?.selectedOptions[0];
    const rule = {
      id: ruleId || `r_${crypto.randomUUID()}`,
      sensorId: form.get('sensorId'), darkSensorId: form.get('darkSensorId') || '',
      controllerId: form.get('controllerId'), actuatorId: form.get('actuatorId'),
    };
    if (sensor?.dataset.sensor === 'temperature' && !form.has('followTarget')) rule.threshold = Number(form.get('threshold'));
    mutate(circuit => {
      if (ruleId) {
        const index = circuit.home.rules.findIndex(item => item.id === ruleId);
        if (index >= 0) circuit.home.rules[index] = rule;
      } else if (circuit.home.rules.length < 256) circuit.home.rules.push(rule);
    });
  };
  root.querySelector('#add-rule').onsubmit = event => { event.preventDefault(); submitRule(event.target); };
  root.querySelectorAll('[data-edit-rule]').forEach(form => form.onsubmit = event => {
    event.preventDefault();
    submitRule(event.target, form.dataset.ruleId);
  });

  root.querySelectorAll('[data-device-toggle]').forEach(button => button.onclick = () => mutate(circuit => {
    const device = circuit.home.devices.find(item => item.id === button.dataset.deviceToggle);
    if (device) device.enabled = !device.enabled;
  }));
  root.querySelectorAll('[data-device-remove]').forEach(button => button.onclick = () => mutate(circuit => {
    const id = button.dataset.deviceRemove;
    circuit.home.devices = circuit.home.devices.filter(item => item.id !== id);
    circuit.home.connections = circuit.home.connections.filter(item => item.from !== id && item.to !== id);
  }));
  root.querySelectorAll('[data-connection-remove]').forEach(button => button.onclick = () => mutate(circuit => {
    circuit.home.connections = circuit.home.connections.filter(item => item.id !== button.dataset.connectionRemove);
  }));
  root.querySelectorAll('[data-rule-remove]').forEach(button => button.onclick = () => mutate(circuit => {
    circuit.home.rules = circuit.home.rules.filter(item => item.id !== button.dataset.ruleRemove);
  }));
}