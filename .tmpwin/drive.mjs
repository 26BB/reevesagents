import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, delimiter } from 'node:path'
const root = process.cwd(), work = join(process.env.RUNNER_TEMP, 'w780'); mkdirSync(join(work, 'bin'), { recursive: true })
writeFileSync(join(work, 'bin', 'claude.cmd'), '@echo off\r\necho stub ready\r\nping -n 900 127.0.0.1 >nul\r\n')
const reg = join(work, 'reg'); const env = { ...process.env, REEVES_WIN_REGISTRY: reg }; const pk = Object.keys(env).find(k => k.toLowerCase() === 'path'); env[pk] = join(work, 'bin') + delimiter + env[pk]
const all = []; const say = (...a) => console.log('TRIAL', ...a); const sleep = ms => new Promise(r => setTimeout(r, ms))
async function server(name) {
  const p = spawn(process.execPath, [join(root, 'packages/reevesagents-win/dist/cli.js'), 'mcp'], { env, stdio: ['pipe', 'pipe', 'inherit'] }); all.push(p)
  let buf = '', id = 0; const wait = new Map()
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(l); wait.get(m.id)?.(m); wait.delete(m.id) } catch {} } })
  const rpc = (method, params) => new Promise((res, rej) => { const n = ++id; const t = setTimeout(() => rej(new Error(name + ' ' + method + ' timeout')), 40000); wait.set(n, m => { clearTimeout(t); res(m) }); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n') })
  const t0 = Date.now(); await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1' } }); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const call = async (n, a = {}) => { const t = Date.now(); const r = (await rpc('tools/call', { name: n, arguments: a })).result; const x = r.content[0].text; let v; try { v = JSON.parse(x) } catch { v = x } return { err: !!r.isError, v, ms: Date.now() - t } }
  return { name, p, call, start: Date.now() - t0 }
}
const has = async (s, id) => (await s.call('list')).v.some(r => r.id === id)
const hist = id => { const f = join(reg, 'history', 'runs', id + '.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).status : 'none' }
const die = async s => { s.p.kill('SIGKILL'); await new Promise(r => s.p.exitCode !== null || s.p.signalCode ? r() : s.p.once('exit', r)); await sleep(500) }
try {
  const a = await server('A'); const r1 = await a.call('spawn', { provider: 'cc' }); const r1b = await a.call('spawn', { provider: 'cc' })
  say('A start', a.start, 'ms | first spawn', r1.ms, 'ms | second spawn', r1b.ms, 'ms | owner', JSON.stringify({ pid: r1.v.run?.owner_pid, real: a.p.pid, started: r1.v.run?.owner_started_at }))
  const run = r1.v.run_id; await sleep(1500)
  const b = await server('B'); say('B start', b.start, 'ms | sees the run of A:', await has(b, run), '| history:', hist(run))
  const st = await b.call('stop', { run_id: run }); say('B stops it -> error', st.err, JSON.stringify(st.v).slice(0, 130))
  const sp = await b.call('spawn', { run_id: run, provider: 'cc' }); say('B spawns into it -> error', sp.err, JSON.stringify(sp.v).slice(0, 130))
  say('A still reads its agent:', JSON.stringify((await a.call('read', { agent_id: r1.v.agent_id })).v).slice(0, 60))
  const r2 = await b.call('spawn', { provider: 'cc' }); await die(a)
  const c = await server('C'); say('A killed, C starts', c.start, 'ms | run of A:', hist(run), '| run of B kept:', await has(c, r2.v.run_id))
  const own = await b.call('stop', { run_id: r2.v.run_id }); say('B stops its own run -> error', own.err, '| history:', hist(r2.v.run_id))
  const pidOf = n => Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process ${n} | Select-Object -First 1).Id`], { encoding: 'utf8' }).trim())
  for (const [label, pid] of [['own user process', process.pid], ['svchost', pidOf('svchost')], ['lsass', pidOf('lsass')]]) {
    const e = await server('E'); const r = await e.call('spawn', { provider: 'cc' }); await die(e)
    const f = join(reg, 'runs', r.v.run_id, 'run.json'); const j = JSON.parse(readFileSync(f, 'utf8')); j.owner_pid = pid; writeFileSync(f, JSON.stringify(j))
    const g = await server('G'); say('number reused by', label, '| G start', g.start, 'ms | history:', hist(r.v.run_id), '| still listed:', await has(g, r.v.run_id)); await die(g)
  }
} catch (e) { say('FAILED', e.stack) } finally { for (const p of all) p.kill('SIGKILL'); setTimeout(() => process.exit(0), 500) }
