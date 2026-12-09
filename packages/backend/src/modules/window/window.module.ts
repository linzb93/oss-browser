import { Global, Module } from '@nestjs/common';
import { WindowService } from './window.service';

/**
 * 窗口模块。
 *
 * 声明为全局模块：`WindowService` 在 OSS、工具、菜单等多个模块里都要用，
 * 逐个 import 只会让模块依赖图变长，这里统一注入。
 */
@Global()
@Module({
    providers: [WindowService],
    exports: [WindowService],
})
export class WindowModule {}
