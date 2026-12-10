// Run with: node --test tests/source-regression.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const html = read('index.html');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(s => s.trim());

test('inline application scripts and service worker parse', () => {
  assert.ok(scripts.length >= 2);
  scripts.forEach(s => new vm.Script(s));
  new vm.Script(read('sw.js'));
});

test('manifest remains a standalone installable app with both icon sizes', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './');
  for (const size of ['192x192', '512x512']) {
    const icon = m.icons.find(i => i.sizes === size);
    assert.ok(icon);
    assert.ok(fs.existsSync(path.join(__dirname, '..', icon.src)));
  }
});

test('activity history and progression use identical newest-first ordering', () => {
  const sessions = {
    '2026-12-01': {date:'2026-12-01', submittedAt:90},
    '2026-12-02-completed-200': {date:'2026-12-02', submittedAt:5},
    '2026-12-02-completed-100': {date:'2026-12-02', submittedAt:900},
    '2026-12-02-other': {date:'2026-12-02', sessionSubmittedAt:150},
    '2026-12-03': {},
    '2026-12-02-z': {date:'2026-12-02', submittedAt:150}
  };
  const expected = ['2026-12-03','2026-12-02-completed-200','2026-12-02-z','2026-12-02-other','2026-12-02-completed-100','2026-12-01'];
  const date = [...html.matchAll(/^[ \t]*function historyDate\(k\)\{[^\n]*\}/gm)];
  const time = [...html.matchAll(/^[ \t]*function historyTime\(k\)\{[^\n]*\}/gm)];
  assert.ok(date.length >= 1);
  assert.equal(date.length,time.length);
  const shared = html.match(/^[ \t]*function sortedActivityHistoryKeys\(\)\{[^\n]*\}/m);
  const sorts = [...html.matchAll(/activityHistoryKeys\(\)\.sort\(function\(a,b\)\{[^\n]*?\}\)/g)];
  assert.ok(sorts.length >= 1);
  for (let i=0;i<date.length;i++) {
    const ctx = {S:{sessions},activityHistoryKeys:()=>Object.keys(sessions)};
    const expression = shared ? shared[0]+'\nsortedActivityHistoryKeys()' : sorts[i][0];
    const ordered = vm.runInNewContext(date[i][0]+'\n'+time[i][0]+'\n'+expression,ctx);
    assert.deepEqual(Array.from(ordered),expected);
  }
  if(shared) assert.equal((html.match(/var keys=sortedActivityHistoryKeys\(\);/g)||[]).length,2);
});
