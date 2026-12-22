import {evaluateHome, ROOMS} from './home.js';
import {escapeHtml as e, number, t} from './locales.js';

const icons = { light: '☀', heater: '♨', alarm: '♢', blinds: '▤', solar: '▦', storage: '▰' };
const types = Object.keys(icons);

function legacyHomeHtml(home) {
  const result = evaluateHome(home);
  const warningMessages = [...new Set(result.warnings.map(({code}) => t(`homeWarning_${code}`)))];
  const roomOptions = selected => ROOMS.map(room => `<option value="${room}" ${room === selected ? 'selected' : ''}>${t(room)}</option>`).join('');
  const sensorOptions = selected => ['motion', 'dark', 'temperature', 'door'].map(sensor => `<option value="${sensor}" ${sensor === selected ? 'selected' : ''}>${t(sensor)}</option>`).join('');
  const actionOptions = selected => types.slice(0, 4).map(type => `<option value="${type}" ${type === selected ? 'selected' : ''}>${t(`device_${type}`)}</option>`).join('');
  return `<div class="home-layout"><section class="house-stage ${home.environment.dark ? 'night' : ''}"><div class="house-sky"><span class="sun-moon">${home.environment.dark ? '☾' : '☀'}</span><span class="cloud cloud-one"></span><span class="cloud cloud-two"></span></div><div class="house-roof"><div class="roof-solar">▦ ▦ ▦</div><div class="chimney"></div></div><div class="house-rooms">${ROOMS.map(room => {
    const devices = result.devices.filter(device => device.room === room);
    const illuminated = devices.some(device => device.type === 'light' && device.on);
    return `<section class="house-room ${illuminated ? 'room-lit' : ''}" data-room="${room}"><h3>${t(room)}</h3><div class="room-window ${devices.some(device => device.type === 'blinds' && device.on) ? 'blinds-closed' : ''}"></div><div class="room-furniture furniture-${room}"></div><div class="room-devices">${devices.map(device => {
      const controlled = home.rules.some(rule => rule.room === device.room && rule.action === device.type);
      return `<button class="device-chip ${device.on ? 'device-on' : ''}" data-device-toggle="${e(device.id)}" aria-pressed="${device.on}" ${controlled ? 'disabled' : ''} title="${t(`device_${device.type}`)}: ${t(device.on ? 'on' : 'off')}${controlled ? ` · ${t('ruleControlled')}` : ''}"><span>${icons[device.type]}</span>${t(`device_${device.type}`)}<small>${number(device.power || 0)} W</small></button>`;
    }).join('')}</div>${!devices.length ? `<span class="room-empty">＋</span>` : ''}</section>`;
  }).join('')}</div><div class="house-ground"><span>♣</span><span>♣</span><span>♣</span></div></section>
  <aside class="home-controls"><section class="panel"><h2>${t('environment')}</h2><div class="scenario-controls" role="group" aria-label="${t('scenarios')}">${['day', 'night', 'motionTest', 'cold', 'doorTest'].map(scenario => `<button type="button" data-scenario="${scenario}">${t(scenario)}</button>`).join('')}</div>${['motion', 'dark', 'door', 'security'].map(key => `<label class="toggle-line"><span>${t(key)}</span><input type="checkbox" data-env="${key}" ${home.environment[key] ? 'checked' : ''}></label>`).join('')}<label class="field">${t('temperature')} (°C)<input data-env="temperature" type="number" min="-50" max="60" value="${home.environment.temperature}"></label><label class="field">${t('targetTemperature')} (°C)<input id="target-temperature" type="number" min="5" max="35" value="${home.targetTemperature ?? 21}"></label><label class="field">${t('solar')}<input data-env="solar" type="range" min="0" max="1" step=".05" value="${home.environment.solar}"></label></section><section class="panel"><h2>${t('energy')}</h2>${[['power', result.totalPower], ['solarPower', result.solarPower], ['batteryPower', result.batteryPower], ['grid', result.gridPower]].map(([key, value]) => `<div class="measurement"><span>${t(key)}</span><strong>${number(value)} <small>W</small></strong></div>`).join('')}</section></aside></div>
  <div class="automation-layout"><section class="panel"><h2>${t('components')}</h2><form id="add-device" data-preserve-form data-form-key="add-device" class="inline-form"><label class="field">${t('room')}<select name="room">${roomOptions(ROOMS[0])}</select></label><label class="field">${t('device')}<select name="type">${types.map(type => `<option value="${type}">${t(`device_${type}`)}</option>`).join('')}</select></label><button class="primary" type="submit">＋ ${t('add')}</button></form><div class="device-list">${home.devices.map(device => `<div><span>${icons[device.type]} ${t(device.room)} · ${t(`device_${device.type}`)}</span><button class="icon-button danger-quiet" data-device-remove="${e(device.id)}" aria-label="${t('remove')}">×</button></div>`).join('') || `<p class="muted">${t('noDevices')}</p>`}</div></section>
  <section class="panel"><h2>${t('rules')}</h2><p class="muted rule-explanation">${t('ruleOrExplanation')}</p><form id="add-rule" data-preserve-form data-form-key="add-rule"><div class="inline-form"><label class="field">${t('room')}<select name="room">${roomOptions(ROOMS[0])}</select></label><label class="field">${t('if')}<select name="sensor">${sensorOptions('motion')}</select></label><label class="field">${t('then')}<select name="action">${actionOptions('light')}</select></label></div><div class="rule-form-options"><label class="toggle-line"><input name="andDark" type="checkbox">${t('andDark')}</label><div class="threshold-fields" data-threshold-fields hidden><label class="toggle-line"><input name="followTarget" type="checkbox" checked>${t('followTarget')}</label><label class="field threshold">${t('threshold')}<input name="threshold" type="number" min="-50" max="60" value="${home.targetTemperature ?? 21}" disabled></label></div><button class="primary" type="submit">＋ ${t('add')}</button></div></form><div class="rule-list">${home.rules.map(rule => {
    const status = result.ruleStatuses.find(item => item.id === rule.id);
    const statusKey = !status?.connected ? 'ruleDisconnected' : status.matched ? 'ruleActive' : 'ruleWaiting';
    const followTarget = rule.threshold === undefined;
    return `<form class="automation-rule-form ${status?.connected ? '' : 'rule-disconnected'}" data-edit-rule data-rule-id="${e(rule.id)}" data-preserve-form data-form-key="rule:${e(rule.id)}"><div class="inline-form rule-edit-fields"><label class="field">${t('room')}<select name="room">${roomOptions(rule.room)}</select></label><label class="field">${t('if')}<select name="sensor">${sensorOptions(rule.sensor)}</select></label><label class="field">${t('then')}<select name="action">${actionOptions(rule.action)}</select></label></div><div class="rule-form-options"><label class="toggle-line"><input name="andDark" type="checkbox" ${rule.andDark ? 'checked' : ''}>${t('andDark')}</label><div class="threshold-fields" data-threshold-fields ${rule.sensor === 'temperature' ? '' : 'hidden'}><label class="toggle-line"><input name="followTarget" type="checkbox" ${followTarget ? 'checked' : ''}>${t('followTarget')}</label><label class="field threshold">${t('threshold')}<input name="threshold" type="number" min="-50" max="60" value="${rule.threshold ?? home.targetTemperature ?? 21}" ${followTarget ? 'disabled' : ''}></label></div><span class="rule-status ${status?.connected ? status.matched ? 'active' : '' : 'disconnected'}" role="status">${t(statusKey)}</span><button class="primary" type="submit">${t('updateRule')}</button><button type="button" class="icon-button danger-quiet" data-rule-remove="${e(rule.id)}" aria-label="${t('remove')}">×</button></div></form>`;
  }).join('') || `<p class="muted">${t('noRules')}</p>`}</div>${warningMessages.length ? `<div class="home-warnings" role="status"><strong>${t('homeWarnings')}</strong><ul>${warningMessages.map(message => `<li>${message}</li>`).join('')}</ul></div>` : ''}</section></div><p class="model-note">ⓘ ${t('homeModel')}</p>`;
}

function legacyBindHome(root, mutate) {
  const bindThreshold = form => {
    const sensor = form.querySelector('[name="sensor"]');
    const fields = form.querySelector('[data-threshold-fields]');
    const follow = form.querySelector('[name="followTarget"]');
    const threshold = form.querySelector('[name="threshold"]');
    const update = () => {
      fields.hidden = sensor.value !== 'temperature';
      threshold.disabled = follow.checked;
    };
    sensor.onchange = update;
    follow.onchange = update;
    update();
  };
  root.querySelectorAll('#add-rule, [data-edit-rule]').forEach(bindThreshold);
  root.querySelectorAll('[data-env]').forEach(input => input.onchange = () => {
    if (!input.checkValidity() || input.value === '') { input.reportValidity(); return; }
    mutate(circuit => { circuit.home.environment[input.dataset.env] = input.type === 'checkbox' ? input.checked : Number(input.value); });
  });
  const target = root.querySelector('#target-temperature');
  target.onchange = () => {
    if (!target.checkValidity() || target.value === '') { target.reportValidity(); return; }
    mutate(circuit => { circuit.home.targetTemperature = Number(target.value); });
  };
  root.querySelector('#add-device').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    mutate(circuit => { if (circuit.home.devices.length < 100) circuit.home.devices.push({ id: `d_${crypto.randomUUID()}`, room: form.get('room'), type: form.get('type'), enabled: ['light', 'solar', 'storage'].includes(form.get('type')) }); });
  };
  root.querySelector('#add-rule').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    mutate(circuit => { if (circuit.home.rules.length < 100) {
      const rule = {id: `r_${crypto.randomUUID()}`, room: form.get('room'), sensor: form.get('sensor'), action: form.get('action'), andDark: form.has('andDark')};
      if (rule.sensor === 'temperature' && !form.has('followTarget')) rule.threshold = Number(form.get('threshold'));
      circuit.home.rules.push(rule);
    }});
  };
  root.querySelectorAll('[data-edit-rule]').forEach(ruleForm => ruleForm.onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    const id = ruleForm.dataset.ruleId;
    mutate(circuit => {
      const rule = circuit.home.rules.find(item => item.id === id);
      if (!rule) return;
      rule.room = form.get('room'); rule.sensor = form.get('sensor'); rule.action = form.get('action');
      rule.andDark = form.has('andDark');
      if (rule.sensor === 'temperature') {
        if (form.has('followTarget')) delete rule.threshold;
        else rule.threshold = Number(form.get('threshold'));
      }
    });
  });
  const scenarios = {
    day: {dark: false, motion: false, door: false, security: true},
    night: {dark: true, motion: false, door: false, security: true},
    motionTest: {dark: false, motion: true, door: false, security: true},
    cold: home => ({temperature: Math.max(-50, home.targetTemperature - 1)}),
    doorTest: {dark: false, motion: false, door: true, security: true},
  };
  root.querySelectorAll('[data-scenario]').forEach(button => button.onclick = () => {
    const preset = scenarios[button.dataset.scenario];
    mutate(circuit => Object.assign(circuit.home.environment, typeof preset === 'function' ? preset(circuit.home) : preset));
  });
  root.querySelectorAll('[data-device-toggle]').forEach(button => button.onclick = () => mutate(circuit => { const device = circuit.home.devices.find(item => item.id === button.dataset.deviceToggle); device.enabled = !device.enabled; }));
  root.querySelectorAll('[data-device-remove]').forEach(button => button.onclick = () => mutate(circuit => { circuit.home.devices = circuit.home.devices.filter(item => item.id !== button.dataset.deviceRemove); }));
  root.querySelectorAll('[data-rule-remove]').forEach(button => button.onclick = () => mutate(circuit => { circuit.home.rules = circuit.home.rules.filter(item => item.id !== button.dataset.ruleRemove); }));
}

export {homeHtml, bindHome} from './home-view-v2.js';