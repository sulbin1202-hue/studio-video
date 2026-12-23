// Chương trình dựng phim GIẢ cho test: đọc khoảng khung từ biến môi trường như chương trình thật.
// Mỗi lần chạy ghi một dòng vào nhat-ky.txt để test đếm đúng mảnh nào được dựng.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const ff = createRequire(process.env.PHIM_REPO + '/package.json')('ffmpeg-static');
const [a, b, out] = [Number(process.env.PHIM_TU), Number(process.env.PHIM_DEN), process.env.PHIM_RA];
fs.appendFileSync('nhat-ky.txt', `${a}-${b} ${process.env.MAY || ''}\n`);
if (process.env.HONG === '1') process.exit(3);
const n = b - a, y = process.env.MAY === 'mem' ? 40 : 100;
const scene = a < 20 ? '0x305070' : a < 40 ? '0x705030' : '0x307040';
const rgb = scene.match(/[0-9a-f]{2}/g).slice(-3).map((x) => parseInt(x, 16));
const frames = Buffer.alloc(180 * 320 * 3 * n);
for (let f = 0, o = 0; f < n; f++) {
  const x0 = (f * 4) % 140;
  for (let v = 0; v < 320; v++) for (let u = 0; u < 180; u++, o += 3) {
    const box = u >= x0 && u < x0 + 30 && v >= y && v < y + 30;
    const broken = process.env.VO === '1' && f % 6 === 3 && v < 160;
    const c = broken ? [200, 60, 200] : box ? [240, 220, 0] : rgb;
    frames[o] = c[0]; frames[o + 1] = c[1]; frames[o + 2] = c[2];
  }
}
const r = spawnSync(ff, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '180x320', '-r', '10', '-i', '-', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', out], {input: frames, stdio: ['pipe', 'inherit', 'inherit'], maxBuffer: 1 << 28});
fs.writeFileSync(out + '.json', JSON.stringify(Array.from({length: n}, (_, i) => [(a + i) / 10, 1, 'chay', [0, 0, 0], [1, 0, 0], [1, 1, 0], 0, 1, 1])));
process.exit(r.status);
