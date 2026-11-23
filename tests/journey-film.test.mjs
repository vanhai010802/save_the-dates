import assert from 'node:assert/strict';
import test from 'node:test';
import { createJourneyHandler } from '../api/journey.js';
import { buildJourney } from '../assets/journey-timeline.js';

const photo = url => ({ type: 'image', url });
const urlFor = value => typeof value === 'string' && value.startsWith('/') ? value : '';

test('journey includes newly added dates, preserves media order and keeps each milestone label across shots', () => {
  const old = { date: '2026-04-01', title: 'Bắt đầu', description: 'Ngày đầu', media: [photo('/a'), photo('/b')] };
  const recent = { date: '2026-11-21', title: 'Mốc mới', media: [{ type: 'video', url: '/v' }] };
  const textOnly = { date: '2026-10-02', title: 'Mốc chỉ có chữ', media: [] };
  const original = buildJourney({ milestones: [old] }, urlFor);
  const updated = buildJourney({ milestones: [recent, old, textOnly] }, urlFor);
  assert.equal(original.shots.some(shot => shot.label?.title === recent.title), false);
  assert.deepEqual(updated.shots.slice(1, -1).map(shot => [shot.type, shot.url, shot.label.date]), [
    ['image', '/a', '01/04/2026'], ['image', '/b', '01/04/2026'],
    ['chapter', undefined, '02/10/2026'], ['video', '/v', '21/11/2026'],
  ]);
  assert.equal(updated.shots[1].label, updated.shots[2].label);
  assert.equal(updated.shots[2].label.description, 'Ngày đầu');
  assert.ok(updated.total > original.total);
});

test('journey password stays server-side and every unlock reads current data', async () => {
  let password = 'kỷ niệm';
  let milestones = [];
  let reads = 0;
  const handler = createJourneyHandler(async () => {
    reads++;
    return { config: { ignored: 'unused' }, milestones };
  }, () => password);
  async function request(body, method = 'POST') {
    const result = { headers: {} };
    await handler({ method, body }, {
      status(value) { result.status = value; return this; },
      setHeader(name, value) { result.headers[name] = value; return this; },
      end(value) { result.data = JSON.parse(value); },
    });
    return result;
  }
  assert.equal((await request({ password }, 'GET')).status, 405);
  assert.equal((await request({ password: 'wrong' })).status, 401);
  assert.equal(reads, 0);
  const first = await request({ password });
  assert.equal(first.status, 200);
  assert.equal(first.headers['Cache-Control'], 'no-store');
  assert.deepEqual(first.data, { config: {}, milestones: [] });
  milestones = [{ date: '2026-11-21' }];
  assert.deepEqual((await request({ password })).data.milestones, milestones);
  password = '';
  assert.equal((await request({ password })).status, 503);
  assert.equal(reads, 2);
});
