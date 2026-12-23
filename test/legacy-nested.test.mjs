// Máy mới: bộ dựng chép vào D:\Bin Studio\memoryzone-studio\memoryzone-studio (2 cấp lồng nhau).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {importLegacyStudio, findLegacyStudio, resolveLegacyStudio} from '../core/migrate.mjs';
import {listChannels} from '../core/channels.mjs';

function layout() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-legacy-'));
  const data = path.join(root, 'Bin Studio');
  const outer = path.join(data, 'memoryzone-studio');
  const inner = path.join(outer, 'memoryzone-studio');
  fs.mkdirSync(path.join(inner, 'scripts'), {recursive: true});
  fs.writeFileSync(path.join(inner, 'package.json'), '{}');
  fs.writeFileSync(path.join(inner, 'scripts', 'render.mjs'), '');
  return {root, data, outer, inner, home: path.join(root, 'home')};
}

test('chọn thư mục NGOÀI (memoryzone-studio) vẫn nhận đúng bộ dựng bên trong', () => {
  const L = layout();
  const r = importLegacyStudio(L.data, L.outer);
  assert.equal(r.ok, true, String(r.errors));
  assert.equal(r.channel.engineDir, L.inner, 'kênh phải trỏ vào thư mục có scripts/render.mjs');
  assert.equal(resolveLegacyStudio(L.data), L.inner);
});

test('lần chạy đầu tự tìm bộ dựng nằm trong thư mục dữ liệu', () => {
  const L = layout();
  assert.equal(findLegacyStudio(L.home, '', L.data), L.inner);
  assert.equal(findLegacyStudio(L.home, ''), '', 'không có dataDir thì không đoán bừa');
});

test('thư mục sai: báo rõ thiếu gì, không tạo kênh, không tạo file', () => {
  const L = layout();
  const bad = path.join(L.root, 'khac');
  fs.mkdirSync(bad);
  const r = importLegacyStudio(L.data, bad);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /thiếu package\.json, scripts.render\.mjs/);
  assert.deepEqual(fs.readdirSync(bad), []);
  assert.equal(listChannels(L.data).length, 0);
});
