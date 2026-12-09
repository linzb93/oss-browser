import { Module } from '@nestjs/common';
import { ElectronModule } from '@doubleshot/nest-electron';
import { DatabaseModule } from './infra/database/database.module';
import { AccountModule } from './modules/account/account.module';
import { CollectModule } from './modules/collect/collect.module';
import { HistoryModule } from './modules/history/history.module';
import { MenuModule } from './modules/menu/menu.module';
import { OssModule } from './modules/oss/oss.module';
import { SettingModule } from './modules/setting/setting.module';
import { TemplateModule } from './modules/template/template.module';
import { UtilModule } from './modules/util/util.module';
import { createMainWindow } from './modules/window/create-main-window';
import { WindowModule } from './modules/window/window.module';

/**
 * 根模块。
 *
 * - `ElectronModule.registerAsync`：创建主窗口，并把窗口实例注册成全局 provider，
 *   各模块用 `@Window()` 注入（见 `WindowService`）；
 * - `DatabaseModule`：建立全局 SQLite 连接并兜底建表；
 * - 其余为业务模块，频道前缀分别是 account / collect / history / setting / template / oss / util。
 */
@Module({
    imports: [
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
        DatabaseModule,
        WindowModule,
        UtilModule,
        AccountModule,
        SettingModule,
        CollectModule,
        TemplateModule,
        OssModule,
        HistoryModule,
        MenuModule,
    ],
})
export class AppModule {}
