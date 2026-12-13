// Cấu hình chung của Bin Studio (nằm trong thư mục dữ liệu riêng của app trên máy).
import fs from 'node:fs';
import path from 'node:path';
import {readJson, writeJson} from './store.mjs';
import {normalizeLength} from './settings.mjs';

export const AI_SOURCES = ['plan', 'api'];
export const MODEL_CHOICES = ['haiku', 'sonnet', 'opus'];

export const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  dataDir: '',
  aiSource: 'plan',
  models: {chat: 'sonnet', script: 'sonnet', scan: 'haiku'},
  legacyStudioDir: '',
  activeChannel: '',
  targetMinutes: 3,
  lengthMin: 3,
  lengthMax: 5,
});

// Chỗ để dữ liệu: ưu tiên ổ D (dễ sao lưu, không đầy ổ C), không có thì Documents.
export function defaultDataDir({platform = process.platform, home, exists = fs.existsSync, name = 'Bin Studio'} = {}) {
  if (platform === 'win32' && exists('D:\\')) return 'D:\\' + name;
  return path.join(home, 'Documents', name);
}

export function loadConfig(file, defaults = {}) {
  const saved = readJson(file, {});
  return normalizeConfig({...DEFAULT_CONFIG, ...defaults, ...saved, models: {...DEFAULT_CONFIG.models, ...(saved.models || {})}});
}

export function normalizeConfig(cfg) {
  const out = {...cfg, models: {...cfg.models}};
  if (!AI_SOURCES.includes(out.aiSource)) out.aiSource = 'plan';
  for (const k of Object.keys(DEFAULT_CONFIG.models)) {
    if (!MODEL_CHOICES.includes(out.models[k])) out.models[k] = DEFAULT_CONFIG.models[k];
  }
  const m = Number(out.targetMinutes);
  out.targetMinutes = Number.isFinite(m) && m >= 1 && m <= 15 ? m : DEFAULT_CONFIG.targetMinutes;
  // Khoảng độ dài mặc định cho dự án mới (anh sửa ở Cài đặt). Mỗi dự án vẫn sửa riêng được.
  const L = normalizeLength({min: out.lengthMin, max: out.lengthMax}, {min: DEFAULT_CONFIG.lengthMin, max: DEFAULT_CONFIG.lengthMax});
  out.lengthMin = L.min;
  out.lengthMax = L.max;
  return out;
}

export function saveConfig(file, cfg) {
  return writeJson(file, normalizeConfig(cfg));
}
