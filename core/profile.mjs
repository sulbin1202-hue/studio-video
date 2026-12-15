// Hồ sơ chạy app: Stable (bản anh dùng hằng ngày) hoặc Dev (bản thử). Dev dùng thư mục cấu hình và dữ liệu riêng,
// tắt nút Cập nhật, để bản thử không bao giờ chạm dữ liệu, cache, log hay bản xuất của Stable.
import path from 'node:path';

export function profileOf({argv = process.argv, env = process.env} = {}) {
  if (argv.includes('--dev') || String(env.BIN_STUDIO_PROFILE || '').toLowerCase() === 'dev') return 'dev';
  return 'stable';
}

// appData: thư mục AppData của hệ điều hành. Stable giữ nguyên chỗ cũ (Electron tự đặt theo productName).
export function profilePaths(profile, {appData, userData}) {
  if (profile !== 'dev') return {userData, dataName: 'Bin Studio', update: true};
  return {userData: path.join(appData, 'Bin Studio Dev'), dataName: 'Bin Studio Dev', update: false};
}

// Dev không bao giờ được trỏ vào thư mục dữ liệu của Stable (kể cả khi ai đó sửa tay config của Dev).
// Trùng (hoặc nằm bên trong) thì trả về thư mục mặc định của Dev và lý do để ghi nhật ký.
export function guardDataDir(profile, dataDir, {stableDataDir, devDataDir, platform = process.platform}) {
  if (profile !== 'dev') return {dataDir, changed: false};
  const norm = (p) => {
    const x = path.resolve(String(p || '')).replace(/[\\/]+$/, '');
    return platform === 'win32' ? x.toLowerCase() : x;
  };
  const d = norm(dataDir);
  const s = norm(stableDataDir);
  const sep = platform === 'win32' ? '\\' : path.sep;
  if (d === s || d.startsWith(s + sep) || s.startsWith(d + sep)) return {dataDir: devDataDir, changed: true, reason: `Dev không được dùng thư mục dữ liệu của Stable (${dataDir}); chuyển về ${devDataDir}.`};
  return {dataDir, changed: false};
}
