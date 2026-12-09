import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseYoutubeChannel, accountUrl, buildPostText, cleanPlatforms} from '../core/platforms.mjs';
import {validateChannel, saveChannel, getChannel, listChannels} from '../core/channels.mjs';
import {createProject, markPosted} from '../core/projects.mjs';

const UC = 'UCabcdefghijklmnopqrstuv';

test('hiểu địa chỉ kênh YouTube', () => {
  assert.equal(parseYoutubeChannel(`https://studio.youtube.com/channel/${UC}/videos/upload`).channelId, UC);
  assert.equal(parseYoutubeChannel(`https://www.youtube.com/channel/${UC}`).studioUrl, `https://studio.youtube.com/channel/${UC}`);
  assert.equal(parseYoutubeChannel(UC).channelId, UC);
  assert.equal(parseYoutubeChannel('https://www.youtube.com/@binstudio').handle, '@binstudio');
  assert.equal(parseYoutubeChannel('@bin.studio').handle, '@bin.studio');
  assert.equal(parseYoutubeChannel('https://evil.com/channel/' + UC), null);
  assert.equal(parseYoutubeChannel('xyz'), null);
  assert.equal(parseYoutubeChannel(''), null);
});

test('kênh: địa chỉ sai bị báo, địa chỉ đúng được nhớ, kênh cũ được bù trường mới', () => {
  assert.ok(validateChannel({name: 'a', youtube: {url: 'linh tinh'}}).errors.some((e) => /YouTube/.test(e)));
  const ok = validateChannel({name: 'a', youtube: {url: `https://studio.youtube.com/channel/${UC}`}, platforms: {tiktok: {enabled: true, account: '@abc'}, hack: {enabled: true}}});
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.channel.youtube.channelId, UC);
  assert.equal(ok.channel.youtube.connected, true);
  assert.equal(ok.channel.platforms.tiktok.enabled, true);
  assert.equal(ok.channel.platforms.hack, undefined);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bsp-'));
  fs.mkdirSync(path.join(d, 'kenh', 'cu'), {recursive: true});
  fs.writeFileSync(path.join(d, 'kenh', 'cu', 'kenh.json'), JSON.stringify({id: 'cu', name: 'Cũ', createdAt: 1, youtube: {connected: true}, subtitles: {wordsPerShow: 1, wordsPerSecond: 3}, music: {}}));
  const c = listChannels(d)[0];
  assert.equal(c.platforms.facebook.enabled, false);
  assert.equal(c.youtube.url, '');
  assert.equal(getChannel(d, 'cu').platforms.x.account, '');
  const r = saveChannel(d, ok.channel);
  assert.equal(getChannel(d, r.channel.id).youtube.channelId, UC);
});

test('link tài khoản: chỉ https hoặc @tên hợp lệ', () => {
  assert.equal(accountUrl('tiktok', '@abc'), 'https://www.tiktok.com/@abc');
  assert.equal(accountUrl('facebook', 'https://facebook.com/x'), 'https://facebook.com/x');
  assert.equal(accountUrl('facebook', 'javascript:alert(1)'), '');
  assert.equal(accountUrl('x', ''), '');
});

test('soạn chữ đăng theo giới hạn từng nền tảng', () => {
  const script = {title: 'Vệ sinh laptop tại nhà', description: 'Đoạn một '.repeat(100) + '\n\nĐoạn hai', tags: ['laptop'], hashtags: ['#a', '#b', '#c', '#d', '#e', '#f', '#g'], pinned_comment: 'Hỏi gì cứ bình luận'};
  const x = buildPostText('x', script, {link: 'https://youtu.be/abc'});
  assert.ok(x.body.length <= 280);
  assert.match(x.body, /youtu\.be\/abc/);
  assert.ok(buildPostText('threads', script).body.length <= 500);
  const ig = buildPostText('instagram', script);
  assert.ok(ig.body.length <= 2200);
  assert.equal(ig.body.match(/#/g).length, 5);
  const yt = buildPostText('youtube', script);
  assert.equal(yt.title, script.title);
  assert.match(yt.extra, /Hỏi gì cứ bình luận/);
  assert.equal(buildPostText('myspace', script), null);
  assert.deepEqual(Object.keys(cleanPlatforms({})), ['facebook', 'instagram', 'threads', 'tiktok', 'x']);
});

test('đánh dấu đã đăng', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bsp-'));
  let p = createProject(d, 'k', {idea: 'abc'}).project;
  p = markPosted(p, 'facebook', {url: 'https://fb.com/p/1'}, {now: 5});
  assert.equal(p.posted.facebook.url, 'https://fb.com/p/1');
  p = markPosted(p, 'tiktok', {url: 'javascript:x'});
  assert.equal(p.posted.tiktok.url, '');
  p = markPosted(p, 'myspace', {});
  assert.equal(p.posted.myspace, undefined);
  p = markPosted(p, 'facebook', {done: false});
  assert.equal(p.posted.facebook, undefined);
});
