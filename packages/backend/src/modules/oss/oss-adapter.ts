import { type AccountService } from '@/modules/account/account.service';
import { type UtilService } from '@/modules/util/util.service';

/**
 * OSS 适配器的依赖。
 *
 * 适配器是 `new` 出来的普通对象（不是 Nest 的 provider），
 * 因此它需要的服务在创建时由工厂显式传入。
 */
export interface OssAdapterDeps {
    /** 读取当前账号（拿密钥、域名） */
    accountService: AccountService;
    /** 下载文件（落盘 + 进度推送） */
    utilService: UtilService;
}
