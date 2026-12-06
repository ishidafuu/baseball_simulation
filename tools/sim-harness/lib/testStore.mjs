// 検査用の保存先。既定はメモリ上で、`SIM_HARNESS_FILE_STORE=1` のときだけ本物の
// FileStore（gzip してディスクへ書く）を使う。
//
// ⚠ 検査の時間の大半は試合ではなく保存だった。online-service-check の内訳を取ると
//    約75%が FileStore の gzip 圧縮・展開と巨大な JSON 文字列の変換で、読むたび・
//    書くたびにリーグ全体を丸ごと処理していた。保存の形そのものを確かめるのは
//    online-storage-check の役目なので、ほかの検査はメモリで回してよい。
//
// FileStore と同じ約束を守ること。
//   - read() は毎回まっさらな複製を返す（呼んだ側が書き換えても保存は変わらない）。
//     複製は JSON を通す。structuredClone だと undefined や Date が残り、
//     本番（JSON で保存）と結果がずれる。
//   - transaction() は1本の列に積み、`{ unchanged }` なら書かない。
//   - 同じパスで作り直すと前の内容が見える（再起動の再現に使う検査がある）。
import { FileStore } from '../../../server/storage/fileStore.mjs';
import {
  splitBundle,
  assembleBundle,
  assembleLight,
  assembleWorld,
  runWithLightRead,
  isGameBlockName,
  keepsGameBlock,
} from '../../../server/storage/snapshotParts.mjs';
import { createStopwatch, pushTiming } from '../../../server/storage/timings.mjs';

const memory = new Map();
// 定期処理の試行の印（本番は管理行の `attempt_key`・`attempt_count`。`online_attempt`）。
// ⚠ 保存とは別に持つ。打ち切られた処理（公開まで行かない）でも残ることを検査で見るため
const attemptMarks = new Map();
const empty = () => ({ league: null, sessions: {}, receipts: {} });

export class MemoryStore {
  constructor(path) {
    this.path = path;
    this.queue = Promise.resolve();
  }
  // 定期処理が届いた時刻（本番は管理行の `last_tick_at`。`SupabaseStore.noteTick`）
  async noteTick(at) {
    this.lastTickAt = at;
  }
  async readTickStatus() {
    return { lastTickAt: this.lastTickAt || null };
  }
  // 本番の保存（SupabaseStore）と同じく、芯と部分に分けて持つ。
  // ⚠ 命令は**まず軽く読む**（世界の部分は番人）。世界に触れたら全体でやり直す。
  //    検査のほぼ全部がここを通るので、軽い読みの取りこぼしはここで見つかる
  //    （`SIM_HARNESS_WHOLE_STORE=1` で分けない従来の形にも戻せる）。
  async read() {
    // ⚠ 全体を読んだら印も「全体」に戻す。戻さないと、前の軽い読みの印が残ったまま
    //    後から全体を読んでも「軽い読みのまま」に見え、online-parts-check が見逃す
    this.lastReadMode = 'full';
    const stored = memory.get(this.path);
    if (stored === undefined) return empty();
    if (typeof stored === 'string') return JSON.parse(stored);
    const parts = Object.fromEntries(
      Object.entries(stored.parts).map(([name, text]) => [name, JSON.parse(text)]),
    );
    return assembleBundle(JSON.parse(stored.core), stored.order, parts);
  }
  // 本番（SupabaseStore.readLight）と同じく、読むだけの処理に芯だけを渡す（世界・記録は番人）
  async readLight() {
    const stored = memory.get(this.path);
    if (stored === undefined || typeof stored === 'string' || process.env.SIM_HARNESS_WHOLE_STORE === '1') {
      this.lastReadMode = 'full';
      return { bundle: await this.read(), touched: () => null };
    }
    const refs = Object.fromEntries(Object.keys(stored.parts).map((name) => [name, {}]));
    const run = assembleLight(JSON.parse(stored.core), stored.order, {}, refs);
    this.lastReadMode = 'light';
    return { bundle: run.bundle, touched: () => run.tracker.touched };
  }
  // ⚠ 「まず軽い読み、だめなら全体で読み直す」判定は本番と同じ関数（`runWithLightRead`）を使う。
  //    書き写すと、片方だけ直したときに検査が本番の取りこぼしを捕まえられない
  // 検査用: 保存してある形（芯と部分の文字）をそのまま返す。書き換えると次の読みに効く
  //（要約の無い古い保存を作る `online-light-games-check`）
  rawForTest() {
    return memory.get(this.path);
  }
  // 処理時間の記録（本番は `views._timings`。`SupabaseStore.readTimings`）
  async readTimings() {
    return this.timings || null;
  }
  transaction(fn, { full = false, label } = {}) {
    // 本番（SupabaseStore.attemptControl）と同じ約束: 重い処理の前に印を付け、これより前に
    // 終わらなかった同じ鍵の試行の数を返す。公開したら消す。同じ処理の中で同じ鍵は1回だけ数える
    const marks = new Map();
    const control = {
      markAttempt: async (key) => {
        if (!marks.has(key)) {
          const last = attemptMarks.get(this.path);
          const previous = last?.key === key ? last.count : 0;
          attemptMarks.set(this.path, { key, count: previous + 1 });
          marks.set(key, previous);
        }
        return marks.get(key);
      },
    };
    const result = this.queue.then(async () => {
      const watch = createStopwatch();
      const whole = process.env.SIM_HARNESS_WHOLE_STORE === '1';
      const debug = process.env.PARTS_DEBUG
        ? (touched, error) =>
            console.log(error ? 'escalate(throw)' : 'escalate', touched, error?.stack?.split('\n').slice(0, 6).join(' | ') ?? '')
        : undefined;
      const { outcome, prepared, loaded, attempts } = await runWithLightRead({
        full: full || whole,
        onEscalate: debug,
        load: async (light, mode) => {
          const stored = memory.get(this.path);
          const split = stored !== undefined && typeof stored !== 'string';
          // 世界まで読む（本番の `loadSnapshot` の `world`）: 終わった年の試合だけ番人
          if (!light && mode === 'world' && split && stored.parts.pastGames !== undefined) {
            const parts = Object.fromEntries(
              Object.entries(stored.parts)
                .filter(([name]) => name !== 'pastGames')
                .map(([name, text]) => [name, JSON.parse(text)]),
            );
            const run = assembleWorld(JSON.parse(stored.core), stored.order, parts);
            this.lastReadMode = 'world';
            return { stored, value: run.bundle, run, world: true };
          }
          if (!(light && split)) return { stored, value: await this.read(), run: null };
          // 本番の `loadSnapshot` と同じく、軽い読みは記録だけ読む（'light-games' は今季の試合の塊も）
          const records =
            stored.parts.records === undefined ? {} : { records: JSON.parse(stored.parts.records) };
          if (mode === 'light-games')
            for (const [name, text] of Object.entries(stored.parts))
              if (isGameBlockName(name)) records[name] = JSON.parse(text);
          const refs = Object.fromEntries(Object.keys(stored.parts).map((name) => [name, {}]));
          const run = assembleLight(JSON.parse(stored.core), stored.order, records, refs);
          return { stored, value: run.bundle, run, mode };
        },
        attempt: async ({ value, run }) => {
          const outcome = await watch.time('run', () => fn(value, control));
          return { outcome, prepared: run && !outcome?.unchanged ? run.inspect(value) : undefined };
        },
      });
      if (outcome?.unchanged) return outcome.value;
      const { stored, value, run } = loaded;
      if (whole) memory.set(this.path, JSON.stringify(value));
      else if (loaded.world) {
        // 本番の `writeSnapshot` と同じ: 分け直し、終わった年の試合は前の部分をそのまま使う
        if (prepared.keepPastGames && !stored.parts.pastGames)
          throw new Error('終わった年の試合の部分が見つからないまま、使い回して保存しようとしました');
        const next = splitBundle(prepared.bundle, { keepPastGames: Boolean(prepared.keepPastGames) });
        const parts = Object.fromEntries(
          Object.entries(next.parts).map(([name, data]) => [name, JSON.stringify(data)]),
        );
        if (prepared.keepPastGames) parts.pastGames = stored.parts.pastGames;
        memory.set(this.path, { core: JSON.stringify(next.core), order: next.order, parts });
      } else if (prepared) {
        const parts = { ...stored.parts };
        for (const name of Object.keys(parts))
          if (isGameBlockName(name) && !keepsGameBlock(name, prepared)) delete parts[name];
        if (prepared.whole || prepared.records === undefined) delete parts.records;
        else {
          parts.records = JSON.stringify(prepared.records);
          for (const [name, data] of Object.entries(prepared.gameBlocks || {})) parts[name] = JSON.stringify(data);
        }
        memory.set(this.path, { core: JSON.stringify(prepared.core), order: prepared.order, parts });
      } else {
        const next = splitBundle(value);
        memory.set(this.path, {
          core: JSON.stringify(next.core),
          order: next.order,
          parts: Object.fromEntries(
            Object.entries(next.parts).map(([name, data]) => [name, JSON.stringify(data)]),
          ),
        });
      }
      if (marks.size) attemptMarks.delete(this.path);
      // 'world' は世界まで読んだ（終わった年の試合だけ読まない）。'full' は全部読んだ
      // 'light-games' は軽い読みで、今季の試合の塊も読んだ
      this.lastMode = loaded.world ? 'world' : run ? loaded.mode || 'light' : 'full';
      // 何回読んだか（世界に触れて全体でやり直すと2）。全体の印の付け忘れを見る
      this.lastAttempts = attempts;
      this.timings = pushTiming(this.timings, {
        at: new Date().toISOString(),
        label,
        value: outcome?.value,
        mode: this.lastMode,
        attempts,
        ...watch.result(),
      });
      return outcome?.value;
    });
    this.queue = result.catch(() => {});
    return result;
  }
}

export function createTestStore(path) {
  return process.env.SIM_HARNESS_FILE_STORE === '1'
    ? new FileStore(path)
    : new MemoryStore(path);
}
