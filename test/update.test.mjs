import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {gitCandidates, resolveGit, newer, checkUpdate, applyUpdate} from '../core/update.mjs';

const linked = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bsu-'));
  fs.mkdirSync(path.join(d, '.git'));
  return d;
};
const fake = (table) => async (args) => {
  const k = args.join(' ');
  for (const [re, r] of table) if (re.test(k)) return {code: 0, out: '', err: '', ...r};
  return {code: 0, out: '', err: ''};
};

test('so phiên bản', () => {
  assert.ok(newer('0.2.1', '0.2.0'));
  assert.ok(newer('0.10.0', '0.9.9'));
  assert.ok(!newer('0.2.0', '0.2.0'));
});

test('tìm git trên Windows', () => {
  const env = {ProgramFiles: 'C:\\Program Files'};
  assert.ok(gitCandidates({platform: 'win32', env})[0].endsWith(path.join('Git', 'cmd', 'git.exe')));
  assert.equal(resolveGit({platform: 'win32', env, exists: () => false}), 'git');
  assert.equal(resolveGit({platform: 'linux'}), 'git');
});

test('chưa nối kho thì báo rõ', async () => {
  const r = await checkUpdate({appDir: fs.mkdtempSync(path.join(os.tmpdir(), 'bsu-')), current: '0.2.0'});
  assert.equal(r.state, 'not-linked');
});

test('kiểm tra: có bản mới, đã mới nhất, cần đăng nhập, thiếu git, mất mạng', async () => {
  const appDir = linked();
  const base = [[/show origin/, {out: '{"version":"0.3.0"}'}], [/^rev-parse HEAD/, {out: 'aaa'}], [/rev-parse origin/, {out: 'bbb'}], [/^log/, {out: 'Thêm A\nSửa B'}]];
  const a = await checkUpdate({appDir, current: '0.2.0', run: fake(base)});
  assert.equal(a.state, 'available');
  assert.equal(a.latest, '0.3.0');
  assert.deepEqual(a.notes, ['Thêm A', 'Sửa B']);
  const same = await checkUpdate({appDir, current: '0.3.0', run: fake([[/show origin/, {out: '{"version":"0.3.0"}'}], [/rev-parse/, {out: 'x'}]])});
  assert.equal(same.state, 'latest');
  const login = await checkUpdate({appDir, current: '0.2.0', run: fake([[/^fetch/, {code: 128, err: "fatal: could not read Username: terminal prompts disabled"}]])});
  assert.equal(login.state, 'need-login');
  const nogit = await checkUpdate({appDir, current: '0.2.0', run: fake([[/^fetch/, {code: -1, err: 'Chưa cài Git.'}]])});
  assert.equal(nogit.state, 'no-git');
  const off = await checkUpdate({appDir, current: '0.2.0', run: fake([[/^fetch/, {code: 128, err: 'fatal: unable to access: Could not resolve host'}]])});
  assert.equal(off.state, 'offline');
});

test('cập nhật: chỉ cài lại thư viện khi package đổi', async () => {
  const appDir = linked();
  let npmRuns = 0;
  const runNpm = async () => (npmRuns++, {ok: true});
  let r = await applyUpdate({appDir, run: fake([[/^diff/, {out: 'ui/app.js\nmain.mjs'}]]), runNpm});
  assert.equal(r.ok, true);
  assert.equal(npmRuns, 0);
  r = await applyUpdate({appDir, run: fake([[/^diff/, {out: 'package-lock.json'}]]), runNpm});
  assert.equal(npmRuns, 1);
  r = await applyUpdate({appDir, run: fake([[/^reset/, {code: 1, err: 'boom'}]]), runNpm});
  assert.equal(r.ok, false);
  r = await applyUpdate({appDir, run: fake([[/^diff/, {out: 'package.json'}]]), runNpm: async () => ({ok: false, err: 'npm lỗi'})});
  assert.equal(r.ok, false);
  assert.match(r.text, /cài thư viện lỗi/);
});
