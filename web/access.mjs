import { members } from './fixtures.mjs';
import { fail, today } from './workspaces.mjs';
import { model } from '../agent/index.mjs';

export function actorFor(ws, identities, requestedMember) {
  const member = requestedMember ? identities.find((item) => item.id === requestedMember) : identities[0];
  if (!member) fail(403, '当前凭据不能使用这个成员身份。');
  const allowedProjects = ws.log.all('project')
    .filter((p) => p.visibility === 'team' || member.permission === 'maintainer' || p.owner === member.id)
    .map((p) => p.name);
  const allowedRoles = member.roles ?? [...new Set(['team', member.role])];
  return { member, userId: member.id, role: member.role, allowedProjects, allowedRoles, includeTeam: member.permission !== 'member' };
}

export function permits(actor, scope) {
  return Boolean(scope && (!scope.project || actor.allowedProjects.includes(scope.project)) &&
    actor.allowedRoles.includes(scope.role ?? 'team'));
}

export function requireScope(actor, project, role = actor.role) {
  if (!permits(actor, { project, role })) fail(403, '当前成员无法访问这项资料。');
}

export function requireMaintainer(actor) {
  if (actor.member.permission !== 'maintainer') fail(403, '只有工作区维护者能执行这项操作。');
}

export const displayMember = (id) => {
  const m = members.find((entry) => entry.id === id);
  return m ? { id: m.id, name: m.name } : { id, name: id };
};

export function describe(ws, actor, identities) {
  const sessions = ws.log.all('session').filter((s) => s.userId === actor.userId && s.title)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return {
    id: ws.id, name: ws.name, template: ws.template, member: actor.member, members: identities,
    projects: actor.allowedProjects, sessions, asOf: today(),
    model: { label: model.name, available: Boolean(process.env.OPENROUTER_API_KEY) },
  };
}
