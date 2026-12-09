import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import vm from 'node:vm';
import {PassThrough} from 'node:stream';

import {defaultDataDir, loadConfig, normalizeConfig, saveConfig} from '../core/config.mjs';
import {slugify, validateChannel, saveChannel, listChannels, getChannel, channelBrief} from '../core/channels.mjs';
import {importLegacyStudio, findLegacyStudio} from '../core/migrate.mjs';
import {buildArgs, buildEnv, parseLine, detectLimit, runClaude, resolveClaudeBin, parseAuthStatus, quoteWin, friendlyError} from '../core/claude.mjs';
import {emptyLog, recordCall, summarize} from '../core/quota.mjs';
import {envHasKey, checkEngine, checkClaude} from '../core/checks.mjs';
import {systemPrompt, loadChat, appendChat} from '../core/assistant.mjs';
import {winConsoleCommand, encodePowerShell} from '../core/winconsole.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bs-'));

test('chỗ lưu dữ liệu: ưu tiên ổ D trên Windows', () => {
  assert.equal(defaultDataDir({platform: 'win32', home: 'C:\\Users\\a', exists: () => true}), 'D:\\Bin Studio');
  assert.equal(defaultDataDir({platform: 'linux', home: '/home/a', exists: () => false}), path.join('/home/a', 'Documents', 'Bin Studio'));
});

test('cấu hình: giá trị lạ bị đưa về mặc định', () => {
  const c = normalizeConfig({aiSource: 'hack', models: {chat: 'gpt', script: 'opus', scan: 'haiku'}, targetMinutes: 99});
  assert.equal(c.aiSource, 'plan');
  assert.equal(c.models.chat, 'sonnet');
  assert.equal(c.models.script, 'opus');
  assert.equal(c.targetMinutes, 3);
  const d = tmp();
  saveConfig(path.join(d, 'c.json'), {...c, aiSource: 'api'});
  assert.equal(loadConfig(path.join(d, 'c.json')).aiSource, 'api');
});

test('kênh: tạo, đặt id không dấu, không trùng, đọc lại có nội quy', () => {
  const d = tmp();
  assert.equal(slugify('Kênh Đồ Họa 3D!'), 'kenh-do-hoa-3d');
  const a = saveChannel(d, {name: 'Mẹo Laptop', rules: 'Không lộ kết quả sớm'}, {now: 1});
  const b = saveChannel(d, {name: 'Mẹo Laptop'}, {now: 2});
  assert.ok(a.ok && b.ok);
  assert.equal(a.channel.id, 'meo-laptop');
  assert.equal(b.channel.id, 'meo-laptop-2');
  assert.equal(getChannel(d, 'meo-laptop').rules, 'Không lộ kết quả sớm');
  assert.deepEqual(listChannels(d).map((c) => c.id), ['meo-laptop', 'meo-laptop-2']);
  const upd = saveChannel(d, {...a.channel, topic: 'Laptop'});
  assert.equal(upd.channel.id, 'meo-laptop');
  assert.equal(getChannel(d, 'meo-laptop').topic, 'Laptop');
});

test('kênh: báo lỗi khi thiếu tên hoặc nhịp nhạc ngược', () => {
  assert.deepEqual(validateChannel({name: ''}).errors, ['Kênh cần có tên.']);
  const r = validateChannel({name: 'A', music: {bpmMin: 140, bpmMax: 100}});
  assert.equal(r.errors.length, 1);
  assert.equal(validateChannel({name: 'A', subtitles: {wordsPerSecond: 99}}).channel.subtitles.wordsPerSecond, 3);
});

test('tóm tắt kênh cho AI không chứa đường dẫn máy', () => {
  const {channel} = validateChannel({name: 'K', topic: 'T', engineDir: 'C:\\bi-mat', logoDir: 'C:\\logo'});
  const s = channelBrief(channel);
  assert.match(s, /Kênh: K/);
  assert.doesNotMatch(s, /bi-mat|C:\\/);
});

function fakeLegacy() {
  const home = tmp();
  const dir = path.join(home, 'Downloads', 'memoryzone-studio', 'memoryzone-studio');
  fs.mkdirSync(path.join(dir, 'scripts'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'package.json'), '{}');
  fs.writeFileSync(path.join(dir, 'scripts', 'render.mjs'), '');
  fs.writeFileSync(path.join(dir, 'NOI-QUY.md'), '# Nội quy\n1. Hình khớp lời');
  return {home, dir};
}

test('chuyển studio cũ thành kênh MemoryZone, chạy lại không tạo trùng, không đụng file gốc', () => {
  const {home, dir} = fakeLegacy();
  const data = tmp();
  assert.equal(findLegacyStudio(home), dir);
  const r1 = importLegacyStudio(data, dir);
  assert.ok(r1.ok);
  assert.equal(r1.channel.id, 'memoryzone');
  assert.match(r1.channel.rules, /Hình khớp lời/);
  const r2 = importLegacyStudio(data, dir);
  assert.ok(r2.already);
  assert.equal(listChannels(data).length, 1);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['NOI-QUY.md', 'package.json', 'scripts']);
  assert.equal(importLegacyStudio(data, path.join(home, 'khong-co')).ok, false);
});

test('cầu nối AI: chế độ gói KHÔNG dùng --bare và xóa API key khỏi môi trường', () => {
  const args = buildArgs({aiSource: 'plan', model: 'sonnet'});
  assert.ok(!args.includes('--bare'));
  assert.deepEqual(args.slice(0, 4), ['-p', '--output-format', 'stream-json', '--verbose']);
  assert.ok(args.includes('dontAsk'));
  assert.equal(args[args.indexOf('--tools') + 1], 'Read,Glob,Grep,WebSearch,WebFetch');
  const env = buildEnv({ANTHROPIC_API_KEY: 'sk-x', ANTHROPIC_AUTH_TOKEN: 't', PATH: '/bin'}, {aiSource: 'plan'});
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
  assert.equal(env.ANTHROPIC_AUTH_TOKEN, undefined);
  assert.equal(env.PATH, '/bin');
});

test('cầu nối AI: chế độ API dùng --bare và cần khóa', () => {
  assert.ok(buildArgs({aiSource: 'api'}).includes('--bare'));
  assert.throws(() => buildEnv({}, {aiSource: 'api'}), /Chưa có API key/);
  assert.equal(buildEnv({}, {aiSource: 'api', apiKey: 'k'}).ANTHROPIC_API_KEY, 'k');
  const a = buildArgs({sessionId: 's1', systemFile: 'D:\\Bin Studio\\x.md', jsonSchema: {type: 'object'}});
  assert.equal(a[a.indexOf('--resume') + 1], 's1');
  assert.equal(a[a.indexOf('--append-system-prompt-file') + 1], 'D:\\Bin Studio\\x.md');
  assert.equal(a[a.indexOf('--json-schema') + 1], '{"type":"object"}');
});

test('đọc sự kiện stream-json', () => {
  assert.deepEqual(parseLine('{"type":"system","subtype":"init","session_id":"s","model":"m","apiKeySource":"none"}'), {kind: 'init', sessionId: 's', model: 'm', apiKeySource: 'none'});
  const a = parseLine(JSON.stringify({type: 'assistant', message: {content: [{type: 'text', text: 'Chào'}, {type: 'tool_use', name: 'Read'}]}}));
  assert.deepEqual(a, {kind: 'assistant', text: 'Chào', tools: ['Read']});
  assert.equal(parseLine(JSON.stringify({type: 'assistant', parent_tool_use_id: 'x', message: {content: [{type: 'text', text: 'sub'}]}})), null);
  const r = parseLine(JSON.stringify({type: 'result', subtype: 'success', is_error: false, result: 'OK', session_id: 's', total_cost_usd: 0.01}));
  assert.equal(r.ok, true);
  assert.equal(r.text, 'OK');
  assert.equal(parseLine('không phải json'), null);
});

test('nhận ra khi gói hết hạn mức', () => {
  assert.deepEqual(detectLimit('Claude AI usage limit reached|1796700000'), {hit: true, resetAt: 1796700000000, resetText: ''});
  assert.equal(detectLimit("You've hit your limit · resets 7pm (Asia/Bangkok)").resetText, '7pm (Asia/Bangkok)');
  assert.equal(detectLimit('Lỗi mạng').hit, false);
  const r = parseLine(JSON.stringify({type: 'result', subtype: 'success', is_error: true, result: '5-hour limit reached ∙ resets 3pm'}));
  assert.equal(r.ok, false);
  assert.equal(r.limit.hit, true);
});

function fakeSpawn(lines, {code = 0, capture = {}} = {}) {
  return (bin, args, opts) => {
    capture.bin = bin;
    capture.args = args;
    capture.opts = opts;
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    let input = '';
    child.stdin.on('data', (d) => (input += d));
    child.stdin.on('finish', () => {
      capture.stdin = input;
      setImmediate(() => {
        child.stdout.end(lines.join('\n') + '\n');
        child.stdout.on('end', () => child.emit('close', code));
      });
    });
    child.kill = () => child.emit('close', 143);
    return child;
  };
}

test('chạy một lượt AI (giả lập, không tốn hạn mức thật)', async () => {
  const cap = {};
  const events = [];
  const lines = [
    '{"type":"system","subtype":"init","session_id":"abc","model":"claude-sonnet","apiKeySource":"none"}',
    JSON.stringify({type: 'assistant', message: {content: [{type: 'text', text: 'Xin chào anh'}]}}),
    JSON.stringify({type: 'result', subtype: 'success', is_error: false, result: 'Xin chào anh', session_id: 'abc', total_cost_usd: 0.02}),
  ];
  const run = runClaude({bin: 'claude', cwd: '.', prompt: 'chào "em" & bạn', env: {}, args: ['-p'], onEvent: (e) => events.push(e.kind), spawn: fakeSpawn(lines, {capture: cap})});
  const res = await run.done;
  assert.equal(res.ok, true);
  assert.equal(res.sessionId, 'abc');
  assert.equal(res.init.apiKeySource, 'none');
  assert.deepEqual(events, ['init', 'assistant', 'result']);
  assert.equal(cap.stdin, 'chào "em" & bạn');
  assert.equal(cap.opts.shell, false);
});

test('chạy claude.cmd trên Windows: dùng shell và đặt ngoặc cho đối số có dấu cách', async () => {
  const cap = {};
  const lines = [JSON.stringify({type: 'result', subtype: 'success', is_error: false, result: 'ok'})];
  await runClaude({bin: 'C:\\Users\\A B\\npm\\claude.cmd', cwd: '.', prompt: 'x', env: {}, args: ['--append-system-prompt-file', 'D:\\Bin Studio\\a.md'], spawn: fakeSpawn(lines, {capture: cap})}).done;
  assert.equal(cap.opts.shell, true);
  assert.equal(cap.bin, '"C:\\Users\\A B\\npm\\claude.cmd"');
  assert.deepEqual(cap.args, ['--append-system-prompt-file', '"D:\\Bin Studio\\a.md"']);
  assert.equal(quoteWin('a"b c'), '"a""b c"');
});

test('lỗi khi Claude Code dừng mà không có kết quả', async () => {
  const res = await runClaude({bin: 'claude', cwd: '.', prompt: 'x', env: {}, args: [], spawn: fakeSpawn([], {code: 1})}).done;
  assert.equal(res.ok, false);
  assert.match(res.text, /dừng bất thường/);
});

test('tìm chương trình claude trên Windows', () => {
  const env = {USERPROFILE: 'C:\\Users\\LENOVO', APPDATA: 'C:\\Users\\LENOVO\\AppData\\Roaming'};
  assert.equal(resolveClaudeBin({platform: 'win32', env, exists: (p) => p.endsWith('claude.cmd')}), 'C:\\Users\\LENOVO\\AppData\\Roaming\\npm\\claude.cmd');
  assert.equal(resolveClaudeBin({platform: 'win32', env, exists: () => false}), 'claude');
});

test('đọc trạng thái đăng nhập', () => {
  assert.deepEqual(parseAuthStatus('{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"pro"}'), {loggedIn: true, authMethod: 'claude.ai', subscription: 'pro'});
  assert.equal(parseAuthStatus('rác').loggedIn, false);
});

test('kiểm tra Claude: đăng nhập bằng API key không được tính là đã dùng gói', async () => {
  const runSimple = async ({args}) => (args[0] === '--version' ? {code: 0, out: '2.1.339 (Claude Code)'} : {code: 0, out: '{"loggedIn":true,"authMethod":"api_key"}'});
  const items = await checkClaude({bin: 'claude', env: {}, runSimple});
  assert.equal(items[1].ok, false);
  assert.equal(items[1].fix, 'login-claude');
  const missing = await checkClaude({bin: 'claude', env: {}, runSimple: async () => ({code: -1, out: '', err: 'not-found'})});
  assert.equal(missing[0].fix, 'install-claude');
});

test('kiểm tra khóa trong .env mà không lộ giá trị', () => {
  assert.equal(envHasKey('ELEVENLABS_API_KEY=abc\n', 'ELEVENLABS_API_KEY'), true);
  assert.equal(envHasKey('ELEVENLABS_API_KEY=\n', 'ELEVENLABS_API_KEY'), false);
  assert.equal(envHasKey('', 'ELEVENLABS_API_KEY'), false);
  const {dir} = fakeLegacy();
  fs.writeFileSync(path.join(dir, '.env'), 'ELEVENLABS_API_KEY=bi-mat-123');
  const items = checkEngine(dir);
  assert.ok(!JSON.stringify(items).includes('bi-mat-123'));
  assert.equal(items.find((i) => i.id === 'elevenlabs').ok, true);
  assert.equal(checkEngine('').length, 1);
});

test('đồng hồ hạn mức: đếm lượt, khóa khi hết, mở khi qua giờ reset', () => {
  const now = Date.UTC(2026, 11, 8, 10);
  let log = emptyLog();
  log = recordCall(log, {now: now - 8 * 24 * 3600e3});
  log = recordCall(log, {now: now - 3600e3});
  log = recordCall(log, {now, ok: false, limit: {hit: true, resetAt: now + 2 * 3600e3, resetText: '7pm'}});
  const s = summarize(log, now);
  assert.equal(s.week, 2);
  assert.equal(s.last5h, 2);
  assert.equal(s.blockedUntil, now + 2 * 3600e3);
  assert.equal(summarize(log, now + 3 * 3600e3).blockedUntil, 0);
  const unknown = recordCall(emptyLog(), {now, ok: false, limit: {hit: true}});
  assert.equal(summarize(unknown, now).blockedUntil, now + 5 * 3600e3);
  assert.equal(recordCall(unknown, {now: now + 1}).limit, null);
});

test('lời dặn hệ thống của trợ lý có hồ sơ kênh, nội quy, và cấm việc tốn tiền', () => {
  const {channel} = validateChannel({name: 'MemoryZone', topic: 'Công nghệ'});
  const s = systemPrompt({channel: {...channel, rules: 'Không lộ kết quả sớm'}, globalRules: 'Không lặp cảnh'});
  assert.match(s, /Kênh: MemoryZone/);
  assert.match(s, /Không lộ kết quả sớm/);
  assert.match(s, /Không lặp cảnh/);
  assert.match(s, /không đăng YouTube/);
});

test('lịch sử chat theo kênh, giữ tối đa 200 tin', () => {
  const d = tmp();
  let chat = loadChat(d, 'k');
  for (let i = 0; i < 205; i++) chat = appendChat(d, 'k', chat, {role: 'user', text: String(i), t: i});
  assert.equal(loadChat(d, 'k').messages.length, 200);
  assert.equal(loadChat(d, 'k').messages[0].text, '5');
});

test('hiển thị Markdown an toàn (không chạy mã lạ)', () => {
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(new URL('../ui/md.js', import.meta.url), 'utf8'), ctx);
  const {mdToHtml} = ctx;
  assert.equal(mdToHtml('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  assert.equal(mdToHtml('**Đậm**\n- a\n- b'), '<p><b>Đậm</b></p><ul><li>a</li><li>b</li></ul>');
  assert.equal(mdToHtml('[x](javascript:alert(1))'), '<p>[x](javascript:alert(1))</p>');
});

test('lỗi tiếng Anh được đổi sang tiếng Việt dễ hiểu', () => {
  assert.match(friendlyError("Authentication error · Claude Code isn't signed in"), /chưa đăng nhập/);
  assert.match(friendlyError('fetch failed ENOTFOUND api.anthropic.com'), /mạng/);
  assert.equal(friendlyError('Lỗi lạ'), 'Lỗi lạ');
});

test('mở cửa sổ PowerShell thấy được, lệnh mã hóa không vướng dấu ngoặc', () => {
  const cmd = winConsoleCommand('Write-Host "Xin chào"; irm https://claude.ai/install.ps1 | iex');
  assert.match(cmd, /^start "Bin Studio" powershell\.exe -NoExit .* -EncodedCommand [A-Za-z0-9+\/=]+$/);
  assert.ok(!cmd.includes('|'));
  assert.equal(Buffer.from(encodePowerShell('a "b" ạ'), 'base64').toString('utf16le'), 'a "b" ạ');
});
