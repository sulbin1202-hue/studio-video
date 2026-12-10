// Dự án video: mỗi dự án một thư mục <dữ liệu>/kenh/<kênh>/du-an/<id>/du-an.json.
import fs from 'node:fs';
import path from 'node:path';
import {readJson, writeJson, ensureDir} from './store.mjs';
import {slugify} from './channels.mjs';
import {parseVideoId} from './mau.mjs';

// Các bước anh thấy trên màn dự án (đúng luồng anh muốn).
export const STEPS = [
  {n: 1, key: 'y-tuong', label: 'Ý tưởng'},
  {n: 2, key: 'hop', label: 'Họp chọn phương án'},
  {n: 3, key: 'kich-ban', label: 'Kịch bản và bản nháp'},
  {n: 4, key: 'dung', label: 'Máy dựng'},
  {n: 5, key: 'duyet-video', label: 'Duyệt video'},
  {n: 6, key: 'dang', label: 'Đăng'},
];

const projDir = (dataDir, channelId, id) => path.join(dataDir, 'kenh', channelId, 'du-an', id);

export function createProject(dataDir, channelId, {idea, targetMin = 3, wantSurvey = false, mauUrl = ''}, {now = Date.now()} = {}) {
  const mid = mauUrl ? parseVideoId(mauUrl) : '';
  if (mauUrl && !mid) return {ok: false, errors: ['Link video mẫu không đúng. Anh dán link YouTube (video hoặc Shorts).']};
  const text = (String(idea || '').trim() || (mid ? `Làm lại từ video mẫu ${mid}` : '')).slice(0, 3000);
  if (!text) return {ok: false, errors: ['Anh ghi ý tưởng video trước nhé.']};
  const base = slugify(text.split(/\n/)[0]).slice(0, 50);
  let id = base;
  for (let k = 2; fs.existsSync(projDir(dataDir, channelId, id)); k++) id = `${base}-${k}`;
  const p = {
    version: 1,
    id,
    channelId,
    title: text.split(/\n/)[0].slice(0, 100),
    idea: text,
    targetMin: Number(targetMin) >= 1 && Number(targetMin) <= 15 ? Number(targetMin) : 3,
    wantSurvey: mid ? false : !!wantSurvey,
    mau: mid ? {url: `https://www.youtube.com/watch?v=${mid}`, id: mid} : null,
    step: 2,
    busy: '',
    error: '',
    survey: null,
    options: [],
    chosen: -1,
    script: null,
    scriptWarnings: [],
    approvedAt: 0,
    archived: false,
    posted: {},
    log: [{t: now, dept: 'Anh Bin', text: 'Tạo dự án: ' + text.slice(0, 200)}],
    createdAt: now,
    updatedAt: now,
  };
  ensureDir(projDir(dataDir, channelId, id));
  writeJson(path.join(projDir(dataDir, channelId, id), 'du-an.json'), p);
  return {ok: true, project: p};
}

export function getProject(dataDir, channelId, id) {
  if (!/^[a-z0-9-]{1,60}$/.test(String(id))) return null;
  return readJson(path.join(projDir(dataDir, channelId, id), 'du-an.json'), null);
}

export function saveProject(dataDir, p, {now = Date.now()} = {}) {
  const next = {...p, log: (p.log || []).slice(-200), updatedAt: now};
  writeJson(path.join(projDir(dataDir, p.channelId, p.id), 'du-an.json'), next);
  return next;
}

export function addLog(p, dept, text, now = Date.now()) {
  return {...p, log: [...(p.log || []), {t: now, dept, text: String(text).slice(0, 500)}]};
}

export function listProjects(dataDir, channelId) {
  const root = path.join(dataDir, 'kenh', channelId, 'du-an');
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root)
    .map((id) => readJson(path.join(root, id, 'du-an.json'), null))
    .filter(Boolean)
    .map(({id, title, step, busy, error, archived, updatedAt, approvedAt, mau}) => ({id, title, step, busy, error, archived, updatedAt, approvedAt, fromMau: !!mau}))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function projectPath(dataDir, p, file = '') {
  return path.join(projDir(dataDir, p.channelId, p.id), file);
}

// Hub đăng: ghi nhớ nền tảng nào anh đã đăng (và link bài nếu có). Chỉ nhận nền tảng đã biết.
export function markPosted(p, platform, {done = true, url = ''} = {}, {now = Date.now()} = {}) {
  if (!['youtube', 'facebook', 'instagram', 'threads', 'tiktok', 'x'].includes(platform)) return p;
  const u = /^https:\/\//i.test(String(url)) ? String(url).slice(0, 500) : '';
  const posted = {...(p.posted || {})};
  if (done) posted[platform] = {at: now, url: u};
  else delete posted[platform];
  return {...addLog(p, 'Anh Bin', `${done ? 'Đã đăng' : 'Bỏ dấu đã đăng'} trên ${platform}.`, now), posted};
}
