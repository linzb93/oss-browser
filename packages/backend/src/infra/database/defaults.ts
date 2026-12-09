import { type Database } from '../../types/api';

/**
 * 设置项的默认值。
 *
 * 新账号创建、设置行缺失、Python 迁移脚本都使用这里的值，保证唯一来源。
 */
export const defaultSetting: Database['setting'] = {
    pixel: 1,
    previewType: 1,
    copyTemplateId: 0,
    copyWorkflowId: 0,
    homePath: '',
    deleteSourceFile: false,
    askDeleteSourceFile: true,
};
