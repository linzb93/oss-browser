import 'reflect-metadata';
import { app, dialog } from 'electron';
import unhandled from 'electron-unhandled';
import { NestFactory } from '@nestjs/core';
import { type MicroserviceOptions } from '@nestjs/microservices';
import { ElectronIpcTransport } from '@doubleshot/nest-electron';
import { AppModule } from './app.module';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { JsonPayloadPipe } from './common/pipes/json-payload.pipe';
import { createValidationPipe } from './common/pipes/validation.pipe';

unhandled();

const isMac = process.platform === 'darwin';
// Windows 10+ 的通知需要 AppUserModelID
if (!isMac) {
    app.setAppUserModelId(app.getName());
}

// 单实例：第二次启动直接退出，把焦点让给已运行的窗口
if (!app.requestSingleInstanceLock()) {
    app.quit();
    process.exit(0);
}

app.on('window-all-closed', () => {
    app.quit();
});

/**
 * 启动 Nest 微服务（IPC 通道）并加载渲染进程。
 * @returns {Promise<void>}
 */
async function bootstrap(): Promise<void> {
    let nestApp: Awaited<ReturnType<typeof NestFactory.createMicroservice>> | undefined;
    try {
        await app.whenReady();

        nestApp = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
            strategy: new ElectronIpcTransport(),
        });

        // 管道顺序很关键：先把渲染层传来的 JSON 字符串还原成对象，再做 DTO 校验
        nestApp.useGlobalPipes(new JsonPayloadPipe(), createValidationPipe());
        // 统一把返回值 / 异常包装成 { code, result, message } 信封
        nestApp.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

        // 应用退出时触发各模块的 onModuleDestroy（数据库连接、事件订阅在这里释放）
        nestApp.enableShutdownHooks();

        await nestApp.listen();
    } catch (error) {
        console.error('[bootstrap] 应用启动失败', error);
        dialog.showErrorBox('应用启动失败', (error as Error).message || String(error));
        app.quit();
    }
}

void bootstrap();
