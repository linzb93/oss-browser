import { ElMessage } from 'element-plus';

/**
 * 保证重命名后文件拓展名与原文件一致，若被修改则恢复并提示
 * @param {string} originName - 原文件名
 * @param {string} newName - 用户输入的新文件名
 * @returns {string} 扩展名修正后的文件名
 */
export const restoreExtension = (originName: string, newName: string) => {
    const dotIndex = originName.lastIndexOf('.');
    const ext = dotIndex > 0 ? originName.slice(dotIndex) : '';
    const newDotIndex = newName.lastIndexOf('.');
    const newExt = newDotIndex > 0 ? newName.slice(newDotIndex) : '';
    if (newExt.toLowerCase() !== ext.toLowerCase()) {
        ElMessage.warning(`拓展名不可修改，已自动恢复为「${ext || '无拓展名'}」`);
        if (!ext) {
            return newName;
        }
        // 用户没输入拓展名时以原文件名为准，不能直接按 newDotIndex 截断
        const baseName = newDotIndex > 0 ? newName.slice(0, newDotIndex) : newName;
        return `${baseName}${ext}`;
    }
    return newName;
};
