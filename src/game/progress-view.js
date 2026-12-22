import {escapeHtml as e, getLanguage, localized, t} from './locales.js';

function timeText(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return t('notAvailable');
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function dateText(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? t('notAvailable')
    : new Intl.DateTimeFormat(getLanguage(), {dateStyle: 'medium', timeStyle: 'short'}).format(date);
}

export function progressViewHtml(progress, campaign, chapters, summary) {
  const records = [...progress.levels].sort((a, b) => a.levelId - b.levelId);
  const levelsById = new Map(campaign.map(level => [level.id, level]));
  const recent = records.flatMap(record => (record.recentAttempts || []).map(attempt => ({...attempt, levelId: record.levelId})))
    .sort((a, b) => String(b.attemptedAt).localeCompare(String(a.attemptedAt))).slice(0, 20);
  const stats = [
    [summary.completed, `${t('complete')} / 100`],
    [summary.stars, t('stars')],
    [summary.xp, 'XP'],
    [summary.attempts, t('attempts')],
    [summary.hintsUsed == null ? t('notAvailable') : summary.hintsUsed, t('totalHintsUsed'), summary.hintsUsed == null ? t('hintTotalsUnavailable') : ''],
    [timeText(summary.bestTimeSec), t('bestTime')],
  ];
  const chapterCards = Array.from({length: 10}, (_, index) => {
    const chapterId = index + 1;
    const chapterLevels = campaign.filter(level => level.chapterId === chapterId);
    const completed = chapterLevels.filter(level => records.some(record => record.levelId === level.id && record.completed)).length;
    const chapter = chapters.find(item => item.id === chapterId);
    return `<button class="progress-chapter" data-progress-chapter="${chapterId}" aria-label="${e(t('chapterProgress', {n: chapterId, completed, total: chapterLevels.length}))}"><span>${t('chapter', {n: chapterId})}</span><strong>${completed} / ${chapterLevels.length}</strong><span class="progress-track"><span style="width:${chapterLevels.length ? completed / chapterLevels.length * 100 : 0}%"></span></span><small>${e(localized(chapter?.title))}</small></button>`;
  }).join('');
  const levelRows = records.length ? records.map(record => {
    const level = levelsById.get(record.levelId);
    const completed = record.completed === true;
    return `<article class="progress-level-record"><button class="progress-level-open" data-level="${record.levelId}"><span><strong>${t('level', {n: record.levelId})} · ${e(localized(level?.title))}</strong><small>${completed ? t('complete') : t('notCompleted')}</small></span><span class="level-stars">${'★'.repeat(record.stars || 0)}${'☆'.repeat(Math.max(0, 3 - (record.stars || 0)))}</span></button><div class="progress-record-stats"><span>${t('attempts')}: <b>${record.attempts || 0}</b></span><span>${t('bestTime')}: <b>${timeText(record.bestTimeSec)}</b></span><span>${t('bestHints')}: <b>${completed && record.bestHintsKnown === true && Number.isFinite(record.bestHintsUsed) ? record.bestHintsUsed : t('notAvailable')}</b></span><span>${t('totalHintsUsed')}: <b>${record.totalHintsKnown === true ? record.totalHintsUsed || 0 : t('notAvailable')}</b></span></div></article>`;
  }).join('') : `<p>${t('emptyProgress')}</p>`;
  const historyRows = recent.map(attempt => {
    const level = levelsById.get(attempt.levelId);
    return `<article class="progress-attempt ${attempt.completed ? 'attempt-success' : 'attempt-failed'}"><span class="attempt-outcome">${attempt.completed ? `✓ ${t('complete')}` : `↻ ${t('notCompleted')}`}</span><strong>${t('level', {n: attempt.levelId})} · ${e(localized(level?.title))}</strong><span>${dateText(attempt.attemptedAt)}</span><span>${attempt.completed ? `${'★'.repeat(attempt.stars || 0)} · ` : ''}${timeText(attempt.timeSec)}</span><span>${t('hintsUsedShort', {n: attempt.hintsUsed || 0})}</span></article>`;
  }).join('');
  const hasOlderRecords = records.some(record => (record.attempts || 0) > (record.recentAttempts?.length || 0));

  return `<div class="page-heading"><span class="eyebrow">${t('progress')}</span><h1>${t('statistics')}</h1><p>${progress.levels.length ? e(t('progressSubtitle')) : t('emptyProgress')}</p></div><section class="stats-grid progress-stats">${stats.map(([value, label, note]) => `<div class="panel stat-card"><strong>${value}</strong><span>${label}</span>${note ? `<small class="stat-note">${note}</small>` : ''}</div>`).join('')}</section><section class="progress-section"><div class="section-title"><div><span class="eyebrow">${t('chapters')}</span><h2>${t('chapterProgressTitle')}</h2></div></div><div class="progress-chapter-grid">${chapterCards}</div></section><h2>${t('achievements')}</h2><section class="achievement-grid">${[['firstSpark', 'firstSparkDesc', 'ϟ'], ['engineer', 'engineerDesc', 'Ω'], ['architect', 'architectDesc', '⌂']].map(([title, description, icon], index) => `<article class="panel achievement ${summary.achievements[index] ? 'achieved' : ''}"><span class="achievement-icon">${icon}</span><h3>${t(title)}</h3><p>${t(description)}</p><small>${summary.achievements[index] ? `✓ ${t('unlocked')}` : '☆'}</small></article>`).join('')}</section><section class="panel progress-history-panel"><h2>${t('levelRecords')}</h2><div class="progress-level-list">${levelRows}</div></section><section class="panel progress-history-panel"><h2>${t('recentAttempts')}</h2>${recent.length ? `<div class="progress-attempt-list">${historyRows}</div>${hasOlderRecords ? `<p class="muted">${t('historyLimitNote')}</p>` : ''}` : `<p class="muted">${records.length ? t('historyNotAvailable') : t('emptyProgress')}</p>`}</section>`;
}