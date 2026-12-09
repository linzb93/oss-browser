import { BadRequestException, ValidationPipe, type ValidationError } from '@nestjs/common';

/**
 * 收集 class-validator 的校验失败信息（含嵌套 DTO），拍平成一条可读的中文提示。
 *
 * ValidationPipe 默认把 message 拆成字符串数组，渲染进程通过 `ipcRenderer.invoke`
 * 只能拿到一条 `Error.message`，所以这里统一合并成一条。
 * @param {ValidationError[]} errors - 校验错误列表
 * @returns {string} 用中文分号连接的提示
 */
function collectMessages(errors: ValidationError[]): string {
    return errors
        .flatMap((error) => [
            ...Object.values(error.constraints ?? {}),
            // 嵌套 DTO 的提示作为整条消息参与拼接，不能再展开
            collectMessages(error.children ?? []),
        ])
        .filter((message) => message.length > 0)
        .join('；');
}

/**
 * 全局 IPC 参数校验管道。
 *
 * `ipcMain.handle` 的入参本质上和 NestJS 微服务的 `@Payload()` 一样，
 * 因此可以完全复用 class-validator + class-transformer：
 *
 *  - `transform: true` 借助 `emitDecoratorMetadata` 的 `design:paramtypes`
 *    把普通对象还原成 DTO 实例，DTO 上的 @IsInt/@IsEmail 等装饰器随之生效；
 *  - `whitelist: true` 会剥离 DTO 里没有声明的多余字段；
 *  - `exceptionFactory` 把校验失败统一成一条中文 message，渲染进程直接展示即可。
 * @returns {ValidationPipe} 全局校验管道
 */
export function createValidationPipe(): ValidationPipe {
    return new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: false,
        exceptionFactory: (errors) => new BadRequestException(collectMessages(errors) || '参数不合法'),
    });
}
