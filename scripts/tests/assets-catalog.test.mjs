import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioServer} from '../studio-server.mjs';
import {ringkasCincin, bacaKatalogWilayah} from '../aset/globe-wilayah.mjs';

test('ringkasCincin simplifies polygon rings and closes them in [lat, lon] order', () => {
  const raw = [[106.0, -6.0], [106.05, -6.02], [106.8, -6.2], [107.5, -6.9], [106.4, -7.2], [106.0, -6.0]];
  const out = ringkasCincin(raw, 0.25);
  assert.ok(Array.isArray(out));
  assert.ok(out.length >= 4);
  assert.deepEqual(out[0], [-6, 106]);
  assert.deepEqual(out[0], out[out.length - 1]);
});

test('wilayah catalog contains starter regions with valid geometry', () => {
  const katalog = bacaKatalogWilayah();
  assert.ok(Array.isArray(katalog.wilayah) && katalog.wilayah.length >= 6);
  const id = katalog.wilayah.find((w) => w.id === 'indonesia');
  assert.ok(id);
  assert.ok(id.rings.length > 0);
  assert.equal(id.pusat.length, 2);
});

test('Studio /api/assets exposes all reusable assets and static viewer modules', async () => {
  const {server, close} = createStudioServer({startScheduler: false});
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/api/assets`);
    assert.equal(res.status, 200);
    const {assets} = await res.json();
    assert.deepEqual(
      assets.map((a) => a.id),
      ['map', 'timeline-sejarah', 'data-viz-dinamis', 'peta-wilayah'],
    );
    for (const asset of assets) assert.equal(asset.ready, true, `${asset.id} should be ready`);

    for (const route of ['/maplibre-viewer.js', '/vendor/maplibre/maplibre-gl.mjs', '/vendor/maplibre/maplibre-gl-worker.mjs', '/vendor/maplibre/maplibre-gl.css', '/globe-viewer.js', '/asset-viewers.js', '/style-previews.js', '/three-style-examples.js', '/globe/wilayah.json', '/globe/earth-day.jpg']) {
      const r = await fetch(`http://127.0.0.1:${port}${route}`);
      assert.equal(r.status, 200, route);
    }

    const stylesRes = await fetch(`http://127.0.0.1:${port}/api/styles`);
    assert.equal(stylesRes.status, 200);
    const {styles} = await stylesRes.json();
    assert.ok(Array.isArray(styles) && styles.length >= 4);
    const hibrid = styles.find((s) => s.id === 'hibrid-realistis');
    assert.ok(hibrid);

    const detailRes = await fetch(`http://127.0.0.1:${port}/api/styles/hibrid-realistis`);
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.equal(detail.id, 'hibrid-realistis');
    assert.ok(detail.guide.length > 0);
    assert.ok(detail.files.length > 0);
    assert.ok(Array.isArray(detail.clips) && detail.clips.some((c) => c.name === 'clip-jakarta-drone.mp4'));
    const clipRes = await fetch(`http://127.0.0.1:${port}${detail.clips[0].url}`, {headers: {Range: 'bytes=0-1023'}});
    assert.equal(clipRes.status, 206);
    const firstFile = await fetch(`http://127.0.0.1:${port}/api/styles/hibrid-realistis/file?path=${encodeURIComponent(detail.files[0])}`);
    assert.equal(firstFile.status, 200);
    const fileBody = await firstFile.json();
    assert.ok(fileBody.content.length > 0);
    const traversal = await fetch(`http://127.0.0.1:${port}/api/styles/hibrid-realistis/file?path=..%2F..%2Fpackage.json`);
    assert.equal(traversal.status, 400);
  } finally {
    close();
  }
});
