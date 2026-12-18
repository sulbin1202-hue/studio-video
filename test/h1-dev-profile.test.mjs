// H1-01 (QA01 / R-H0-01): hồ sơ Dev không được tạo thư mục userData của Stable.
// Electron tạo thư mục ngay khi gọi app.getPath('userData'); trong Dev lần gọi đầu phải nằm SAU app.setPath.
// Test tĩnh này chỉ chứng minh thứ tự gọi trong main.mjs; bằng chứng chạy thật: e2e/smoke-dev.mjs (Linux) + kiểm tra Windows của Codex.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {profilePaths} from '../core/profile.mjs';

test('H1-01: main.mjs không gọi getPath(userData) cho Dev trước setPath', () => {
  const src = fs.readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  const setAt = src.indexOf("app.setPath('userData'");
  assert.ok(setAt > 0, 'phải có app.setPath userData cho Dev');
  const before = src.slice(0, setAt);
  const calls = [...before.matchAll(/app\.getPath\('userData'\)/g)];
  for (const c of calls) {
    const line = before.slice(before.lastIndexOf('\n', c.index) + 1, before.indexOf('\n', c.index));
    if (line.trim().startsWith('//')) continue;
    assert.match(line, /PROFILE === 'dev' \? '' : app\.getPath\('userData'\)/, `gọi getPath userData vô điều kiện trước setPath: ${line.trim()}`);
  }
});

test('H1-01: profilePaths Dev không cần userData của Stable', () => {
  const p = profilePaths('dev', {appData: '/h/.config', userData: ''});
  assert.equal(p.userData, path.join('/h/.config', 'Bin Studio Dev')); // path.join: Windows dùng \\
  assert.equal(p.update, false);
});
