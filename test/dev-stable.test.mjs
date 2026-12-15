// P0A closeout 2.5 (R-P0A-C2.5): Dev và Stable không dùng chung trạng thái, dữ liệu, cache, bản xuất, log, cập nhật, file tạm.
// Test này chạy trên Linux: chứng minh LOGIC đường dẫn, KHÔNG chứng minh chạy đúng trên Windows (xem docs/WINDOWS_SMOKE_TEST.md).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {profilePaths, guardDataDir} from '../core/profile.mjs';
import {defaultDataDir} from '../core/config.mjs';

for (const platform of ['win32', 'linux']) {
  test(`C2.5-a (${platform}): mọi thư mục của Dev tách khỏi Stable`, () => {
    const P = platform === 'win32' ? path.win32 : path.posix;
    const appData = platform === 'win32' ? 'C:\\Users\\u\\AppData\\Roaming' : '/home/u/.config';
    const home = platform === 'win32' ? 'C:\\Users\\u' : '/home/u';
    const st = profilePaths('stable', {appData, userData: P.join(appData, 'Bin Studio')});
    const dv = profilePaths('dev', {appData, userData: P.join(appData, 'Bin Studio')});
    const dirs = (x) => {
      const data = defaultDataDir({platform, home, exists: () => false, name: x.dataName}).replace(/\//g, platform === 'win32' ? '\\' : '/');
      return {
        config: P.join(x.userData, 'config.json'), // cấu hình
        key: P.join(x.userData, 'khoa-api.bin'), // khóa API mã hóa
        chromium: x.userData, // cache Chromium, log, crash dump (Electron đặt trong userData)
        data, // dự án, trạng thái, cache đoạn render, bản xuất (xuat/), nhật ký hạn mức (he-thong/)
      };
    };
    const a = dirs(st);
    const b = dirs(dv);
    for (const k of Object.keys(a)) {
      assert.notEqual(a[k], b[k], `${k} trùng giữa Dev và Stable`);
      assert.ok(!b[k].toLowerCase().startsWith(a.data.toLowerCase() + (platform === 'win32' ? '\\' : '/')), `${k} của Dev nằm trong dữ liệu Stable`);
    }
    assert.equal(st.update, true);
    assert.equal(dv.update, false, 'Dev không bao giờ cập nhật');
  });
}

test('C2.5-b: config Dev sửa tay trỏ vào dữ liệu Stable → bị chặn, quay về thư mục Dev', () => {
  const o = {stableDataDir: 'C:\\Users\\u\\Documents\\Bin Studio', devDataDir: 'C:\\Users\\u\\Documents\\Bin Studio Dev', platform: 'win32'};
  // path.resolve trên Linux không hiểu ổ C:, dùng đường dẫn dạng posix cho phần so khớp.
  const L = {stableDataDir: '/h/Documents/Bin Studio', devDataDir: '/h/Documents/Bin Studio Dev', platform: 'linux'};
  assert.equal(guardDataDir('dev', '/h/Documents/Bin Studio', L).changed, true);
  assert.equal(guardDataDir('dev', '/h/Documents/Bin Studio/kenh', L).changed, true);
  assert.equal(guardDataDir('dev', '/h/Documents', L).changed, true, 'thư mục cha chứa Stable cũng không được');
  assert.equal(guardDataDir('dev', '/h/Documents/Bin Studio Dev', L).changed, false);
  assert.equal(guardDataDir('stable', '/h/Documents/Bin Studio', L).changed, false);
  void o;
});

test('C2.5-c: core không ghi file tạm ra thư mục tạm chung của hệ điều hành (mọi file tạm nằm trong thư mục dự án)', () => {
  const dir = new URL('../core/', import.meta.url);
  const hits = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).filter((f) => /os\.tmpdir|getPath\(['"]temp/.test(fs.readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(hits, []);
  const main = fs.readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /os\.tmpdir|getPath\(['"]temp/);
  assert.match(main, /guardDataDir\(PROFILE/);
});
