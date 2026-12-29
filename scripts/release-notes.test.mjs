import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, update } from './release-notes.mjs';

const release = { version: '3.4.0', approved: true, notes: ['See fan photos.'] };
const feed = { schema: 1, releases: [release] };
const current = render(feed);
test('only approved, ordered public notes are rendered', async () => {
  const next = { ...release, version: '3.10.0' };
  const output = await update(current, (url, options) => {
    assert.equal(url, 'https://seatvanta.rx3.us/release-notes.json');
    assert.equal(options.redirect, 'error');
    return Response.json({ schema: 1, releases: [next, release] });
  });
  assert.match(output, /## 3\.10\.0\n\n- See fan photos\.\n\n## 3\.4\.0/);
  await assert.rejects(update(output, () => Response.json(feed)), /history/);
  for (const bad of [[], [release, next], [release, release], [{ ...release, approved: false }],
    [{ ...release, internal: 'draft' }], [{ ...release, version: '3.4.0\n# Title' }]]) {
    assert.throws(() => render({ schema: 1, releases: bad }));
  }
  for (const note of ['Link example.org', '# Heading', '@user', 'More\ntext', '[tap](url)', '<script>', 'a'.repeat(241)]) {
    assert.throws(() => render({ schema: 1, releases: [{ ...release, notes: [note] }] }));
  }
});
test('absent and unchanged feeds preserve the file, broken feeds fail safely', async () => {
  for (const res of [Response.json(feed), new Response(null, { status: 404 }),
    new Response('Old site', { headers: { 'Content-Type': 'text/html' } })]) {
    assert.equal(await update(current, () => res), current);
  }
  for (const res of [Response.redirect('https://example.org/'), new Response(null, { status: 503 }),
    Response.json('x'.repeat(32769)), new Response('{', { headers: { 'Content-Type': 'application/json' } })]) {
    await assert.rejects(update(current, () => res));
  }
});
