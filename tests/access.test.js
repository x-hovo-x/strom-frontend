import test from 'node:test';
import assert from 'node:assert/strict';
import {canAccessFreePlay, canAccessMission, GUEST_MISSION_LIMIT} from '../src/game/access.js';
import {MESSAGES} from '../src/game/locales.js';

test('guests can access the first five missions but not mission six', () => {
  assert.equal(GUEST_MISSION_LIMIT, 5);
  for (let levelId = 1; levelId <= GUEST_MISSION_LIMIT; levelId++) assert.equal(canAccessMission(null, levelId), true);
  assert.equal(canAccessMission(null, GUEST_MISSION_LIMIT + 1), false);
});

test('verified account profiles can access later missions and free-play areas', () => {
  const user = {userId: 'verified-user', emailVerified: true};
  assert.equal(canAccessMission(user, 100), true);
  assert.equal(canAccessFreePlay(user), true);
});

test('guests cannot enter free play and invalid mission IDs are denied', () => {
  assert.equal(canAccessFreePlay(null), false);
  assert.equal(canAccessFreePlay({userId: 'unverified'}), false);
  assert.equal(canAccessMission(null, 0), false);
  assert.equal(canAccessMission(null, 1.5), false);
  assert.equal(canAccessMission({userId: 'unverified'}, 6), false);
});

test('email verification and trial-gate messages exist in German, English and Russian', () => {
  const keys = [
    'email', 'guestLimit', 'levelLocked', 'freePlayAccountRequired', 'verificationTitle', 'verificationPending',
    'verificationSent', 'verificationEmailUnavailable', 'verificationLegacyHelp', 'verificationEmailOptional',
    'resendVerification', 'attachOrResendEmail', 'verificationSuccess', 'verificationFailure', 'verificationChecking',
    'verificationRequired', 'verificationCooldown', 'accountConflict',
  ];
  for (const language of ['de', 'en', 'ru']) {
    for (const key of keys) assert.ok(MESSAGES[language][key], `${language}.${key} is missing`);
  }
});