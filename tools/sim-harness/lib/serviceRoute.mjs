// 画面の通信（`/api/online?action=…`）を、この検査の中で作った LeagueService へ
// つなぐ。サーバーを立てずに、エンジンで直に作った局面（年末のトライアウトなど）を
// 実画面で操作するために使う。振り分けは server/http.mjs の `routeSignedIn` を使う。
//
// ⚠ 認証は見ない（ログイン済みの1人として扱う）。認証の検査は online-auth-ui-check。
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestStore } from './testStore.mjs';
import { TEAMS_DATA } from '../../../src/teams-data.js';
import { rosterGroup } from '../../../src/utils/constants.js';
import { captureWorld } from '../../../server/worldSnapshot.mjs';
import { LeagueService } from '../../../server/leagueService.mjs';
import { routeSignedIn } from '../../../server/http.mjs';
import {
  openPhase,
  loadLeagueWorld,
  resolvePhaseNow,
  advanceLeagueDay,
} from '../../../server/leagueEngine.mjs';

export const AUTH_KEY = 'baseball-online-auth-v1';

/**
 * 年末のトライアウトが開いているリーグ（参加者は管理者1人）。
 * 作り方は online-tryout-plan-check と同じ: セットを選んで名簿を作り、
 * 区分ごとに残す人数を決めて戦力外を出し（空き8人）、トライアウトを開く。
 */
export async function tryoutService() {
  const dir = await mkdtemp(join(tmpdir(), 'online-tryout-ui-'));
  const store = createTestStore(join(dir, 'league.json'));
  const clock = () => '2026-10-26T15:00:00.000Z';
  const service = new LeagueService(store, {
    members: [{ userId: 'admin', label: '管理者' }],
    adminId: 'admin',
    clock,
  });
  const sessionId = (await service.login('admin')).sessionId;
  await service.command('admin', sessionId, {
    requestId: 'create-0',
    revision: 0,
    type: 'create',
  });
  const created = (await store.read()).league;
  await service.command('admin', sessionId, {
    requestId: 'packpick-0',
    revision: created.revision,
    type: 'submit',
    payload: {
      phaseId: created.phase.id,
      plan: { packId: created.packs[0].id },
      ready: true,
      baseSubmission: null,
    },
  });
  const KEEP = { pitcher: 8, catcher: 2, infielder: 4, outfielder: 2 };
  await store.transaction((bundle) => {
    const l = bundle.league;
    loadLeagueWorld(l);
    for (const name of l.season.settings.teamNames) {
      const team = TEAMS_DATA[name];
      const left = { ...KEEP };
      team.players = team.players.filter((p) => {
        const group = rosterGroup(p.position);
        if (left[group] <= 0) return false;
        left[group] -= 1;
        return true;
      });
    }
    openPhase(l, 'tryout', '2026-11-10T15:00:00.000Z');
    l.game = captureWorld();
    return { value: null };
  });
  return { service, store, userId: 'admin', sessionId };
}

/**
 * シーズン中のリーグ（参加者は管理者1人）。セットを選び、キャンプを締め切って開幕し、
 * `days` 日進めてある（今季成績・疲労・調子が入った名簿で画面を見るため）。
 */
export async function seasonService({ days = 6 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'online-season-ui-'));
  const store = createTestStore(join(dir, 'league.json'));
  const clock = () => '2026-10-26T15:00:00.000Z';
  const service = new LeagueService(store, {
    members: [{ userId: 'admin', label: '管理者' }],
    adminId: 'admin',
    clock,
  });
  const sessionId = (await service.login('admin')).sessionId;
  await service.command('admin', sessionId, {
    requestId: 'create-0',
    revision: 0,
    type: 'create',
  });
  const created = (await store.read()).league;
  await service.command('admin', sessionId, {
    requestId: 'packpick-0',
    revision: created.revision,
    type: 'submit',
    payload: {
      phaseId: created.phase.id,
      plan: { packId: created.packs[0].id },
      ready: true,
      baseSubmission: null,
    },
  });
  await store.transaction((bundle) => {
    const l = bundle.league;
    for (let i = 0; i < 5 && l.phase; i++) resolvePhaseNow(l, clock());
    for (let d = 0; d < days; d++) advanceLeagueDay(l, `ui-day-${d}`, clock());
    l.revision++;
    return { value: null };
  });
  return { service, store, userId: 'admin', sessionId };
}

/**
 * ブラウザの文脈の通信を service へ流す。ログイン済みの保存も入れる。
 * `patch(value, action)` を渡すと、答えを書き換えてから返す（画面の検査で、その日に無い項目を足して見る用）
 */
export async function routeToService(context, { service, userId, sessionId }, { patch = null } = {}) {
  await context.addInitScript(
    ({ key, auth }) => localStorage.setItem(key, JSON.stringify(auth)),
    { key: AUTH_KEY, auth: { userId, sessionId, accessToken: 'fixture' } },
  );
  const commands = [];
  await context.route('**/api/online?*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.searchParams.get('action') || 'view';
    try {
      let value;
      if (action === 'config') value = { local: true, allowStep: false };
      else {
        // ⚠ 振り分けは本番の `server/http.mjs` の `routeSignedIn` をそのまま使う（写しを持たない）
        const method = request.method();
        const body = method === 'POST' ? request.postDataJSON() || {} : undefined;
        if (action === 'command') commands.push(body);
        value = await routeSignedIn(service, { action, method, url, body, userId, sessionId });
        if (patch) value = patch(value, action) ?? value;
      }
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(value),
      });
    } catch (error) {
      return route.fulfill({
        status: error.status || 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: error.message, code: error.code || 'server' }),
      });
    }
  });
  return { commands };
}
