import { mkdirSync } from 'node:fs';
import { Module } from '@nestjs/common';
import { ElectronModule } from '@doubleshot/nest-electron';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseSchemaService } from './database-schema';
import { AccountModule } from './modules/account/account.module';
import { AppMetaModule } from './modules/app-meta/app-meta.module';
import { CollectModule } from './modules/collect/collect.module';
import { HistoryModule } from './modules/history/history.module';
import { MenuModule } from './modules/menu/menu.module';
import { OssModule } from './modules/oss/oss.module';
import { SettingModule } from './modules/setting/setting.module';
import { TemplateModule } from './modules/template/template.module';
import { UtilModule } from './modules/util/util.module';
import { createMainWindow } from './modules/window/create-main-window';
import { WindowModule } from './modules/window/window.module';
import { dbPath, root } from './shared/constants/path';

/**
 * 根模块。
 *
 * - `TypeOrmModule.forRootAsync`：在顶层建立全局 SQLite 连接（驱动 better-sqlite3），
 *   实体由各业务模块通过 `TypeOrmModule.forFeature` 注册，配合 `autoLoadEntities: true`
 *   自动收集，无需在根模块重复登记；
 * - `DatabaseSchemaService`：启动时兜底建表（`synchronize: false`）；
 * - `ElectronModule.registerAsync`：创建主窗口，并把窗口实例注册成全局 provider，
 *   各模块用 `@Window()` 注入（见 `WindowService`）；
 * - 其余为业务模块，频道前缀分别是 account / collect / history / setting / template / oss / util。
 *
 * 注意 `synchronize: false`：表结构由 `DatabaseSchemaService` 兜底建出，
 * 后续的结构变更走 `scripts/db-migrations/` 下的 python 脚本，
 * 不能让 TypeORM 在启动时自动改表。
 */
@Module({
    imports: [
        TypeOrmModule.forRootAsync({
            useFactory: () => {
                // 数据库文件所在目录可能还不存在（新装机器），连接前先建好
                mkdirSync(root, { recursive: true });
                return {
                    type: 'better-sqlite3' as const,
                    database: dbPath,
                    // 各模块 forFeature 注册的实体自动加载，无需在此列举
                    autoLoadEntities: true,
                    synchronize: false,
                    // WAL 由 TypeORM 在建立连接时设置；外键由 better-sqlite3 driver 自动开启
                    enableWAL: true,
                    logging: false,
                };
            },
        }),
        ElectronModule.registerAsync({
            // 全局注册，WindowService 等模块无需再逐个 import
            isGlobal: true,
            useFactory: async () => {
                const win = createMainWindow();
                win.on('closed', () => {
                    win.destroy();
                });
                return { win };
            },
        }),
        WindowModule,
        UtilModule,
        AppMetaModule,
        AccountModule,
        SettingModule,
        CollectModule,
        TemplateModule,
        OssModule,
        HistoryModule,
        MenuModule,
    ],
    providers: [DatabaseSchemaService],
})
export class AppModule {}
