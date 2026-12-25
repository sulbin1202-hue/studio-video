// Dự án mới dùng studio.sqlite, dự án cũ giữ du-an.json đến khi sao chép.
import {database,workspace,readHead,record} from './workspace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {readJson, writeJson, ensureDir} from './store.mjs';
import {slugify} from './channels.mjs';
import {parseVideoId} from './mau.mjs';
import {migrateProject} from './nguon.mjs';
import {normalizeLength, settingsOf, lengthOf} from './settings.mjs';
import {crewOf, flowOf, nextOf} from './crew.mjs';
import {productionOf, sampleMode} from './production.mjs';

// Các bước anh thấy trên màn dự án (đúng luồng anh muốn).
// Như một app dựng video, đúng thứ tự anh Bin đặt: chọn source → đọc source → đánh dấu thứ tự → kịch bản khung →
// ý tưởng và lời → cắt đoạn → ghép timeline → sub → lồng tiếng → duyệt tổng → render → xuất.
// Bước nào tốn hạn mức Claude hay credit giọng chỉ chạy khi anh bấm nút và xác nhận ước tính.
export const STEPS = [
  {n: 1, key: 'du-an', label: 'Dự án mới', cost: ''},
  {n: 2, key: 'nguon', label: 'Chọn source', cost: ''},
  {n: 3, key: 'doc', label: 'Đọc source', cost: 'ai'},
  {n: 4, key: 'thu-tu', label: 'Đánh dấu thứ tự', cost: ''},
  {n: 5, key: 'khung', label: 'Lên kịch bản khung', cost: 'ai'},
  {n: 6, key: 'y-tuong', label: 'Ý tưởng và lời', cost: 'ai'},
  {n: 7, key: 'cat', label: 'Cắt đoạn', cost: ''},
  {n: 8, key: 'timeline', label: 'Timeline và preview', cost: ''},
  {n: 9, key: 'sub', label: 'Viết sub', cost: ''},
  {n: 10, key: 'giong', label: 'Lồng tiếng', cost: 'credit'},
  {n: 11, key: 'duyet', label: 'Duyệt tổng', cost: ''},
  {n: 12, key: 'render', label: 'Render', cost: 'may'},
  {n: 13, key: 'xuat', label: 'Xuất và đăng', cost: ''},
];

const projDir = (dataDir,channelId,id)=>{
  if(![channelId,id].every(x=>typeof x==='string'&&/^[a-z0-9-]{1,80}$/.test(x)))throw Error('Mã dự án không hợp lệ');
  return path.join(dataDir,'kenh',channelId,'du-an',id);
};

// length: {min, max} phút anh đặt (khóa). targetMin (một số) là cách gọi của bản cũ.
export function createProject(dataDir, channelId, {idea, length = null, targetMin, wantSurvey = false, mauUrl = ''}, {now = Date.now()} = {}) {
  const mid = mauUrl ? parseVideoId(mauUrl) : '';
  if (mauUrl && !mid) return {ok: false, errors: ['Link video mẫu không đúng. Anh dán link YouTube (video hoặc Shorts).']};
  const text = (String(idea || '').trim() || (mid ? `Làm lại từ video mẫu ${mid}` : '')).slice(0, 3000);
  if (!text) return {ok: false, errors: ['Anh ghi ý tưởng video trước nhé.']};
  const base = slugify(text.split(/\n/)[0]).slice(0, 50);
  let id = base;
  for (let k = 2; fs.existsSync(projDir(dataDir, channelId, id)); k++) id = `${base}-${k}`;
  const p = {
    version: 1,
    flow: 2,
    id,
    channelId,
    title: text.split(/\n/)[0].slice(0, 100),
    idea: text,
    settings: {length: normalizeLength(length || (targetMin !== undefined ? {min: targetMin, max: targetMin} : {}))},
    wantSurvey: mid ? false : !!wantSurvey,
    mau: mid ? {url: `https://www.youtube.com/watch?v=${mid}`, id: mid} : null,
    step: 2,
    nguon: {clips: [], confirmedAt: 0},
    read: null,
    marks: {order: [], seg: {}},
    orderAt: 0,
    scriptAt: 0,
    cutAt: 0,
    tl: null,
    subAt: 0,
    voice: null,
    reviewAt: 0,
    render: null,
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
    spend: [],
    log: [{t: now, dept: 'Anh Bin', text: 'Tạo dự án: ' + text.slice(0, 200)}],
    createdAt: now,
    updatedAt: now,
  };
  ensureDir(projDir(dataDir, channelId, id));
  return {ok:true,project:record(projDir(dataDir,channelId,id),p,true)};
}

export function getProject(dataDir, channelId, id) {
  if (!/^[a-z0-9-]{1,60}$/.test(String(id))) return null;
  const dir=projDir(dataDir,channelId,id);
  if(fs.existsSync(database(dir)))return workspace(dir,readHead);
  return upgrade(migrateProject(readJson(path.join(projDir(dataDir, channelId, id), 'du-an.json'), null)));
}

export function saveProject(dataDir, p, {now = Date.now()} = {}) {
  const next = {...p, log: (p.log || []).slice(-200), updatedAt: now};
  const dir=projDir(dataDir,p.channelId,p.id);
  if(p.ownerId||fs.existsSync(database(dir)))return record(dir,next);
  writeJson(path.join(dir, 'du-an.json'), next);
  return next;
}

export function addLog(p, dept, text, now = Date.now()) {
  return {...p, log: [...(p.log || []), {t: now, dept, text: String(text).slice(0, 500)}]};
}

// workOf(p): việc nền đang chạy của dự án {running, progress} (chỉ core/studio.mjs biết), để trang chủ thấy đúng ai đang làm.
export function listProjects(dataDir, channelId, workOf = () => ({})) {
  const root = path.join(dataDir, 'kenh', channelId, 'du-an');
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root)
    .map(id=>getProject(dataDir,channelId,id))
    .filter(Boolean)
    .map(migrateProject)
    .map(upgrade)
    .map((p) => {
      const crew = crewOf(p, workOf(p));
      const flow = flowOf(p, crew);
      const now = flow.find((f) => f.state === 'dang');
      return {id: p.id, stage: now?.label || '', next: nextOf(crew), crew, flow: flow.map((f) => ({role: f.role, label: f.label, state: f.state})), kind: sampleMode(p) ? (productionOf(p).aspect === '9:16' ? 'short' : 'ngang') : 'loi', cover: p.nguon?.clips?.find((c) => c.poster)?.key || '', title: p.title, step: p.step, busy: p.busy, error: p.error, archived: p.archived, updatedAt: p.updatedAt, approvedAt: p.approvedAt, fromMau: !!p.mau, length: lengthOf(p).label, rendered: !!p.render, posted: Object.keys(p.posted || {}).length > 0};
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// Dự án bản cũ (chỉ có targetMin): đổi sang settings.length một lần, giữ đúng số anh đã đặt.
export function upgrade(p) {
  if (!p || p.settings?.length) return p;
  const {targetMin, ...rest} = p;
  return {...rest, settings: {...(p.settings || {}), ...settingsOf(p)}, spend: p.spend || []};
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
