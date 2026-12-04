import {
  readFile,
  writeFile,
  rename,
  mkdir,
  unlink,
  open,
} from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createStopwatch, pushTiming } from './timings.mjs';

// ローカル専用。単一プロセスでキューに積み、fsyncした一式をrenameで公開する。
export class FileStore {
  constructor(path) {
    this.path = path;
    this.queue = Promise.resolve();
  }
  async read() {
    try {
      return JSON.parse(gunzipSync(await readFile(this.path)));
    } catch (error) {
      if (error.code === 'ENOENT')
        return { league: null, sessions: {}, receipts: {} };
      throw error;
    }
  }
  // 定期処理が届いた時刻（リーグ管理の「自動進行の点検」）。ローカルは覚えておくだけ（保存しない）
  async noteTick(at) {
    this.lastTickAt = at;
  }
  async readTickStatus() {
    return { lastTickAt: this.lastTickAt || null };
  }
  // 処理時間の記録（本番は `views._timings`。`timings.mjs`）。ローカルは覚えておくだけ
  async readTimings() {
    return this.timings || null;
  }
  transaction(fn, { label } = {}) {
    const result = this.queue.then(async () => {
      const watch = createStopwatch();
      const value = await watch.time('read', () => this.read());
      const outcome = await watch.time('run', () => fn(value));
      if (outcome?.unchanged) return outcome.value;
      await mkdir(dirname(this.path), { recursive: true });
      const temp = `${this.path}.${randomUUID()}.tmp`;
      try {
        // ローカル専用なので圧縮率より速さを取る。読み書きのたびにリーグ全体を圧縮するので、
        // 既定（level 6）だと1刻みの時間の多くが圧縮に消える。読む側は level を問わない。
        const packed = watch.time('zip', () => gzipSync(JSON.stringify(value), { level: 1 }));
        await watch.time('write', () => writeFile(temp, packed));
        const file = await open(temp, 'r');
        try {
          await file.sync();
        } finally {
          await file.close();
        }
        await rename(temp, this.path);
      } finally {
        await unlink(temp).catch(() => {});
      }
      this.timings = pushTiming(this.timings, {
        at: new Date().toISOString(),
        label,
        value: outcome?.value,
        ...watch.result(),
      });
      return outcome?.value;
    });
    this.queue = result.catch(() => {});
    return result;
  }
}
