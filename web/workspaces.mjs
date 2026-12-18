import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initWorkspace, openWorkspace } from '../src/store.mjs';
import { members, sampleProjects, seedSample } from './fixtures.mjs';

export const uid = () => randomUUID();
export const now = () => new Date().toISOString();
const chinaDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});
export function today(date = new Date()) {
  const { year, month, day } = Object.fromEntries(chinaDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${year}-${month}-${day}`;
}
export const hash = (value) => createHash('sha256').update(value).digest('hex');
export const secret = () => randomBytes(32).toString('base64url');
export function fail(status, message) { throw Object.assign(new Error(message), { status }); }

export function field(value, label, max = 180) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    fail(400, `请填写${label}（最多 ${max} 字）。`);
  }
  return value.trim();
}

export function nameField(value, label) {
  const name = field(value, label, 80);
  // These names are also used as individual path components and Git scope keys.
  if (/[\\/:\x00-\x1f\x7f]/u.test(name) || ['.', '..', 'global', '.git', 'null', '~'].includes(name) || name.startsWith('.')) {
    fail(400, `${label}含有不能使用的字符。`);
  }
  return name;
}

export function dateField(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) fail(400, '请选择有效的日期。');
  return value;
}

function journal(root) {
  const db = new DatabaseSync(path.join(root, 'logs', 'web.sqlite'));
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS records (type TEXT, id TEXT, data TEXT NOT NULL, PRIMARY KEY(type, id));
    CREATE TABLE IF NOT EXISTS requests (member TEXT, kind TEXT, key TEXT, data TEXT NOT NULL, PRIMARY KEY(member,kind,key));
    CREATE TABLE IF NOT EXISTS job_events (job_id TEXT NOT NULL, seq INTEGER NOT NULL, event TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(job_id, seq));
  `);
  const put = db.prepare('INSERT INTO records VALUES (?, ?, ?) ON CONFLICT(type,id) DO UPDATE SET data=excluded.data');
  const get = db.prepare('SELECT data FROM records WHERE type=? AND id=?');
  const all = db.prepare('SELECT data FROM records WHERE type=? ORDER BY rowid');
  const turns = db.prepare("SELECT data FROM records WHERE type='turn' AND data->>'sessionId'=? ORDER BY rowid");
  const latestComparison = db.prepare("SELECT data FROM records WHERE type='comparison' AND data->>'userId'=? AND data->>'changeId' IS ? ORDER BY rowid DESC LIMIT 1");
  const request = db.prepare('SELECT data FROM requests WHERE member=? AND kind=? AND key=?');
  const remember = db.prepare('INSERT OR REPLACE INTO requests VALUES (?,?,?,?)');
  const putJobEvent = db.prepare('INSERT OR REPLACE INTO job_events VALUES (?,?,?,?)');
  const getJobEvents = db.prepare('SELECT seq, event, data FROM job_events WHERE job_id=? AND seq>? ORDER BY seq');
  const getMaxSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS max_seq FROM job_events');
  return {
    get: (type, id) => JSON.parse(get.get(type, id)?.data ?? 'null'),
    all: (type) => all.all(type).map((row) => JSON.parse(row.data)),
    turns: (sessionId) => turns.all(sessionId).map((row) => JSON.parse(row.data)),
    latestComparison: (userId, changeId) => JSON.parse(latestComparison.get(userId, changeId)?.data ?? 'null'),
    put(type, obj) { put.run(type, obj.id, JSON.stringify(obj)); return obj; },
    recalled: (member, kind, key) => key ? JSON.parse(request.get(member, kind, key)?.data ?? 'null') : null,
    remember(member, kind, key, result) {
      if (key) remember.run(member, kind, key, JSON.stringify(result));
      return result;
    },
    maxEventSeq: () => Number(getMaxSeq.get()?.max_seq ?? 0),
    appendJobEvent(jobId, seq, event, data) {
      putJobEvent.run(jobId, seq, event, JSON.stringify(data));
    },
    listJobEvents: (jobId, afterSeq = 0) => getJobEvents.all(jobId, afterSeq).map((row) => ({
      seq: row.seq,
      event: row.event,
      data: JSON.parse(row.data),
    })),
    transaction(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const result = fn(); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close: () => db.close(),
  };
}

export function workspaceCatalog(directory) {
  fs.mkdirSync(directory, { recursive: true });
  // Git checkouts are shared by every request. SQLite releases this lock on exit,
  // including a crash, before another server can recover unfinished operations.
  const lock = new DatabaseSync(path.join(directory, 'writer.sqlite'));
  try { lock.exec('BEGIN EXCLUSIVE'); }
  catch (error) {
    lock.close();
    throw new Error('已有服务正在使用此工作区目录。', { cause: error });
  }
  const registry = new DatabaseSync(path.join(directory, 'spaces.sqlite'));
  registry.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS spaces (id TEXT PRIMARY KEY, name TEXT, template TEXT);
    CREATE TABLE IF NOT EXISTS access (visitor TEXT, space TEXT, member TEXT, PRIMARY KEY(visitor,space,member));
    CREATE TABLE IF NOT EXISTS invitations (token TEXT PRIMARY KEY, space TEXT, member TEXT, consumed_by TEXT);
  `);
  const cache = new Map();
  const queues = new Map();

  function open(id) {
    if (cache.has(id)) return cache.get(id);
    const info = registry.prepare('SELECT * FROM spaces WHERE id=?').get(id);
    if (!info) fail(404, '工作区不存在。');
    const root = path.join(directory, id);
    const ws = { ...info, store: openWorkspace(root), log: journal(root) };
    cache.set(id, ws);
    return ws;
  }
  const grant = registry.prepare('INSERT OR IGNORE INTO access VALUES (?,?,?)');
  return {
    open,
    ids: () => registry.prepare('SELECT id FROM spaces').all().map((row) => row.id),
    list: (visitor) => registry.prepare('SELECT DISTINCT id,name FROM spaces JOIN access ON space=id WHERE visitor=? ORDER BY spaces.rowid').all(visitor),
    create(visitor, { name, template }) {
      if (!['sample', 'blank'].includes(template)) fail(400, '请选择示例或空白工作区。');
      const id = uid();
      const root = path.join(directory, id);
      const store = initWorkspace(root);
      if (template === 'sample') seedSample(store);
      registry.exec('BEGIN IMMEDIATE');
      try {
        registry.prepare('INSERT INTO spaces VALUES (?,?,?)').run(id, name, template);
        for (const m of members) grant.run(visitor, id, m.id);
        const ws = open(id);
        const projects = template === 'sample' ? sampleProjects : ['我的项目'];
        for (const project of projects) {
          ws.log.put('project', { id: project, name: project, visibility: 'team' });
        }
        registry.exec('COMMIT');
        return ws;
      } catch (error) { registry.exec('ROLLBACK'); throw error; }
    },
    identities(visitor, id) {
      const grants = registry.prepare('SELECT member FROM access WHERE visitor=? AND space=?').all(visitor, id);
      if (!grants.length) fail(403, '你没有加入这个工作区。');
      const simulated = grants.length > 1;
      return members.filter((m) => grants.some((g) => g.member === m.id)).map((m) => ({ ...m, simulated }));
    },
    invite(space, member) {
      const token = secret();
      registry.prepare('INSERT INTO invitations VALUES (?,?,?,NULL)').run(hash(token), space, member);
      return token;
    },
    join(visitor, token) {
      const invitation = registry.prepare('SELECT * FROM invitations WHERE token=?').get(hash(token));
      if (!invitation || (invitation.consumed_by && invitation.consumed_by !== visitor)) fail(403, '邀请已使用或无效。');
      registry.exec('BEGIN IMMEDIATE');
      try {
        grant.run(visitor, invitation.space, invitation.member);
        registry.prepare('UPDATE invitations SET consumed_by=? WHERE token=?').run(visitor, invitation.token);
        registry.exec('COMMIT');
      } catch (error) { registry.exec('ROLLBACK'); throw error; }
      return { id: invitation.space, memberId: invitation.member };
    },
    enqueue(id, fn) {
      const previous = queues.get(id) ?? Promise.resolve();
      const task = previous.catch(() => {}).then(fn);
      queues.set(id, task);
      const release = () => { if (queues.get(id) === task) queues.delete(id); };
      task.then(release, release);
      return task;
    },
    async close() {
      await Promise.allSettled(queues.values());
      for (const ws of cache.values()) ws.log.close();
      registry.close();
      lock.close();
    },
  };
}
