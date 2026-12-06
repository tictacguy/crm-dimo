import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { localHashes } from '../server/updater.js';

// Gli hash calcolati devono coincidere con quelli di git, altrimenti l'auto-aggiornamento
// segnalerebbe sempre (o mai) una nuova versione.
test('hash delle cartelle uguali a git write-tree', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-hash-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const w = (f, c) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), c); };
  w('package.json', '{"name":"x"}\n');
  w('package-lock.json', '{}\n');
  w('server/index.js', 'console.log(1)\n');
  w('server/a-b.js', 'x\n');
  w('server/a/b.js', 'y\n');
  w('public/index.html', '<!doctype html>\n');
  w('public/js/pages/è.js', 'accento\n');
  fs.mkdirSync(path.join(dir, 'public/vuota'));

  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', '-A');
  const tree = git('write-tree');
  const expected = Object.fromEntries(git('ls-tree', tree).split('\n').map((l) => [l.split('\t')[1], l.split(/\s+/)[2]]));
  const local = localHashes(dir);
  for (const k of ['server', 'public', 'package.json', 'package-lock.json']) assert.equal(local[k], expected[k], k);
});
