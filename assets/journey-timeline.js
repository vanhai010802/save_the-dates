import { filmTimeline } from './film-timeline.js';
import { montageItems } from './montage-data.js';

export const JOURNEY_INTRO_MS = 5800;
const CUT_TIMES = [600, 667, 800, 567, 633, 700, 533, 767];

function mediaList(items, safeURL) {
  return (Array.isArray(items) ? items : []).flatMap(item => {
    const url = safeURL(item?.url);
    return url ? [{ url, type: item.type === 'video' ? 'video' : 'image' }] : [];
  });
}

export function buildJourney({ config = {}, milestones = [] }, safeURL) {
  const montage = mediaList(montageItems(config.anniversary_montage), safeURL);
  const groups = milestones.filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item?.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(item => ({
      date: item.date.split('-').reverse().join('/'),
      title: item.title || 'Kỷ niệm',
      description: item.description || '',
      media: mediaList(item.media, safeURL),
    }));
  const photos = [...montage, ...groups.flatMap(group => group.media)].filter(item => item.type === 'image');
  const grid = Array.from({ length: Math.min(photos.length, 9) }, (_, index) =>
    photos[Math.round(index * (photos.length - 1) / Math.max(1, Math.min(photos.length, 9) - 1))]);
  const shots = [{ type: 'intro', duration: JOURNEY_INTRO_MS, grid }];
  for (const item of montage) {
    shots.push({ ...item, duration: item.type === 'video' ? 1650 : CUT_TIMES[shots.length % CUT_TIMES.length] - 100 });
  }
  for (const group of groups) {
    const { media, ...label } = group;
    const readingTime = Math.max(1700, Math.min(6500, 600 + 190 * `${label.title} ${label.description}`.trim().split(/\s+/).length));
    if (!media.length) {
      shots.push({ type: 'chapter', duration: readingTime, label });
      continue;
    }
    const durations = media.map((item, index) => item.type === 'video' ? 1650 : CUT_TIMES[(shots.length + index) % CUT_TIMES.length]);
    const extra = Math.max(0, readingTime - durations.reduce((sum, duration) => sum + duration, 0)) / media.length;
    media.forEach((item, index) => shots.push({ ...item, label, duration: durations[index] + extra }));
  }
  shots.push({ type: 'outro', duration: 2600, url: photos.at(-1)?.url });
  return { shots, ...filmTimeline(shots) };
}
