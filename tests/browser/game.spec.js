import {expect, test} from '@playwright/test';
import campaignFixture from '../../src/game/campaign.json' with {type: 'json'};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' }));
  await page.route('**/api/game/validate', route => {
    const request = route.request().postDataJSON();
    const level = campaignFixture.levels.find(item => item.id === request.levelId);
    const activities = request.activities || [];
    const connect = activities.find(item => item.type === 'connect');
    const repair = activities.find(item => item.type === 'repair');
    const complete = request.levelId === 1 && (request.activityType === 'connect' && request.circuit.wires.length === 2
      || request.activityType === 'repair' && request.circuit.wires.length === 2 && request.challenge?.wires.length === 1
      || request.activityType === 'calculate' && request.activityAnswer === level.activities.calculate.answer
      || request.activityType === 'complete' && activities.length === 3
        && connect?.solution?.wires.length === 2
        && repair?.challenge?.wires.length === 1 && repair?.solution?.wires.length === 2
        && activities.find(item => item.type === 'calculate')?.answer === level.activities.calculate.answer);
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({
      invalid: false,
      complete,
      failures: complete ? [] : [{code: 'powered', params: {type: 'bulb'}}],
      score: complete ? {stars: 3, xp: 30, efficient: true, efficiency: {efficient: true, extraComponents: 0}} : null,
      simulation: {ok: true, fault: null, warnings: [], components: {}, nodes: {}, sourceCurrent: 0.09, totalPower: 0.81, equivalentResistance: 100},
    })});
  });
  await page.route('**/api/game/content', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({revision: 1, content: campaignFixture}),
  }));
  await page.addInitScript(() => localStorage.setItem('strom_lang', 'en'));
  await page.goto('/');
  await expect(page.locator('.hero')).toBeVisible();
});

test('a failed validation request preserves the design and does not award local completion', async ({page}) => {
  await page.unroute('**/api/game/validate');
  await page.locator('.level-card[data-level="1"]').click();
  const terminals = await page.locator('[data-terminal]').evaluateAll(nodes => nodes.map(node => node.dataset.terminal));
  await connect(page, terminals[0], terminals[2]);
  await connect(page, terminals[1], terminals[3]);
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.activity-notice')).toContainText('Validation is unavailable right now');
  await expect(page.locator('.result-success')).toHaveCount(0);
  await expect(page.locator('[data-wire]')).toHaveCount(2);
  await page.locator('.topbar button[data-nav="campaign"]').click();
  await expect(page.locator('.level-card[data-level="2"]')).toBeDisabled();
});

test('every mission requires a checked build, repair, and correct calculation before completion', async ({page}) => {
  let builtCircuit;
  page.on('request', request => {
    if (request.url().endsWith('/api/game/validate') && request.postDataJSON()?.activityType === 'connect') {
      builtCircuit = request.postDataJSON().circuit;
    }
  });
  await page.locator('.level-card[data-level="1"]').click();
  await expect(page.locator('.mission-activity-panel')).toContainText('Build the solution');
  const terminals = await page.locator('[data-terminal]').evaluateAll(nodes => nodes.map(node => node.dataset.terminal));
  await connect(page, terminals[0], terminals[2]);
  await connect(page, terminals[1], terminals[3]);
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Find the mistake');

  const challengeWires = await page.locator('[data-wire]').evaluateAll(nodes => nodes.map(node => node.dataset.wire));
  const savedRepairWires = await page.evaluate(() => JSON.parse(localStorage.getItem('electrician_v1_guest')).drafts.level_1.circuit.wires);
  expect(challengeWires, JSON.stringify({challengeWires, savedRepairWires})).toHaveLength(1);
  const remainingWire = builtCircuit.wires.find(item => challengeWires.includes(item.id));
  const missingWire = builtCircuit.wires.find(item => item.id !== remainingWire?.id);
  expect(missingWire).toBeTruthy();
  await connect(page, missingWire.from, missingWire.to);
  await page.locator('[data-action="check"]').click();
  const calculation = campaignFixture.levels[0].activities.calculate;
  await expect(page.locator('.mission-activity-panel')).toContainText(calculation.title.en);
  await expect(page.locator('.mission-activity-panel').getByText(calculation.prompt.en, {exact: true})).toHaveCount(1);
  await expect(page.locator('label[for="activity-answer"]')).toHaveText('Your answer (V)');
  await expect(page.locator('#activity-answer')).toHaveAttribute('aria-describedby', 'activity-calculation-question activity-calculation-help');
  await expect(page.locator('.activity-formula-help')).toHaveCount(0);
  await page.locator('[data-action="activity-hint"]').click();
  const formulaHelp = page.locator('.activity-formula-help');
  await expect(formulaHelp).toBeVisible();
  await expect(formulaHelp.locator('.activity-formula-equation')).toHaveText(calculation.formula);
  await expect(formulaHelp.locator('.activity-formula-clue')).toContainText('Ohm’s law');

  const desktopLayout = await page.locator('.mission-panel-activities').evaluate(panel => {
    const bounds = panel.getBoundingClientRect();
    return {
      panelWidth: bounds.width,
      infoWidth: panel.querySelector('.mission-info').getBoundingClientRect().width,
      activityWidth: panel.querySelector('.mission-activity-panel').getBoundingClientRect().width,
      tabColumns: getComputedStyle(panel.querySelector('.mission-activity-tabs')).gridTemplateColumns.split(' ').length,
    };
  });
  expect(desktopLayout.infoWidth).toBeGreaterThan(desktopLayout.panelWidth * 0.8);
  expect(desktopLayout.activityWidth).toBeGreaterThan(desktopLayout.panelWidth * 0.8);
  expect(desktopLayout.tabColumns).toBe(3);

  for (const [language, answerLabel, prompt] of [
    ['de', 'Deine Antwort', calculation.prompt.de],
    ['ru', 'Твой ответ', calculation.prompt.ru],
  ]) {
    await page.locator('#language').selectOption(language);
    await expect(page.locator('label[for="activity-answer"]')).toHaveText(`${answerLabel} (V)`);
    await expect(page.locator('.mission-activity-panel').getByText(prompt, {exact: true})).toHaveCount(1);
    await expect(formulaHelp).toBeVisible();
    await expect(formulaHelp.locator('.activity-formula-clue')).toContainText(language === 'de' ? 'Ohmsche Gesetz' : 'Закон Ома');
  }
  await page.locator('#language').selectOption('en');
  await page.locator('#activity-answer').fill('4.4');
  await page.reload();
  await expect(page.locator('.hero')).toBeVisible();
  await page.locator('.level-card[data-level="1"]').click();
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Calculate');
  await expect(page.locator('#activity-answer')).toHaveValue('4.4');
  await expect(page.locator('.activity-formula-help')).toBeVisible();
  await page.setViewportSize({width: 390, height: 844});
  const mobileLayout = await page.locator('.mission-panel-activities').evaluate(panel => {
    const bounds = panel.getBoundingClientRect();
    return {
      panelWidth: bounds.width,
      infoWidth: panel.querySelector('.mission-info').getBoundingClientRect().width,
      activityWidth: panel.querySelector('.mission-activity-panel').getBoundingClientRect().width,
      tabColumns: getComputedStyle(panel.querySelector('.mission-activity-tabs')).gridTemplateColumns.split(' ').length,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    };
  });
  expect(mobileLayout.infoWidth).toBeGreaterThan(mobileLayout.panelWidth * 0.8);
  expect(mobileLayout.activityWidth).toBeGreaterThan(mobileLayout.panelWidth * 0.8);
  expect(mobileLayout.tabColumns).toBe(1);
  expect(mobileLayout.documentWidth).toBeLessThanOrEqual(mobileLayout.viewportWidth);

  await page.locator('#activity-answer').fill('4.4');
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.activity-notice')).toContainText('That answer is not correct yet');
  await expect(page.locator('.result-success')).toHaveCount(0);

  await page.locator('#activity-answer').fill(String(campaignFixture.levels[0].activities.calculate.answer));
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.activity-notice')).toContainText('Activity complete');
  await page.locator('.topbar button[data-nav="campaign"]').click();
  await expect(page.locator('.level-card[data-level="2"]')).toBeEnabled();
});

test('restores missing repair challenge evidence from the checked build without replacing repaired work', async ({page}) => {
  let builtCircuit;
  let originalChallenge;
  let calculateCircuit;
  let submittedActivities;
  const repairRequests = [];
  page.on('request', request => {
    if (!request.url().endsWith('/api/game/validate')) return;
    const payload = request.postDataJSON();
    if (payload?.activityType === 'connect') builtCircuit = payload.circuit;
    if (payload?.activityType === 'repair') {
      repairRequests.push(payload);
      originalChallenge = payload.challenge;
    }
    if (payload?.activityType === 'calculate') calculateCircuit = payload.circuit;
    if (payload?.activityType === 'complete') submittedActivities = payload.activities;
  });

  await page.locator('.level-card[data-level="1"]').click();
  const terminals = await page.locator('[data-terminal]').evaluateAll(nodes => nodes.map(node => node.dataset.terminal));
  await connect(page, terminals[0], terminals[2]);
  await connect(page, terminals[1], terminals[3]);
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Find the mistake');
  const challengeWires = await page.locator('[data-wire]').evaluateAll(nodes => nodes.map(node => node.dataset.wire));
  const missingWire = builtCircuit.wires.find(wire => !challengeWires.includes(wire.id));
  expect(missingWire).toBeTruthy();
  await connect(page, missingWire.from, missingWire.to);
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Calculate');

  await page.locator('[data-activity-stage="repair"]').click();
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Find the mistake');
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.activity-notice')).toContainText('Activity complete');
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Calculate');
  expect(repairRequests).toHaveLength(2);
  expect(repairRequests[1].challenge).toEqual(repairRequests[0].challenge);

  const repairedDraft = await page.evaluate(() => {
    const value = JSON.parse(localStorage.getItem('electrician_v1_guest'));
    const draft = value.drafts.level_1;
    const repaired = structuredClone(draft.activityEvidence.repair.solution);
    delete draft.activityEvidence.repair.challenge;
    delete draft.activityEvidence.repair.faultKey;
    localStorage.setItem('electrician_v1_guest', JSON.stringify(value));
    return repaired;
  });
  expect(originalChallenge).toBeTruthy();

  await page.reload();
  await page.locator('.level-card[data-level="1"]').click();
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Calculate');
  const recoveredChallenge = await page.evaluate(() => JSON.parse(localStorage.getItem('electrician_v1_guest')).drafts.level_1.activityEvidence.repair.challenge);
  expect(recoveredChallenge).toEqual(originalChallenge);
  await page.locator('#activity-answer').fill(String(campaignFixture.levels[0].activities.calculate.answer));
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.activity-notice')).toContainText('Activity complete');

  expect(calculateCircuit).toEqual(repairedDraft);
  const repairSubmission = submittedActivities.find(item => item.type === 'repair');
  expect(repairSubmission.challenge).toEqual(originalChallenge);
  expect(repairSubmission.solution).toEqual(repairedDraft);
});

test('guest free play requires a verified account and sign-in migrates the saved guest design', async ({page}) => {
  await page.route('**/api/auth/register', route => route.fulfill({
    status: 201,
    contentType: 'application/json',
    body: JSON.stringify({accepted: true, emailSent: true, verified: false}),
  }));
  await page.route('**/api/auth/verify', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({accepted: true, verified: true, emailSent: false}),
  }));
  await page.route('**/api/auth/login', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({token: 'verified-test-session', userId: 'verified-test-user', username: 'learner', displayName: 'Learner', email: 'learner@example.test', emailVerified: true}),
  }));

  await page.locator('.level-card[data-level="1"]').click();
  const terminals = await page.locator('[data-terminal]').evaluateAll(nodes => nodes.map(node => node.dataset.terminal));
  await connect(page, terminals[0], terminals[2]);
  await connect(page, terminals[1], terminals[3]);
  await page.locator('[data-action="save"]').click();
  await page.locator('#save-form input').fill('Guest circuit before signup');
  await page.locator('#save-form button.primary').click();
  await page.locator('.topbar button[data-nav="campaign"]').click();
  await page.evaluate(() => {
    const key = 'electrician_v1_guest';
    const progress = JSON.parse(localStorage.getItem(key));
    progress.levels = Array.from({length: 5}, (_, index) => ({levelId: index + 1, completed: true, stars: 1, xp: 10, attempts: 1, hintsUsed: 0}));
    localStorage.setItem(key, JSON.stringify(progress));
  });
  await page.reload();
  await expect(page.locator('.level-card[data-level="6"]')).toBeEnabled();
  await page.locator('.level-card[data-level="6"]').click();
  await expect(page.locator('.access-notice')).toContainText('Verify your email to continue with mission 6');
  await page.locator('.modal-close').click();

  await page.locator('.topbar [data-nav="laboratory"]').click();
  await expect(page.locator('.access-notice')).toContainText('A verified account is required');
  await page.locator('#auth-form input[name="username"]').fill('learner');
  await page.locator('#auth-form input[name="displayName"]').fill('Learner');
  await page.locator('#auth-form input[name="email"]').fill('learner@example.test');
  await page.locator('#auth-form input[name="password"]').fill('email-password-42');
  await page.locator('#auth-form button.primary').click();
  await expect(page.locator('.modal')).toContainText('The verification email was sent');

  await page.goto('/#verify=0123456789abcdefghijklmnoABCDEFGHIJKLMNOP');
  await expect(page.locator('.verification-status-sent')).toContainText('Your email is verified');
  await page.locator('#auth-form input[name="username"]').fill('learner');
  await page.locator('#auth-form input[name="password"]').fill('email-password-42');
  await page.locator('#auth-form button.primary').click();
  await expect(page.locator('.account-button')).toContainText('Learner');

  const designMigrated = await page.evaluate(() => Object.keys(localStorage).some(key => {
    try { return JSON.parse(localStorage.getItem(key))?.circuits?.some(item => item.title === 'Guest circuit before signup') || false; }
    catch { return false; }
  }));
  expect(designMigrated).toBe(true);
  const progressMigrated = await page.evaluate(() => JSON.parse(localStorage.getItem('electrician_v1_verified-test-user'))?.levels
    ?.filter(item => item.completed && item.levelId <= 5).length || 0);
  expect(progressMigrated).toBe(5);
  await page.locator('.topbar [data-nav="laboratory"]').click();
  await expect(page.locator('#circuit-workspace')).toBeVisible();
});

test('existing unverified accounts are guided to attach an email and resend confirmation', async ({page}) => {
  await page.route('**/api/auth/login', route => route.fulfill({
    status: 403,
    contentType: 'application/json',
    body: JSON.stringify({status: 403, error: 'Forbidden', detail: 'EMAIL_VERIFICATION_REQUIRED'}),
  }));
  let attachedRequest;
  await page.route('**/api/auth/email/attach', async route => {
    attachedRequest = route.request().postDataJSON();
    await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({accepted: true, emailSent: true, verified: false})});
  });

  await page.locator('.account-button').click();
  await page.locator('#auth-form input[name="username"]').fill('older_learner');
  await page.locator('#auth-form input[name="password"]').fill('email-password-42');
  await page.locator('#auth-form button.primary').click();
  await expect(page.locator('.form-error')).toContainText('This account must verify its email first');
  await page.locator('[data-auth-tab="verification"]').click();
  await expect(page.locator('.modal')).toContainText('For an older account without an email address');
  await page.locator('#auth-form input[name="email"]').fill('older@example.test');
  await page.locator('#auth-form input[name="password"]').fill('email-password-42');
  await page.locator('#auth-form button.primary').click();
  await expect(page.locator('.modal')).toContainText('The verification email was sent');
  expect(attachedRequest).toMatchObject({username: 'older_learner', email: 'older@example.test'});
});

async function connect(page, from, to) {
  await page.locator(`[data-terminal="${from}"]`).click();
  await page.locator(`[data-terminal="${to}"]`).click();
}

async function clickWireStroke(page, wire) {
  const point = await wire.evaluate(group => {
    const path = group.querySelector('.wire-line');
    const location = path.getPointAtLength(path.getTotalLength() / 2);
    const screen = group.ownerSVGElement.createSVGPoint();
    screen.x = location.x;
    screen.y = location.y;
    const client = screen.matrixTransform(group.ownerSVGElement.getScreenCTM());
    return {x: client.x, y: client.y};
  });
  await page.mouse.click(point.x, point.y);
}

async function prepareGuestMissionForCalculation(page, levelId = 1) {
  let builtCircuit;
  page.on('request', request => {
    if (request.url().endsWith('/api/game/validate') && request.postDataJSON()?.levelId === levelId
      && request.postDataJSON()?.activityType === 'connect') builtCircuit = request.postDataJSON().circuit;
  });
  await page.locator(`.level-card[data-level="${levelId}"]`).click();
  const terminals = await page.locator('[data-terminal]').evaluateAll(nodes => nodes.map(node => node.dataset.terminal));
  await connect(page, terminals[0], terminals[2]);
  await connect(page, terminals[1], terminals[3]);
  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.illuminated')).toHaveCount(1);
  await page.locator('[data-action="pause"]').click();
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.mission-activity-tab.active')).toContainText('Find the mistake');

  const challengeWires = await page.locator('[data-wire]').evaluateAll(nodes => nodes.map(node => node.dataset.wire));
  const remainingWire = builtCircuit.wires.find(item => challengeWires.includes(item.id));
  const missingWire = builtCircuit.wires.find(item => item.id !== remainingWire?.id);
  await connect(page, missingWire.from, missingWire.to);
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.activity-instructions h2')).toHaveText(campaignFixture.levels[levelId - 1].activities.calculate.title.en);
  return campaignFixture.levels[levelId - 1].activities.calculate;
}

async function completeGuestMission(page, levelId = 1) {
  const calculation = await prepareGuestMissionForCalculation(page, levelId);
  await page.locator('#activity-answer').fill(String(calculation.answer));
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.result-success')).toBeVisible();
}

async function signInAsVerified(page) {
  await page.addInitScript(() => {
    localStorage.setItem('strom_jwt_token', 'verified-test-session');
    localStorage.setItem('strom_user_profile', JSON.stringify({
      userId: 'verified-test-user', username: 'learner', displayName: 'Learner', email: 'learner@example.test', emailVerified: true,
    }));
  });
  await page.reload();
  await expect(page.locator('.hero')).toBeVisible();
}

test('account dropdown keeps the session until explicit logout and retains the local draft', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await signInAsVerified(page);
  await page.locator('.topbar [data-nav="laboratory"]').click();
  await page.locator('[data-add="resistor"]').click();

  const trigger = page.locator('[data-account-menu-trigger]');
  await expect(trigger).toContainText('Learner');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#account-menu-panel')).toBeVisible();
  const dropdown = await page.locator('#account-menu-panel').boundingBox();
  expect(dropdown.x).toBeGreaterThanOrEqual(0);
  expect(dropdown.x + dropdown.width).toBeLessThanOrEqual(390);
  await expect(page.locator('#account-menu-panel [data-account-menu-logout]')).toHaveText('Sign out');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('strom_jwt_token'))).toBe('verified-test-session');
  await expect(page.locator('[data-component]')).toHaveCount(3);

  await page.selectOption('#language', 'ru');
  await expect(page.locator('#account-menu-panel')).toBeVisible();
  await expect(page.locator('#account-menu-panel [data-account-menu-logout]')).toHaveText('Выйти');
  await trigger.focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#account-menu-panel')).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('strom_jwt_token'))).toBe('verified-test-session');

  await trigger.click();
  await page.locator('.brand').click();
  await expect(page.locator('#account-menu-panel')).toBeHidden();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('strom_jwt_token'))).toBe('verified-test-session');

  await page.locator('[data-account-menu-trigger]').click();
  await page.locator('[data-account-menu-logout]').click();
  await expect(page.locator('.account-button')).toHaveText('Войти');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('strom_jwt_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('electrician_v1_verified-test-user'))?.drafts?.lab?.circuit?.components?.length)).toBe(3);
});

test('complete a real circuit, switch languages without losing work and restore progress', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await completeGuestMission(page, 1);
  await page.locator('[data-activity-stage="repair"]').click();
  await page.selectOption('#language', 'de');
  await expect(page.locator('[data-wire]')).toHaveCount(2);
  await expect(page.locator('[data-action="check"]')).toHaveText(/Lösung prüfen/);
  await page.selectOption('#language', 'ru');
  await expect(page.locator('[data-action="check"]')).toHaveText(/Проверить решение/);
  await expect(page.locator('[data-wire]')).toHaveCount(2);
  await page.locator('[data-action="save"]').click();
  await page.locator('#save-form input').fill('My first circuit');
  await page.locator('#save-form button').click();
  await page.locator('.topbar button[data-nav="campaign"]').click();
  await expect(page.locator('.level-card[data-level="2"]')).toBeEnabled();
  await page.reload();
  await expect(page.locator('.level-card[data-level="2"]')).toBeEnabled();
  await page.locator('.level-card[data-level="1"]').click();
  await expect(page.locator('[data-wire]')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('editor drag, delete, rotate, wire removal, undo, redo, zoom and saving/loading', async ({ page }) => {
  await signInAsVerified(page);
  await page.locator('.topbar [data-nav="laboratory"]').click();
  await page.locator('[data-add="resistor"]').click();
  await expect(page.locator('[data-component]')).toHaveCount(3);
  const resistor = page.locator('[data-component]').last();
  await resistor.click({ position: { x: 50, y: 30 } });
  await page.locator('[data-param="resistance"]').fill('220');
  await page.locator('[data-param="resistance"]').dispatchEvent('change');
  await page.locator('[data-action="rotate"]').click();
  await expect(page.locator('.selected')).toHaveAttribute('transform', /rotate\(90\)/);
  const before = await page.locator('.selected').getAttribute('transform');
  const bounds = await page.locator('.selected .component-card').boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down(); await page.mouse.move(bounds.x + bounds.width / 2 + 60, bounds.y + bounds.height / 2 + 30, { steps: 5 }); await page.mouse.up();
  expect(await page.locator('.selected').getAttribute('transform')).not.toBe(before);
  await page.locator('[data-action="remove"]').click();
  await expect(page.locator('[data-component]')).toHaveCount(2);
  await page.locator('[data-action="undo"]').click();
  await expect(page.locator('[data-component]')).toHaveCount(3);
  await page.locator('[data-action="redo"]').click();
  await expect(page.locator('[data-component]')).toHaveCount(2);
  await connect(page, 'battery:p', 'bulb:p');
  await clickWireStroke(page, page.locator('[data-wire]').first());
  await expect(page.locator('.inspector')).toContainText('Wire');
  await page.locator('.inspector [data-action="remove"]').click();
  await expect(page.locator('[data-wire]')).toHaveCount(0);
  await page.locator('[data-action="undo"]').click();
  await expect(page.locator('[data-wire]')).toHaveCount(1);
  await page.locator('[data-zoom="in"]').click();
  expect(await page.locator('#circuit-workspace').getAttribute('viewBox')).not.toBe('0 0 1000 620');
  await page.locator('[data-action="save"]').click();
  await page.locator('#save-form input').fill('Saved lab');
  await page.locator('#save-form button').click();
  await page.locator('[data-action="load"]').click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-open-save]').click();
  await expect(page.locator('[data-wire]')).toHaveCount(1);
});

test('wire bend points are movable, cancel safely, undoable and saved with the circuit', async ({page}) => {
  await signInAsVerified(page);
  await page.locator('.topbar [data-nav="laboratory"]').click();
  await connect(page, 'battery:p', 'bulb:p');
  await connect(page, 'bulb:n', 'battery:n');
  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.illuminated')).toHaveCount(1);

  await clickWireStroke(page, page.locator('[data-wire]').first());
  const routedWireId = await page.locator('.wire-group.selected').getAttribute('data-wire');
  await expect(page.locator('.terminal.wire-endpoint-selected')).toHaveCount(2);
  await page.locator('[data-route-action="add"]').click();
  const handle = page.locator('[data-bend-point]').first();
  await expect(handle).toBeVisible();
  const initial = {x: Number(await handle.getAttribute('cx')), y: Number(await handle.getAttribute('cy'))};
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 55, box.y + box.height / 2 - 35, {steps: 5});
  await page.mouse.up();
  const moved = {x: Number(await page.locator('[data-bend-point]').first().getAttribute('cx')), y: Number(await page.locator('[data-bend-point]').first().getAttribute('cy'))};
  expect(moved).not.toEqual(initial);
  await expect(page.locator('.illuminated')).toHaveCount(1);
  await page.locator('[data-action="undo"]').click();
  await expect(page.locator('[data-bend-point]').first()).toHaveAttribute('cx', String(initial.x));
  await page.locator('[data-action="redo"]').click();
  await expect(page.locator('[data-bend-point]').first()).toHaveAttribute('cx', String(moved.x));

  const beforeCancel = {x: Number(await page.locator('[data-bend-point]').first().getAttribute('cx')), y: Number(await page.locator('[data-bend-point]').first().getAttribute('cy'))};
  const currentBox = await page.locator('[data-bend-point]').first().boundingBox();
  await page.mouse.move(currentBox.x + currentBox.width / 2, currentBox.y + currentBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(currentBox.x + currentBox.width / 2 + 35, currentBox.y + currentBox.height / 2 + 25, {steps: 4});
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('[data-bend-point]').first()).toHaveAttribute('cx', String(beforeCancel.x));
  await page.locator('[data-action="undo"]').click();
  await expect(page.locator('[data-bend-point]').first()).toHaveAttribute('cx', String(initial.x));
  await page.locator('[data-action="redo"]').click();

  await page.locator('[data-action="save"]').click();
  await page.locator('#save-form input').fill('Routed wire');
  await page.locator('#save-form button.primary').click();
  const savedBends = await page.evaluate(id => JSON.parse(localStorage.getItem('electrician_v1_verified-test-user'))?.circuits
    .find(design => design.title === 'Routed wire').circuit.wires.find(wire => wire.id === id)?.points?.length || 0, routedWireId);
  expect(savedBends).toBe(1);
  await page.locator('[data-route-action="reset"]').click();
  await expect(page.locator('[data-bend-point]')).toHaveCount(0);
  await page.locator('[data-action="load"]').click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-open-save]').click();
  const routeIndex = await page.locator('[data-wire]').evaluateAll((nodes, id) => nodes.findIndex(node => node.dataset.wire === id), routedWireId);
  const routedWire = page.locator('[data-wire]').nth(routeIndex);
  await expect(routedWire).toHaveAttribute('data-route-point-count', '1');
  await routedWire.focus();
  await page.keyboard.press('Enter');
  await expect(routedWire).toHaveClass(/selected/);
  await expect(page.locator('[data-bend-point]')).toHaveCount(1);
  await expect(page.locator('.wire-route-help')).toContainText('crossing is not an electrical connection');
  const loadedPoint = page.locator('[data-bend-point]').first();
  const loadedX = Number(await loadedPoint.getAttribute('cx'));
  await loadedPoint.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-bend-point]').first()).toHaveAttribute('cx', String(loadedX + 12));
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-bend-point]')).toHaveCount(0);
  await expect(page.locator('[data-wire]')).toHaveCount(2);
  await page.locator('[data-action="undo"]').click();
  await expect(page.locator('[data-bend-point]')).toHaveCount(1);
  await page.locator('[data-bend-insert]').first().click({force: true});
  await expect(page.locator('[data-bend-point]')).toHaveCount(2);
  await page.locator('[data-route-action="remove-last"]').click();
  await expect(page.locator('[data-bend-point]')).toHaveCount(1);
});

test('a same-battery terminal short stays visible over the card and can be removed', async ({page}) => {
  await signInAsVerified(page);
  await page.locator('.topbar [data-nav="laboratory"]').click();
  await connect(page, 'battery:p', 'bulb:p');
  await connect(page, 'bulb:n', 'battery:n');
  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.illuminated')).toHaveCount(1);

  await connect(page, 'battery:p', 'battery:n');
  const shortWire = page.locator('[data-wire]').last();
  const routing = await shortWire.evaluate(group => {
    const svg = group.ownerSVGElement;
    const battery = svg.querySelector('[data-component="battery"]');
    const terminals = svg.querySelector('.terminal-layers');
    const path = group.querySelector('.wire-line').getAttribute('d');
    return {
      wireDrawnAfterComponent: !!(battery.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING),
      terminalLayerDrawnAfterWire: !!(group.compareDocumentPosition(terminals) & Node.DOCUMENT_POSITION_FOLLOWING),
      hasVisibleDetour: (path.match(/\bL\b/g) || []).length >= 4,
      hasContrastingOutline: !!group.querySelector('.wire-outline'),
    };
  });
  expect(routing).toEqual({wireDrawnAfterComponent: true, terminalLayerDrawnAfterWire: true, hasVisibleDetour: true, hasContrastingOutline: true});

  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.diagnostic-fault')).toBeVisible();
  await clickWireStroke(page, shortWire);
  await page.locator('.inspector [data-action="remove"]').click();
  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.illuminated')).toHaveCount(1);
  await expect(page.locator('[data-wire]')).toHaveCount(2);
});

test('a wire endpoint can be reconnected by selecting a new terminal or dragging it', async ({page}) => {
  await signInAsVerified(page);
  await page.locator('.topbar [data-nav="laboratory"]').click();
  await connect(page, 'battery:p', 'bulb:n');
  await connect(page, 'bulb:p', 'battery:n');
  const wire = page.locator('[data-wire][aria-label*="Battery · Terminal p to Light bulb · Terminal n"]');
  await wire.focus();
  await page.keyboard.press('Enter');
  await expect(wire).toHaveClass(/selected/);
  const wireId = await wire.getAttribute('data-wire');
  const selectedWire = page.locator(`[data-wire="${wireId}"]`);
  await page.locator('[data-route-action="add"]').click();
  await expect(page.locator('[data-wire-endpoint]')).toHaveCount(2);
  const endpoint = page.locator('[data-wire-endpoint][data-endpoint-side="to"]');
  const originalLabel = await selectedWire.getAttribute('aria-label');

  await endpoint.click();
  await expect(page.locator('[data-wire-endpoint][data-endpoint-side="to"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-terminal="bulb:p"]').click();
  expect(await selectedWire.getAttribute('aria-label')).not.toBe(originalLabel);
  await expect(selectedWire).toHaveAttribute('data-route-point-count', '1');
  await page.locator('[data-action="undo"]').click();
  await expect(selectedWire).toHaveAttribute('aria-label', originalLabel);

  const handle = page.locator('[data-wire-endpoint][data-endpoint-side="to"]');
  const box = await handle.boundingBox();
  const target = await page.locator('[data-terminal="bulb:p"]').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, {steps: 6});
  await page.mouse.up();
  expect(await selectedWire.getAttribute('aria-label')).not.toBe(originalLabel);
  await expect(selectedWire).toHaveAttribute('data-route-point-count', '1');
  await page.locator('[data-action="undo"]').click();
  await expect(selectedWire).toHaveAttribute('aria-label', originalLabel);
});

test('a calculation activity rejects a wrong answer and validates the corrected answer', async ({page}) => {
  const calculation = await prepareGuestMissionForCalculation(page, 1);
  await page.locator('#activity-answer').fill(String(calculation.answer + 1));
  await page.locator('[data-action="check"]').click();
  await expect(page.locator('.activity-notice')).toContainText('That answer is not correct yet');
  await expect(page.locator('.result-success')).toHaveCount(0);

  const validationRequest = page.waitForRequest(request => request.url().includes('/api/game/validate')
    && request.postDataJSON()?.activityType === 'calculate');
  await page.locator('#activity-answer').fill(String(calculation.answer));
  await page.locator('[data-action="check"]').click();
  expect((await validationRequest).postDataJSON().activityAnswer).toBe(calculation.answer);
  await expect(page.locator('.result-success')).toBeVisible();
});

test('selecting a switch reveals an undoable control with localized open and close actions', async ({ page }) => {
  await signInAsVerified(page);
  await page.locator('.topbar [data-nav="laboratory"]').click();
  await page.locator('[data-add="switch"]').click();
  const switchNode = page.locator('[data-component]').last();
  const switchId = await switchNode.getAttribute('data-component');

  await page.locator('[data-component="battery"]').click();
  await expect(page.locator('.workspace-switch-control')).toHaveCount(0);
  await switchNode.click();
  const workspaceControl = page.locator('.workspace-switch-control');
  const workspaceToggle = workspaceControl.locator('[data-switch-toggle]');
  await expect(workspaceControl).toBeVisible();
  await expect(workspaceToggle).toHaveText('Open circuit');
  await expect(page.locator('.inspector [data-switch-toggle]')).toHaveText('Open circuit');
  await expect(workspaceControl.locator('[data-switch-state]')).toHaveText('Circuit closed');

  await connect(page, 'battery:p', `${switchId}:p`);
  await connect(page, `${switchId}:n`, 'bulb:p');
  await connect(page, 'bulb:n', 'battery:n');
  await page.locator('[data-action="start"]').click();
  await expect(page.locator('.illuminated')).toHaveCount(1);

  await workspaceToggle.click();
  await expect(workspaceToggle).toHaveText('Close circuit');
  await expect(workspaceToggle).toBeFocused();
  await expect(page.locator('.illuminated')).toHaveCount(0);
  await page.locator('[data-action="undo"]').click();
  await expect(workspaceToggle).toHaveText('Open circuit');
  await expect(page.locator('.illuminated')).toHaveCount(1);

  await page.selectOption('#language', 'ru');
  await expect(workspaceToggle).toHaveText('Разомкнуть');
  await expect(page.locator('.inspector [data-switch-toggle]')).toHaveText('Разомкнуть');
  await workspaceToggle.click();
  await expect(workspaceControl.locator('[data-switch-state]')).toHaveText('Цепь разомкнута');
  await expect(page.locator('.illuminated')).toHaveCount(0);
  const inspectorToggle = page.locator('.inspector [data-switch-toggle]');
  await expect(inspectorToggle).toHaveText('Замкнуть');
  await inspectorToggle.click();
  await expect(workspaceToggle).toHaveText('Разомкнуть');
  await expect(page.locator('.illuminated')).toHaveCount(1);
});

test('smart home lights respond to motion and darkness with power accounting', async ({ page }) => {
  await signInAsVerified(page);
  await page.locator('.topbar button[data-nav="home"]').click();
  const addDevice = async (type, sensorType) => {
    await page.locator('#add-device [name="type"]').selectOption(type);
    if (sensorType) await page.locator('#add-device [name="sensor"]').selectOption(sensorType);
    await page.locator('#add-device button[type="submit"]').click();
  };
  await addDevice('light');
  await addDevice('sensor', 'motion');
  await addDevice('sensor', 'dark');
  await addDevice('controller');
  const sensorId = async type => page.locator('#add-rule [name="sensorId"] option').evaluateAll((options, sensorType) => options.find(option => option.dataset.sensor === sensorType).value, type);
  const controller = await page.locator('#add-rule [name="controllerId"] option').first().getAttribute('value');
  const light = await page.locator('#add-rule [name="actuatorId"] option').first().getAttribute('value');
  const connectDevices = async (source, target, expectedCount) => {
    await page.locator('#add-connection [name="from"]').selectOption(source);
    await page.locator('#add-connection [name="to"]').selectOption(target);
    await page.locator('#add-connection button[type="submit"]').click();
    await expect(page.locator('.signal-link')).toHaveCount(expectedCount);
  };
  const motionSensor = await sensorId('motion');
  const darkSensor = await sensorId('dark');
  await connectDevices(motionSensor, controller, 1);
  await connectDevices(darkSensor, controller, 2);
  await connectDevices(controller, light, 3);
  await page.locator('#add-rule [name="sensorId"]').selectOption(motionSensor);
  await page.locator('#add-rule [name="darkSensorId"]').selectOption(darkSensor);
  expect(await page.locator('#add-rule').evaluate(form => [...form.elements].filter(element => !element.validity.valid)
    .map(element => ({name: element.name, value: element.value, validationMessage: element.validationMessage})))).toEqual([]);
  expect(await page.locator('#add-rule').evaluate(form => typeof form.onsubmit)).toBe('function');
  await page.locator('#add-rule button[type="submit"]').click();
  await expect(page.locator('.automation-rule-form[data-rule-id]')).toHaveCount(1);
  await expect(page.locator('.room-lit')).toHaveCount(0);
  await page.locator('[data-room-environment="living:motion"]').check();
  await expect(page.locator('.room-lit')).toHaveCount(0);
  await page.locator('[data-room-environment="living:dark"]').check();
  await expect(page.locator('.room-lit')).toHaveCount(1);
  await page.locator('[data-room-environment="living:motion"]').uncheck();
  await expect(page.locator('.room-lit')).toHaveCount(0);
  await page.selectOption('#language', 'ru');
  await expect(page.locator('.automation-rule-form[data-rule-id]')).toContainText('Входной датчик');
  await expect(page.locator('[data-rule-remove]')).toHaveCount(1);
});

test('sign-in dialog is keyboard trapped, makes the page inert, and restores focus', async ({ page }) => {
  const opener = page.locator('.account-button');
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('header')).toHaveJSProperty('inert', true);
  const close = dialog.locator('.modal-close');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.locator('#auth-form button.primary')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page.locator('header')).toHaveJSProperty('inert', false);
});

test('regular users cannot access the admin editor', async ({page}) => {
  await page.route('**/api/auth/me', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({userId: 'player', username: 'player', displayName: 'Player', roles: ['USER']}),
  }));
  await page.goto('/admin');
  await expect(page.locator('.admin-message')).toContainText('does not have the administrator role');
  await expect(page.locator('#admin-campaign-json')).toHaveCount(0);
  await expect(page.locator('[data-admin="publish"]')).toHaveCount(0);
});

test('administrator edits and publishes a revisioned campaign from /admin', async ({page}) => {
  let publishedRequest;
  let previewRequest;
  await page.route('**/api/auth/me', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({userId: 'admin', username: 'admin', displayName: 'Admin', roles: ['USER', 'ADMIN']}),
  }));
  await page.route('**/api/admin/campaign', route => {
    if (route.request().method() === 'GET') {
      return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({revision: 3, content: campaignFixture})});
    }
    publishedRequest = route.request().postDataJSON();
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({revision: 4, content: publishedRequest.content})});
  });
  await page.route('**/api/admin/campaign/preview', route => {
    previewRequest = route.request().postDataJSON();
    return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({invalid: false, complete: false, failures: [], simulation: null})});
  });
  await page.goto('/admin');
  await expect(page.locator('.admin-level-button').first()).toBeVisible();
  await page.locator('[data-select-item="chapter:1"]').click();
  await page.locator('[data-admin-language="en"]').click();
  await page.locator('[data-admin-field="title"][data-language="en"]').fill('First steps in current');
  await expect(page.locator('#admin-selected-name')).toContainText('First steps in current');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('edubasic_admin_draft_v1:admin')).content.chapters[0].title.en)).toBe('First steps in current');
  await page.locator('#admin-advanced summary').click();
  await expect(page.locator('#admin-campaign-json')).toHaveValue(/First steps in current/);
  await page.reload();
  await page.locator('[data-select-item="chapter:1"]').click();
  await expect(page.locator('[data-admin-field="title"][data-language="en"]')).toHaveValue('First steps in current');

  await page.locator('[data-select-item="level:1"]').click();
  await page.locator('[data-admin-tab="circuit"]').click();
  await expect(page.locator('#circuit-workspace')).toBeVisible();
  await page.locator('[data-admin-tab="objectives"]').click();
  const initialRuleCount = await page.locator('[data-rule-kind]').count();
  await page.locator('#admin-new-rule-kind').selectOption('componentCount');
  await page.locator('[data-admin-action="add-rule"]').click();
  await expect(page.locator('[data-rule-kind]')).toHaveCount(initialRuleCount + 1);
  await page.locator('[data-rule-remove]').last().click();
  await expect(page.locator('[data-rule-kind]')).toHaveCount(initialRuleCount);
  await page.getByRole('tab', {name: 'Preview'}).click();
  await page.locator('[data-admin="preview-run"]').click();
  await expect(page.locator('.admin-preview-result')).toContainText('does not pass all conditions');
  expect(previewRequest.levelId).toBe(1);
  expect(previewRequest.content.chapters[0].title.en).toBe('First steps in current');
  expect(previewRequest.circuit.components.length).toBeGreaterThan(0);
  expect(previewRequest.activityType).toBe('connect');

  await page.locator('[data-preview-activity]').selectOption('calculate');
  await page.locator('#admin-preview-answer').fill(String(campaignFixture.levels[0].activities.calculate.answer));
  await page.locator('[data-admin="preview-run"]').click();
  expect(previewRequest.activityType).toBe('calculate');
  expect(previewRequest.activityAnswer).toBe(campaignFixture.levels[0].activities.calculate.answer);

  await page.locator('[data-admin="publish"]').click();
  await expect(page.locator('#admin-publish-dialog')).toBeVisible();
  await expect(page.locator('#admin-publish-dialog')).toContainText('1 chapters and 0 missions');
  await page.locator('[data-admin="publish-confirm"]').click();
  await expect(page.locator('.admin-message')).toContainText('Campaign published');
  expect(publishedRequest.expectedRevision).toBe(3);
  expect(publishedRequest.content.chapters[0].title.en).toBe('First steps in current');

  await page.locator('#admin-search').fill('91');
  await page.locator('[data-select-item="level:91"]').click();
  await page.locator('[data-admin-tab="circuit"]').click();
  await expect(page.locator('.home-layout')).toBeVisible();
  await expect(page.locator('#add-device')).toBeVisible();
});

test('a concurrent publication preserves a stale draft and blocks an overwrite', async ({page}) => {
  let campaignReads = 0;
  const latestCampaign = structuredClone(campaignFixture);
  latestCampaign.chapters[0].title.en = 'Current server version';
  await page.route('**/api/auth/me', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({userId: 'conflict-admin', username: 'admin', roles: ['USER', 'ADMIN']}),
  }));
  await page.route('**/api/admin/campaign', route => {
    if (route.request().method() === 'GET') {
      campaignReads++;
      const current = campaignReads >= 2;
      return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({revision: current ? 4 : 3, content: current ? latestCampaign : campaignFixture})});
    }
    return route.fulfill({status: 409, contentType: 'application/json', body: JSON.stringify({error: 'CAMPAIGN_REVISION_CONFLICT'})});
  });
  await page.goto('/admin');
  await page.locator('[data-select-item="chapter:1"]').click();
  await page.locator('[data-admin-language="en"]').click();
  await page.locator('[data-admin-field="title"][data-language="en"]').fill('My unpublished version');
  await page.locator('[data-admin="publish"]').click();
  await page.locator('[data-admin="publish-confirm"]').click();
  await expect(page.locator('.admin-message')).toContainText('Another admin session published first');
  await expect(page.locator('.admin-conflict')).toContainText('revision 3');
  await expect(page.locator('.admin-conflict')).toContainText('revision 4');
  await expect(page.locator('.admin-main-header [data-admin="publish"]')).toBeDisabled();

  await page.reload();
  await page.locator('[data-select-item="chapter:1"]').click();
  await expect(page.locator('[data-admin-field="title"][data-language="en"]')).toHaveValue('Current server version');
  await expect(page.locator('.admin-conflict')).toContainText('revision 3');
  await expect(page.locator('.admin-conflict')).toContainText('revision 4');
  await expect(page.locator('.admin-main-header [data-admin="publish"]')).toBeDisabled();
});

for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
  test(`layouts do not overflow at ${viewport.width}px in all languages`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signInAsVerified(page);
    for (const language of ['de', 'en', 'ru']) {
      await page.selectOption('#language', language);
      for (const screen of ['campaign', 'laboratory', 'home', 'progress']) {
        await page.locator(`.topbar button[data-nav="${screen}"]`).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${language}:${screen}`).toBe(true);
      }
    }
  });
}

test('resizing an active wired mission keeps the workspace, controls, and circuit in view', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.locator('.level-card[data-level="1"]').click();
  const terminals = await page.locator('[data-terminal]').evaluateAll(nodes => nodes.map(node => node.dataset.terminal));
  await connect(page, terminals[0], terminals[2]);
  await connect(page, terminals[1], terminals[3]);
  const wireIds = await page.locator('[data-wire]').evaluateAll(nodes => nodes.map(node => node.dataset.wire));
  const selectedComponent = page.locator('[data-component]').first();
  const selectedComponentId = await selectedComponent.getAttribute('data-component');
  await selectedComponent.click();

  for (const width of [1440, 1024, 768, 560, 390, 320]) {
    await page.setViewportSize({width, height: 900});
    for (const language of ['de', 'en', 'ru']) {
      await page.selectOption('#language', language);
      await expect(page.locator('.mission-activity-panel')).toBeVisible();
      const layout = await page.evaluate(() => {
        const selectors = ['.mission-panel', '.editor-layout', '.editor-toolbar', '.workspace-shell', '.component-library', '.editor-sidebar'];
        const boxes = Object.fromEntries(selectors.map(selector => {
          const element = document.querySelector(selector);
          if (!element) return [selector, null];
          const rect = element.getBoundingClientRect();
          return [selector, {left: rect.left, right: rect.right, width: rect.width, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth}];
        }));
        const toolbarButtons = [...document.querySelectorAll('.editor-toolbar button, .editor-toolbar .file-button')].map(button => {
          const rect = button.getBoundingClientRect();
          const toolbar = button.closest('.editor-toolbar').getBoundingClientRect();
          return {left: rect.left, right: rect.right, toolbarLeft: toolbar.left, toolbarRight: toolbar.right};
        });
        const workspace = document.querySelector('#circuit-workspace');
        return {viewportWidth: innerWidth, documentWidth: document.documentElement.scrollWidth, boxes, toolbarButtons, workspaceWidth: workspace.getBoundingClientRect().width, workspaceShellWidth: document.querySelector('.workspace-shell').clientWidth};
      });
      expect(layout.documentWidth, `${language} at ${width}px: ${JSON.stringify(layout)}`).toBeLessThanOrEqual(width);
      for (const [selector, box] of Object.entries(layout.boxes)) {
        if (!box) continue;
        expect(box.left, `${selector} left edge at ${language}/${width}px`).toBeGreaterThanOrEqual(-1);
        expect(box.right, `${selector} right edge at ${language}/${width}px`).toBeLessThanOrEqual(width + 1);
        if (['.editor-layout', '.editor-toolbar', '.workspace-shell', '.component-library', '.editor-sidebar'].includes(selector)) {
          expect(box.scrollWidth, `horizontal content in ${selector} at ${language}/${width}px`).toBeLessThanOrEqual(box.clientWidth + 1);
        }
      }
      expect(layout.workspaceWidth, `workspace SVG width at ${language}/${width}px`).toBeGreaterThan(0);
      expect(layout.workspaceWidth, `workspace SVG should fit its shell at ${language}/${width}px`).toBeLessThanOrEqual(layout.workspaceShellWidth + 1);
      for (const button of layout.toolbarButtons) {
        expect(button.left, `toolbar action left edge at ${language}/${width}px`).toBeGreaterThanOrEqual(button.toolbarLeft - 1);
        expect(button.right, `toolbar action right edge at ${language}/${width}px`).toBeLessThanOrEqual(button.toolbarRight + 1);
      }
      expect(await page.locator('[data-wire]').evaluateAll(nodes => nodes.map(node => node.dataset.wire))).toEqual(wireIds);
      await expect(page.locator(`[data-component="${selectedComponentId}"]`)).toHaveClass(/selected/);
    }
  }
});