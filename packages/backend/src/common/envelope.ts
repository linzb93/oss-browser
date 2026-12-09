import { HttpException } from '@nestjs/common';
import { HTTP_STATUS } from '@/shared/constants/http';

/**
 * IPC 统一响应结构。
 *
 * 渲染进程的 `request()` 依赖这个信封：`code === 200` 时取 `result`，
 * 其它状态码直接 reject 整个对象（业务代码从 `message` 取提示）。
 */
export interface ResponseEnvelope<T = unknown> {
    /**
     * 状态码，成功为 200，参数错误为 400，其余异常为 500
     */
    code: number;
    /**
     * 业务数据，失败时为 null
     */
    result: T;
    /**
     * 失败提示，成功时不返回该字段
     */
    message?: string;
}

/**
 * 构造成功信封。
 * @param {T} result - 业务数据
 * @returns {ResponseEnvelope<T>} 成功响应
 */
export function successEnvelope<T>(result: T): ResponseEnvelope<T> {
    return {
        code: HTTP_STATUS.SUCCESS,
        result,
    };
}

/**
 * 构造失败信封。
 *
 * `HttpException`（如参数校验失败）保留它自带的状态码，其余异常统一按 500 处理，
 * 与改造前 `formatResponse` 的行为保持一致。
 * @param {unknown} error - 捕获到的异常
 * @returns {ResponseEnvelope<null>} 失败响应
 */
export function errorEnvelope(error: unknown): ResponseEnvelope<null> {
    const message = error instanceof Error ? error.message : String(error);
    const code = error instanceof HttpException ? error.getStatus() : HTTP_STATUS.INTERNAL_SERVER_ERROR;
    return {
        code,
        result: null,
        message: message || 'SERVER_ERROR',
    };
}
