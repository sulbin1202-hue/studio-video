export const scopedData = (paths,cfg,root) => paths.update ? cfg : {...cfg,dataDir:root};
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
