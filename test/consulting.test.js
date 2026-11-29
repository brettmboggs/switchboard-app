// The Client tab (lib/consulting.js): finding a project's client folder,
// reading its dashboard.json and pipeline row, the fallbacks without one, and
// the paths it may open (only ones the view names, never outside the folder).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SWITCHBOARD_DATA = mkdtempSync(join(tmpdir(), 'sb-consult-'));
const { setSetting } = await import('../lib/db.js');
const C = await import('../lib/consulting.js');

const dir = mkdtempSync(join(tmpdir(), 'sb-practice-'));
mkdirSync(join(dir, 'clients', 'acme-bakery'), { recursive: true });
mkdirSync(join(dir, 'clients', 'sam-plumbing'), { recursive: true });
mkdirSync(join(dir, 'prospects', 'river-dental-group'), { recursive: true });
mkdirSync(join(dir, 'case-studies', 'evidence'), { recursive: true });
writeFileSync(join(dir, 'case-studies', 'acme-bakery.md'), '# Acme');
writeFileSync(join(dir, 'case-studies', 'evidence', 'shot.png'), 'png');
writeFileSync(join(dir, 'secret.txt'), 'no');
writeFileSync(join(dir, 'PIPELINE.md'), `# Pipeline

| Business | Angle | Stage | Next step | Who | By |
|---|---|---|---|---|---|
| Acme Bakery | Website | client (project) | Ask for a **review** | Pat | Nov 20 |
| River Dental Group (two offices) | SEO | proposal | Wait for reply | Pat | Nov 19 |
| Sam Plumbing | Ops | retainer | Monthly report | Pat | |
`);
writeFileSync(join(dir, 'clients', 'acme-bakery', 'README.md'), '# Acme\n\n- Paid to date: $900, check\n- Retainer: not yet offered\n');
writeFileSync(join(dir, 'clients', 'acme-bakery', 'dashboard.json'), JSON.stringify({
  switchboard: 'Bakery', goLive: '2026-10-01', bogus: 1,
  open: [{ what: 'Send photos', who: 'Owner', since: '2026-10-05' }, { who: 'nobody' }],
  scores: [{ name: 'Phone speed', unit: '/100', before: { value: 60, date: '2026-09-01', source: 'Lighthouse' }, after: { value: 98, date: 'not a date' } }],
  testimonials: [{ date: '2026-10-10', from: 'Ann', quote: 'Great work', source: 'Text', evidence: 'case-studies/evidence/shot.png', publish: 'maybe' }],
  money: { paid: [{ date: '2026-10-02', amount: 900, receipt: 'proof/none.pdf' }, { amount: 'lots' }], savings: [{ what: 'Old host', perYear: 120 }] },
  links: [{ label: 'Site', url: 'https://example.com' }, { label: 'Bad', url: 'javascript:alert(1)' }, { label: 'Secret', path: '../outside' }],
  milestones: [{ date: '2026-10-01', what: 'Live' }, { date: '2026-09-01', what: 'Start' }]
}));
setSetting('spaces', [{ id: 'bak', name: 'Bakery' }, { id: 'sam', name: 'Sam Plumbing' }, { id: 'river', name: 'River Dental' }, { id: 'home', name: 'Home' }]);
setSetting('consulting', { dir });

test('a project finds its folder: named in dashboard.json, by its name, or by the start of it', () => {
  assert.equal(C.findFolder({ id: 'bak', name: 'Bakery' }, dir)?.slug, 'acme-bakery');
  assert.equal(C.findFolder({ id: 'sam', name: 'Sam Plumbing' }, dir)?.slug, 'sam-plumbing');
  const r = C.findFolder({ id: 'river', name: 'River Dental' }, dir);
  assert.equal(r.kind, 'prospects'); assert.equal(r.slug, 'river-dental-group');
  assert.equal(C.findFolder({ id: 'home', name: 'Home' }, dir), null);
});

test('the view: dashboard.json cleaned, pipeline row and README read, totals added up', () => {
  const v = C.clientView('bak');
  assert.equal(v.found, true);
  assert.equal(v.stage, 'project');
  assert.equal(v.pipeline.next, 'Ask for a review');
  assert.equal(v.name, 'Acme Bakery');
  assert.equal(v.open.length, 1);
  assert.equal(v.scores[0].after.date, '');
  assert.equal(v.testimonials[0].publish, 'not asked');
  assert.equal(v.totals.paid, 900);
  assert.equal(v.totals.saves, 120);
  assert.deepEqual(v.links.map((l) => l.label), ['Site', 'Secret']);
  assert.deepEqual(v.milestones.map((m) => m.what), ['Start', 'Live']);
  assert.ok(v.docs.some((d) => d.label === 'Case study'));
  assert.equal(v.readme.paid, '$900, check');
});

test('without dashboard.json: stage from the pipeline, prospects as prospects', () => {
  assert.equal(C.clientView('sam').stage, 'retainer');
  const r = C.clientView('river');
  assert.equal(r.stage, 'prospect');
  assert.equal(r.name, 'River Dental Group');
  assert.equal(r.file, null);
  assert.equal(C.clientView('home').found, false);
});

test('only paths the view names open, and never outside the folder', () => {
  assert.ok(C.pathFor('bak', 'case-studies/evidence/shot.png').endsWith('shot.png'));
  assert.throws(() => C.pathFor('bak', 'secret.txt'), /not one this client names/);
  assert.throws(() => C.pathFor('bak', '../outside'), /not there|outside/);
  assert.throws(() => C.pathFor('bak', 'proof/none.pdf'), /not there/);
});

test('stage words and a broken dashboard.json', () => {
  assert.equal(C.stageOf('client (project)'), 'project');
  assert.equal(C.stageOf('outreach sent'), 'prospect');
  assert.equal(C.stageOf('not a fit'), 'done');
  writeFileSync(join(dir, 'clients', 'sam-plumbing', 'dashboard.json'), '{ nope');
  const v = C.clientView('sam');
  assert.match(v.fileError, /could not be read/);
  assert.equal(v.stage, 'retainer');
});

test('the folder setting: a wrong folder is refused in plain words', () => {
  assert.throws(() => C.setFolder(tmpdir()), /not a consulting folder/);
  assert.equal(C.setFolder(dir).dir, dir);
});
