#!/usr/bin/env node
// "claude" giả cho chạy thử app thật: đọc đề từ stdin, trả stream-json giống Claude Code (có structured_output).
import {fakeClaude} from '../test/gia-lap.mjs';
import fs from 'node:fs';

const args = process.argv.slice(2);
if (args[0] === 'auth' || args[0] === '--version') {
  process.stdout.write(args[0] === 'auth' ? JSON.stringify({loggedIn: true, authMethod: 'claude.ai'}) : '2.0.0 (Claude Code)\n');
  process.exit(0);
}
let prompt = '';
process.stdin.on('data', (d) => (prompt += d));
process.stdin.on('end', async () => {
  if (process.env.BS_GIA_LOG) fs.appendFileSync(process.env.BS_GIA_LOG, JSON.stringify({t: Date.now(), head: prompt.slice(0, 120)}) + '\n');
  // BS_GIA_CHO: giả lập thời gian Claude suy nghĩ (ms) để xem được trạng thái "đang làm".
  await new Promise((r) => setTimeout(r, Number(process.env.BS_GIA_CHO) || 0));
  const r = await fakeClaude()({prompt});
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  out({type: 'system', subtype: 'init', session_id: 'gia', model: 'gia', apiKeySource: 'none'});
  out({type: 'result', subtype: r.ok ? 'success' : 'error', is_error: !r.ok, result: r.text || '', session_id: 'gia', total_cost_usd: 0, duration_ms: 5, structured_output: r.structured || null});
});
