import {escapeHtml as e, t} from './locales.js';

let menuOpen = false;
let activeBindings = null;

export function accountMenuHtml(user) {
  if (!user) {
    menuOpen = false;
    return `<button class="account-button" data-action="auth" title="${t('signIn')}">${t('signIn')}</button>`;
  }

  const name = user.displayName || user.username;
  const email = user.email ? `<span class="account-dropdown-email">${e(user.email)}</span>` : '';
  return `<div class="account-menu" data-account-menu><button type="button" class="account-button account-menu-trigger" data-account-menu-trigger aria-label="${e(t('accountMenu', {name}))}" aria-expanded="${menuOpen}" aria-controls="account-menu-panel"><span class="account-menu-name">${e(name)}</span><span class="account-menu-chevron" aria-hidden="true">⌄</span></button><div class="account-dropdown" id="account-menu-panel" aria-label="${t('accountOptions')}" ${menuOpen ? '' : 'hidden'}><div class="account-dropdown-identity"><strong>${e(name)}</strong>${email}</div><button type="button" class="account-dropdown-logout" data-account-menu-logout>${t('signOut')}</button></div></div>`;
}

export function disposeAccountMenu() {
  activeBindings?.abort();
  activeBindings = null;
}

export function bindAccountMenu(root, onLogout) {
  disposeAccountMenu();
  const container = root.querySelector('[data-account-menu]');
  const trigger = container?.querySelector('[data-account-menu-trigger]');
  const panel = container?.querySelector('#account-menu-panel');
  if (!container || !trigger || !panel) {
    menuOpen = false;
    return;
  }

  const controller = new AbortController();
  activeBindings = controller;
  const update = () => {
    trigger.setAttribute('aria-expanded', String(menuOpen));
    panel.hidden = !menuOpen;
  };
  const close = () => {
    if (!menuOpen) return;
    menuOpen = false;
    update();
  };

  update();
  trigger.addEventListener('click', () => {
    menuOpen = !menuOpen;
    update();
  }, {signal: controller.signal});
  panel.querySelector('[data-account-menu-logout]')?.addEventListener('click', () => {
    close();
    onLogout();
  }, {signal: controller.signal});
  document.addEventListener('pointerdown', event => {
    if (menuOpen && !container.contains(event.target)) close();
  }, {capture: true, signal: controller.signal});
  document.addEventListener('focusin', event => {
    if (menuOpen && !container.contains(event.target)) close();
  }, {signal: controller.signal});
  container.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !menuOpen) return;
    event.preventDefault();
    close();
    trigger.focus();
  }, {signal: controller.signal});
}