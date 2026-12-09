/**
 * OSS 适配器的注入令牌。
 *
 * 适配器实例由 `OssModule` 的工厂创建，用 Symbol 作为令牌可以避免
 * 与类名耦合（将来支持多平台时改成多令牌即可）。
 */
export const OSS_ADAPTER = Symbol('OSS_ADAPTER');
