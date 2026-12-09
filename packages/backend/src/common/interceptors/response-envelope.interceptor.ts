import {
    HttpException,
    Injectable,
    type CallHandler,
    type ExecutionContext,
    type NestInterceptor,
} from '@nestjs/common';
import { catchError, map, of, type Observable } from 'rxjs';
import { errorEnvelope, successEnvelope } from '@/common/envelope';

/**
 * IPC 响应信封拦截器。
 *
 * 把 controller 的返回值包装成 `{ code, result }`，并把抛出的异常转换成
 * `{ code, result: null, message }`，这样渲染进程的 `request()` 不需要区分
 * “正常返回”与“异常”两条路径，行为与改造前的 `formatResponse` 完全一致。
 *
 * 之所以用 `catchError` 而不是全局异常过滤器：微服务的异常过滤器需要自己
 * 处理 observable 的语义，而拦截器里的 `catchError` 一定在同一个响应通道内，
 * 参数校验（管道）抛出的异常也会经过这里。
 */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
    /**
     * 包装响应。
     * @param {ExecutionContext} _context - 执行上下文
     * @param {CallHandler} next - 后续处理链
     * @returns {Observable<unknown>} 带信封的响应
     */
    intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
        return next.handle().pipe(
            map((result: unknown) => successEnvelope(result)),
            catchError((error: unknown) => {
                // 参数校验这类预期内的失败不打印堆栈，真正的异常才落日志
                if (!(error instanceof HttpException)) {
                    console.error('[ipc] 处理失败', error);
                }
                return of(errorEnvelope(error));
            }),
        );
    }
}
