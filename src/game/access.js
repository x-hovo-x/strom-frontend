export const GUEST_MISSION_LIMIT = 5;

export function canAccessMission(user, levelId) {
  return Number.isInteger(levelId) && levelId > 0 && (user?.emailVerified === true || levelId <= GUEST_MISSION_LIMIT);
}

export function canAccessFreePlay(user) {
  return user?.emailVerified === true;
}