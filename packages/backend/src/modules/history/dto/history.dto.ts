import { IsInt } from 'class-validator';

/**
 * 历史模块的 IPC 请求体定义。
 */

/**
 * 分页拉取上传历史。
 */
export class HistoryPageDto {
    /** 页码，从 1 开始 */
    @IsInt({ message: '页码必须是整数' })
    pageIndex!: number;

    /** 每页条数 */
    @IsInt({ message: '每页条数必须是整数' })
    pageSize!: number;
}
