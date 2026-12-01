import { mkdirSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { dbPath, root } from '../../shared/constants/path';
import { AppMeta, Account, CollectItem, History, Setting, Template } from './entities';
import { getDefaultAppId as getDefaultAppIdFromMeta, setDefaultAppId as setDefaultAppIdFromMeta } from './meta';
import { ensureBaseSchema } from './schema';

let dataSource: DataSource | null = null;
let initPromise: Promise<void> | null = null;

/**
 * 初始化 SQLite 连接。
 *
 * 应用启动时必须先 await 本函数，之后再访问任何 service。
 * @returns {Promise<void>}
 */
export function initDatabase(): Promise<void> {
    if (!initPromise) {
        initPromise = doInitDatabase().catch((error) => {
            initPromise = null;
            throw error;
        });
    }
    return initPromise;
}

/**
 * 真正执行初始化的内部函数。
 * @returns {Promise<void>}
 */
async function doInitDatabase(): Promise<void> {
    if (dataSource?.isInitialized) {
        return;
    }

    mkdirSync(root, { recursive: true });

    dataSource = new DataSource({
        type: 'better-sqlite3',
        database: dbPath,
        entities: [Account, Setting, CollectItem, Template, History, AppMeta],
        synchronize: false,
        // WAL 由 TypeORM 在建立连接时设置；外键由 better-sqlite3 driver 自动开启。
        enableWAL: true,
        logging: false,
    });

    try {
        await dataSource.initialize();
        // 新装机器 / 删库后是空库，TypeORM（synchronize: false）不会建表，这里兜底建出基础结构
        await ensureBaseSchema(dataSource);
    } catch (error) {
        await dataSource.destroy().catch(() => undefined);
        dataSource = null;
        throw error;
    }
    console.info(`[db] SQLite 已就绪：${dbPath}`);
}

/**
 * 获取已初始化的 DataSource。
 * @returns {DataSource} TypeORM 数据源
 */
export function getDataSource(): DataSource {
    if (!dataSource?.isInitialized) {
        throw new Error('[db] 数据库尚未初始化，请先调用 initDatabase()');
    }
    return dataSource;
}

/**
 * 关闭数据库连接（应用退出 / 测试清理时使用）。
 * @returns {Promise<void>}
 */
export async function closeDatabase(): Promise<void> {
    if (dataSource?.isInitialized) {
        await dataSource.destroy();
    }
    dataSource = null;
    initPromise = null;
}

/**
 * 读取默认账号 ID。
 * @returns {Promise<number>} 默认账号 ID，未设置时返回 0
 */
export function getDefaultAppId(): Promise<number> {
    return getDefaultAppIdFromMeta(getDataSource().manager);
}

/**
 * 设置默认账号 ID。
 * @param {number} id - 账号 ID
 * @returns {Promise<void>}
 */
export function setDefaultAppId(id: number): Promise<void> {
    return setDefaultAppIdFromMeta(getDataSource().manager, id);
}
