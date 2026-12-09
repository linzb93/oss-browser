import { Module } from '@nestjs/common';
import { OssModule } from '../oss/oss.module';
import { ContextMenuService } from './context-menu.service';
import { MenuService } from './menu.service';

/**
 * 菜单模块（应用菜单 + 渲染层右键菜单）。
 *
 * 右键菜单的「粘贴」需要访问 OSS，因此依赖 `OssModule`。
 */
@Module({
    imports: [OssModule],
    providers: [MenuService, ContextMenuService],
})
export class MenuModule {}
