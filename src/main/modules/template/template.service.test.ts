import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// 临时验证脚本：验证 sql 重入会死锁，以及重构后的 add 不会死锁
process.env.OSS_TEST_ROOT = mkdtempSync(join(tmpdir(), 'oss-browser-sql-test-'));

vi.mock('electron', () => ({
    app: {
        getPath: () => process.env.OSS_TEST_ROOT,
        getAppPath: () => process.env.OSS_TEST_ROOT,
    },
}));

const { sql } = await import('../../infra/sql');
const templateService = await import('./template.service');

describe('sql 串行队列', () => {
    it('在回调内部再次等待同一个文件的 sql 会死锁', async () => {
        await sql(999, (db) => {
            db.setting = {} as any;
        });

        let finished = false;
        const hanging = sql(999, async (db) => {
            await sql(999, (inner) => {
                (inner as any).foo = 1;
            });
            (db as any).bar = 1;
        });
        const outcome = await Promise.race([
            hanging.then(() => {
                finished = true;
                return 'done';
            }),
            new Promise((resolve) => setTimeout(() => resolve('timeout'), 300)),
        ]);
        expect(finished).toBe(false);
        expect(outcome).toBe('timeout');
    });

    it('add 首次添加后模板落盘且 copyTemplateId 更新', async () => {
        await sql((db) => {
            db.defaultAppId = 1;
        });
        await sql(1, (db) => {
            db.templates = undefined as any;
            db.setting = {} as any;
        });

        await templateService.add({ id: 0, name: 'a', content: 'x' });
        await templateService.add({ id: 0, name: 'b', content: 'y' });

        const db = await sql(1, (data) => data);
        expect(db.templates?.map((item) => item.id)).toEqual([1, 2]);
        expect(db.setting?.copyTemplateId).toBe(1);
    });
});
