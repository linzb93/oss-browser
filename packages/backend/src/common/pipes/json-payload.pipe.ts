import { Injectable, type PipeTransform } from '@nestjs/common';

/**
 * IPC 入参 JSON 还原管道。
 *
 * 渲染进程的 `request()` 仍然用 `JSON.stringify(params)` 传参（Vue 的响应式代理对象
 * 不能直接走 Electron 的结构化克隆），因此进入 `@Payload()` 时拿到的是字符串。
 * 这里在校验管道之前把它还原成普通对象，让 DTO 的 class-validator 装饰器正常生效。
 *
 * 已经是对象 / 数组 / undefined 的入参原样返回；解析失败时也原样返回，
 * 交给后续校验管道报错，避免把 JSON 语法错误伪装成业务异常。
 */
@Injectable()
export class JsonPayloadPipe implements PipeTransform {
    /**
     * 把 JSON 字符串入参还原成对象。
     * @param {unknown} value - IPC 传入的原始参数
     * @returns {unknown} 还原后的参数
     */
    transform(value: unknown): unknown {
        if (typeof value !== 'string') {
            return value;
        }
        const trimmed = value.trim();
        if (!trimmed) {
            return value;
        }
        try {
            return JSON.parse(trimmed);
        } catch {
            return value;
        }
    }
}
