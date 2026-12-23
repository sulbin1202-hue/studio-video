// Cấu hình Worker Server. File server-config.json nằm trong thư mục cài (hoặc --config). Không chứa token/mật khẩu.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SERVER_VERSION = '0.9.0-h8.1';
export const DEFAULT_PORT = 47800;

export const DEFAULTS = Object.freeze({
  name: '',
  host: '127.0.0.1',
  port: DEFAULT_PORT,
  // Chỉ nhận kết nối từ máy này và mạng Tailscale (100.64.0.0/10, fd7a:115c:a1e0::/48). Thêm mạng VPN khác ở đây nếu anh cho phép.
  allowedNetworks: ['127.0.0.0/8', '::1/128', '100.64.0.0/10', 'fd7a:115c:a1e0::/48'],
  dataRoot: '',      // SSD: dự án đang làm, cache, model, log
  archiveRoot: '',   // HDD: video hoàn chỉnh, lưu trữ, backup (để trống = dùng dataRoot)
  ffmpegPath: '',
  assetQuotaBytes: 0, // giới hạn kho file laptop gửi lên; 0 = 300 GB. Luôn chừa thêm 5 GB trống trên ổ
  allowedInputRoots: [], // thư mục được phép đọc file đầu vào (ngoài dataRoot/archiveRoot)
});

export function loadServerConfig(file) {
  let saved = {};
  try { if (file && fs.existsSync(file)) saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    throw new Error('File cấu hình hỏng: ' + file + ' (' + e.message + ')');
  }
  const cfg = {...DEFAULTS, ...saved};
  if (!cfg.name) cfg.name = os.hostname();
  if (!cfg.dataRoot) cfg.dataRoot = path.join(os.homedir(), 'BinStudioServerData');
  if (!cfg.archiveRoot) cfg.archiveRoot = cfg.dataRoot;
  cfg.port = Number(cfg.port) || DEFAULT_PORT;
  return cfg;
}

// Không cho nghe trên mọi card mạng (0.0.0.0 / ::): tránh lộ server ra Internet hoặc mạng LAN lạ.
export function checkHost(host) {
  if (!host || host === '0.0.0.0' || host === '::' || host === '*') return 'Không được nghe trên mọi card mạng (0.0.0.0). Dùng 127.0.0.1 hoặc IP Tailscale (100.x.y.z).';
  return '';
}

export const FOLDERS = ['server', 'models', 'workflows', 'projects', 'characters', 'storyboards', 'scenes', 'audio', 'music', 'sfx', 'assets', 'renders', 'cache', 'logs'];
export const ARCHIVE_FOLDERS = ['exports', 'archives', 'backups'];

// Tạo cây thư mục BinStudio (chỉ tạo, không bao giờ xóa hay di chuyển dữ liệu có sẵn).
export function ensureLayout(cfg) {
  for (const f of FOLDERS) fs.mkdirSync(path.join(cfg.dataRoot, f), {recursive: true});
  for (const f of ARCHIVE_FOLDERS) fs.mkdirSync(path.join(cfg.archiveRoot, f), {recursive: true});
  return {data: cfg.dataRoot, archive: cfg.archiveRoot};
}
