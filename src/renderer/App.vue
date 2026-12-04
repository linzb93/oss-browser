<template>
    <div class="full-height" v-if="loaded">
        <el-empty v-if="hasNoAccount">
            <template #description>
                <el-button type="primary" @click="addVisible = true">添加您的第一个账号</el-button>
            </template>
        </el-empty>
        <template v-else>
            <div class="wrap" :class="{ active: dragActive }" @dragover.prevent="setDragState(true)"
                @drop.prevent="(e: DragEvent) => dropFile(e, ossList, currentAccount.domain)"
                @dragleave.prevent="setDragState(false)">
                <div class="layer flex-center" @keyup="setDragState(false)">
                    <p class="tips">请将需要上传的文件拖拽至此</p>
                </div>
                <div class="flexalign-center">
                    <div class="sidebar flexpack-end">
                        <el-tooltip :content="downloading ? `下载中 ${downloadSummary.percent}%` : '上传与下载'">
                            <el-icon v-if="uploading" :size="34" @click="fileTransferVisible = true">
                                <top class="animated up" />
                            </el-icon>
                            <el-icon v-else-if="downloading" :size="34" @click="fileTransferVisible = true">
                                <bottom class="animated down" />
                            </el-icon>
                            <el-icon v-else :size="34" @click="fileTransferVisible = true">
                                <sort />
                            </el-icon>
                        </el-tooltip>
                        <el-tooltip content="设置">
                            <el-icon :size="34" @click="settingVisible = true">
                                <SettingIcon />
                            </el-icon>
                        </el-tooltip>
                        <el-tooltip content="用户管理">
                            <el-icon :size="34" @click="manageVisible = true">
                                <User />
                            </el-icon>
                        </el-tooltip>
                    </div>
                    <div class="cont flexitem-1">
                        <breadcrumb />
                        <div class="flexalign-center">
                            <div class="flexitem-1">
                                <el-button type="primary" @click="createDirectory">创建目录</el-button>
                                <el-dropdown class="ml10"
                                    @command="(cmd: BatchCommandKey) => batchCommand(cmd, selected)"
                                    v-if="selected.length">
                                    <el-button type="primary">
                                        <span>批量操作</span>
                                        <el-icon :size="14" class="dropdown-icon"><arrow-down /></el-icon>
                                    </el-button>
                                    <template #dropdown>
                                        <el-dropdown-menu>
                                            <el-dropdown-item command="copy">批量复制地址</el-dropdown-item>
                                            <el-dropdown-item command="download">批量下载</el-dropdown-item>
                                            <el-dropdown-item command="delete"><el-text
                                                    type="danger">批量删除</el-text></el-dropdown-item>
                                        </el-dropdown-menu>
                                    </template>
                                </el-dropdown>
                                <div class="preview-switch">
                                    <el-tooltip content="列表预览">
                                        <el-icon :size="20" class="preview-icon"
                                            :class="{ active: previewMode === 'list' }" @click="previewMode = 'list'">
                                            <List />
                                        </el-icon>
                                    </el-tooltip>
                                    <el-tooltip content="缩略图预览">
                                        <el-icon :size="20" class="preview-icon"
                                            :class="{ active: previewMode === 'pic' }" @click="previewMode = 'pic'">
                                            <Picture />
                                        </el-icon>
                                    </el-tooltip>
                                </div>
                            </div>
                            <el-dropdown @command="shortcutCommand">
                                <el-button type="primary">快捷方式</el-button>
                                <template #dropdown>
                                     <el-dropdown-menu>
                                        <el-dropdown-item command="copy-online-file">复制在线文件</el-dropdown-item>
                                        <el-dropdown-item command="jump">快速进入目录</el-dropdown-item>
                                    </el-dropdown-menu>
                                </template>
                            </el-dropdown>
                        </div>
                        <div class="other-wrap">
                            <el-table v-if="previewMode === 'list'" :data="list" v-loading="tableLoading"
                                height="calc(100vh - 140px)" @selection-change="handleSelectionChange">
                                <el-table-column type="selection"
                                    :selectable="(row: ExtraTableItem) => row.type !== 'directory'" width="35" />
                                <el-table-column label="名称">
                                    <template #default="scope">
                                        <div class="flexalign-center">
                                            <el-icon v-if="scope.row.type === 'directory'" :size="16"
                                                style="margin-right: 5px">
                                                <folder />
                                            </el-icon>
                                            <file-type-icon :type="pathUtil.extname(scope.row.name)" v-else />
                                            <span class="file-name" :class="{ active: activeIndex === scope.$index }"
                                                @click="clickPath(scope.row)">{{ scope.row.name }}</span>
                                        </div>
                                    </template>
                                </el-table-column>
                                <el-table-column label="大小">
                                    <template #default="scope">
                                        <template v-if="scope.row.type === 'directory'">-</template>
                                        <template v-else>{{ getSize(scope.row) }}</template>
                                    </template>
                                </el-table-column>
                                <el-table-column label="最后修改时间">
                                    <template #default="scope">
                                        {{
                                            scope.row.type === 'directory'
                                                ? '-'
                                                : dayjs(scope.row.lastModified).format('YYYY-MM-DD HH:mm:ss')
                                        }}
                                    </template>
                                </el-table-column>
                                <el-table-column label="操作" width="320">
                                    <template #default="scope">
                                        <div class="flexalign-center">
                                            <el-link type="primary" underline="never"
                                                @click="requestActions.copy(scope.row.url)">获取地址</el-link>
                                            <el-link type="primary" underline="never" class="mr10"
                                                @click="downloadTargets(scope.row.path)">{{ scope.row.type ===
                                                    'directory' ?
                                                '下载目录' : '下载' }}</el-link>
                                            <el-link type="primary" underline="never" class="mr10"
                                                style="margin-left: 0"
                                                v-if="isPic(scope.row) && !isNil(currentTemplate.id)"
                                                @click="getStyle(scope.row, currentAccount.domain)">复制样式</el-link>
                                            <el-dropdown v-if="scope.row.type !== 'directory'" class="mr10"
                                                trigger="click"
                                                @command="(cmd: RowCommandKey) => rowCommand(cmd, scope.row)">
                                                <el-link type="primary" underline="never">
                                                    <span>更多</span>
                                                    <el-icon :size="14"
                                                        class="link-dropdown-icon"><arrow-down /></el-icon>
                                                </el-link>
                                                <template #dropdown>
                                                    <el-dropdown-menu>
                                                        <el-dropdown-item command="copy">复制文件</el-dropdown-item>
                                                        <el-dropdown-item command="rename">重命名</el-dropdown-item>
                                                    </el-dropdown-menu>
                                                </template>
                                            </el-dropdown>
                                            <delete-confirm @confirm="deleteItem(scope.row)" />
                                        </div>
                                    </template>
                                </el-table-column>
                            </el-table>
                            <div v-else v-loading="tableLoading" class="pic-wrap" style="height: calc(100vh - 140px)">
                                <div v-for="(item, index) in list" :key="item.path" class="pic-item"
                                    style="width: 200px; height: 200px" @click="clickPath(item)">
                                    <div class="flex-center pic-content">
                                        <img v-if="isPic(item)" :src="item.url" :alt="item.name" loading="lazy"
                                            class="pic-img" />
                                        <div v-else class="flex-center">
                                            <el-icon v-if="item.type === 'directory'" :size="50" color="#333">
                                                <folder />
                                            </el-icon>
                                            <file-type-icon v-else :type="pathUtil.extname(item.name)" :size="40" />
                                        </div>
                                    </div>
                                    <span class="file-name pic-name" :class="{ active: activeIndex === index }">{{
                                        item.name }}</span>
                                </div>
                            </div>
                            <div class="pagination-wrap">
                                <ui-pagination :current-page="currentPage" :page-size="pageSize" :page-sizes="pageSizes"
                                    :has-prev="hasPrev" :has-next="hasNext" @prev="onPrev" @next="onNext"
                                    @update:page-size="setPageSize" />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <upload-history v-model:visible="historyVisible" @select="getOSSList('reset')" />
            <collect-pane v-model:visible="collectVisible" />
            <setting-dialog v-model:visible="settingVisible" />
            <preview-dialog v-model:visible="previewVisible" />
        </template>
        <account-pane v-model:visible="manageVisible" @jump="handleSwitchAccount" @add="onAdd" />
        <add-account-dialog v-model:visible="addVisible" :detail="currentAccountForm" />
        <file-transfer-dialog v-model:visible="fileTransferVisible" @refresh="getOSSList('reset')" />
        <copy-online-file v-model:visible="copyOnlineFileVisible" @confirm="handleCopyOnlineFile" />
    </div>
</template>

<script setup lang="ts">
import { ref, onBeforeMount, computed } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import dayjs from 'dayjs';
import axios from 'axios';
import { isNil } from 'es-toolkit';
import { Folder, ArrowDown, Setting as SettingIcon, Sort, User, Top, Bottom, List, Picture } from '@element-plus/icons-vue';
import AccountPane from '@/renderer/components/AccountPane.vue';
import AddAccountDialog from '@/renderer/components/AddAccountDialog.vue';
import Breadcrumb from '@/renderer/components/Breadcrumb.vue';
import FileTypeIcon from '@/renderer/components/FileTypeIcon.vue';
import UiPagination from '@/renderer/components/ui/Pagination.vue';
import { requestActions } from '@/renderer/utils/request';
import DeleteConfirm from '@/renderer/components/DeleteConfirm.vue';
import UploadHistory from '@/renderer/components/UploadHistory.vue';
import CollectPane from '@/renderer/components/CollectPane.vue';
import PreviewDialog from '@/renderer/components/Preview.vue';
import { handleMainPost } from '@/renderer/utils';
import { getSize } from '@/renderer/utils/size';
import pathUtil from '@/renderer/utils/path';
import {isURL, isUrlAccessable} from '@/renderer/utils/web';
import { restoreExtension } from '@/renderer/utils/name';
import { isPic } from '@/renderer/utils/picture';
import { addCollect, setHome, copyOnlineFile as apiCopyOnlineFile } from '@/renderer/api';
import { useSettingStore } from '@/renderer/hooks/common/useSetting';
import { useBreadcrumb } from '@/renderer/hooks/common/useBreadcrumb';
import {
    useOSSStore,
    batchCommand,
    deleteItem,
    createDirectory,
    getStyle,
    copyFile,
    renameFile,
} from '@/renderer/hooks/service/useOSS';
import { useAccount } from '@/renderer/hooks/service/useAccount';
import { useTransfer } from '@/renderer/hooks/service/useTransfer';
import { useDownload } from '@/renderer/hooks/service/useDownload';
import type { BatchCommandKey } from '@/renderer/hooks/service/useOSS';
import { usePreview } from '@/renderer/hooks/service/usePreview';
import { useTemplate } from '@/renderer/hooks/service/useTemplate';
import { ExtraTableItem, AccountItem } from '@/shared/types';
import FileTransferDialog from '@/renderer/components/fileTransfer/Dialog.vue';
import SettingDialog from '@/renderer/components/setting/Dialog.vue';
import CopyOnlineFile from '@/renderer/components/CopyOnlineFile.vue';

const { openPreview } = usePreview();
const { ossList, getOSSList, setPageSize, tableLoading, currentPage, pageSize, pageSizes, hasNext, hasPrev } =
    useOSSStore();
const { currentAccount, loadCurrentAccount, hasNoAccount } = useAccount();
const { fullPath, pop: popBreadcrumb, push: pushBreadcrumb, setPath } = useBreadcrumb();
const { getSetting, setting } = useSettingStore();
const { currentTemplate, getCurrentTemplate } = useTemplate();
const { dragActive, setDragState, dropFile, uploading } = useTransfer();
const { downloading, downloadSummary, downloadTargets, applyDownloadProgress } = useDownload();

const loaded = ref(false);

const list = computed<ExtraTableItem[]>(() =>
    ossList.value.map((item) => ({
        name: item.name,
        type: item.type ?? '',
        size: item.size,
        lastModified: item.lastModified,
        path: item.path,
        url: `${currentAccount.value.domain}/${item.path}`,
    })),
);

const fileTransferVisible = ref(false);
const copyOnlineFileVisible = ref(false);
interface UploadListItem {
    path: string;
    size: number;
    progress?: number;
    finished: boolean;
}
/**
 * 复制在线文件：把在线地址的文件上传到当前oss目录，成功后刷新页面
 * @param {object} payload - 在线地址与目标文件名
 */
const handleCopyOnlineFile = async ({ url, name }: { url: string; name: string }) => {
    try {
        await apiCopyOnlineFile({ prefix: fullPath.value, url, name });
        ElMessage.success('上传成功');
        getOSSList('reset');
    } catch (error) {
        ElMessage.error((error as { message?: string } | null)?.message || '上传失败');
    }
};

onBeforeMount(async () => {
    await loadCurrentAccount();
    if (hasNoAccount.value) {
        return;
    }
    loaded.value = true;
    await getSetting();
    setPath(setting.value.homePath);
    await getOSSList('reset');
    await getCurrentTemplate();
    handleMainPost('back', () => {
        popBreadcrumb();
        getOSSList('reset');
    });
    handleMainPost('create-directory', () => {
        createDirectory();
    });
    handleMainPost('reload', () => {
        getOSSList('reset');
    });
    handleMainPost('collect', async () => {
        await addCollect({ path: fullPath.value });
        ElMessage.success('保存成功');
    });
    handleMainPost('set-index', async () => {
        await setHome({ path: fullPath.value });
        ElMessage.success('设置成功');
    });
    handleMainPost('paste-rename', async ({ name }: { name: string }) => {
        try {
            const { value } = await ElMessageBox.prompt('请确认文件名称', '粘贴文件', {
                inputValue: name,
                confirmButtonText: '粘贴',
                cancelButtonText: '取消',
            });
            if (!value) {
                return null;
            }
            return restoreExtension(name, value);
        } catch (error) {
            return null;
        }
    });
    handleMainPost('paste-confirm', async ({ name }: { name: string }) => {
        try {
            await ElMessageBox.confirm(`当前目录已存在「${name}」，是否覆盖？`, '温馨提示', {
                confirmButtonText: '覆盖',
                cancelButtonText: '取消',
                type: 'warning',
            });
            return true;
        } catch (error) {
            return false;
        }
    });
    handleMainPost(
        'upload-progress',
        ({ type }: { type: 'upload-finished' | 'uploading'; data: UploadListItem[] }) => {
            if (type === 'upload-finished') {
                // 上传完成，显示批量操作按钮
                uploading.value = false;
                ElMessage.success('上传成功');
                getOSSList('reset');
            } else {
                uploading.value = true;
            }
        },
    );
    handleMainPost('download-progress', applyDownloadProgress);
    handleMainPost('location', (data: { isDown: boolean }) => {
        const { isDown } = data;
        if (isDown) {
            if (activeIndex.value < ossList.value.length - 1) {
                activeIndex.value += 1;
            }
        } else {
            if (activeIndex.value > 0) {
                activeIndex.value -= 1;
            } else {
                activeIndex.value = 0;
            }
        }
        if (activeIndex.value > 5) {
            const rowHeight = (document.querySelector('.el-table__row') as HTMLElement).clientHeight;
            (document.querySelector('.other-wrap') as HTMLElement).scrollTop =
                (activeIndex.value - 4) * rowHeight - 2;
        }
    });
}
);
const manageVisible = ref(false);
const addVisible = ref(false);
const historyVisible = ref(false);
const collectVisible = ref(false);
const settingVisible = ref(false);
const previewVisible = ref(false);
const shortcutVisible = ref(false);
/**
 * 预览方式：list 为列表预览，pic 为缩略图预览
 */
const previewMode = ref<'list' | 'pic'>('list');

const selected = ref<ExtraTableItem[]>([]);
/**
 * 多选项发生改变时触发的方法。目前不操作目录
 * @param {ExtraTableItem[]} selection - 已选中项
 */
const handleSelectionChange = (selection: ExtraTableItem[]) => {
    selected.value = selection.filter((item) => item.type !== 'directory');
};
type RowCommandKey = 'copy' | 'rename';
/**
 * 执行表格行内「更多」下拉菜单的命令
 * @param {RowCommandKey} command - 命令键
 * @param {ExtraTableItem} row - 当前行数据
 */
const rowCommand = (command: RowCommandKey, row: ExtraTableItem) => {
    if (command === 'copy') {
        copyFile(row);
        return;
    }
    if (command === 'rename') {
        renameFile(row);
    }
};
const clickPath = (item: ExtraTableItem) => {
    if (item.size > 0) {
        // 是图片
        if (isPic(item)) {
            openPreview(item.url);
            return;
        }
        // 其他文件直接下载
        downloadTargets(item.path);
        return;
    }
    pushBreadcrumb(item.name);
    getOSSList('reset');
};

const activeIndex = ref(-1);

/**
 * el-pagination 的「上一页」点击处理
 */
const onPrev = () => {
    if (!hasPrev.value) {
        return;
    }
    getOSSList('prev');
};
/**
 * el-pagination 的「下一页」点击处理
 */
const onNext = () => {
    if (!hasNext.value) {
        return;
    }
    getOSSList('next');
};

const currentAccountForm = ref<AccountItem>({} as AccountItem);
const onAdd = (row: AccountItem) => {
    currentAccountForm.value = row;
    addVisible.value = true;
};

const handleSwitchAccount = () => {
    getOSSList('reset');
    getCurrentTemplate();
};

const shortcutCommand = (cmd: string) => {
    if (cmd === 'copy-online-file') {
        copyOnlineFileVisible.value = true;
        return;
    }
    handleFastUrlJump();
};

const handleFastUrlJump = async () => {
    let value = '';
    try {
        const output = await ElMessageBox.prompt('请输入地址', '', {
            confirmButtonText: '前往',
            inputValidator: value => {
                if (!isURL(value)) {
                    return '请输入正确的地址';
                }
                return true;
            }
        });
        value = output.value;
    } catch  {
        return;
    }
    if (!await isUrlAccessable(value)) {
        ElMessage.error('文件不存在，请输入正确的地址');
        return;
    }
    const {pathname} = new URL(value);
    setPath(pathUtil.dirname(pathname));
    getOSSList('reset');
};
</script>
<style lang="scss" scoped>
@use '@/renderer/styles/mixin.scss' as *;

.sidebar {
    height: 100vh;
    width: 60px;
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    padding: 30px 0;
    box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);

    .el-icon {
        margin: 20px auto 0;
        cursor: pointer;
        padding: 8px;
        border-radius: 50%;
        overflow: hidden;

        &:hover {
            background: #e1e1e1;
        }

        &:first-child {
            margin-top: 0;
        }
    }
}

.cont {
    padding: 10px 10px 0;
    display: flex;
    flex-direction: column;
}

@keyframes infiniteUp {

    from,
    to {
        transform: 0;
    }

    33% {
        transform: translate(0, -100%);
    }

    66% {
        transform: translate(0, 100%);
    }
}

@keyframes infiniteDown {

    from,
    to {
        transform: 0;
    }

    33% {
        transform: translate(0, 100%);
    }

    66% {
        transform: translate(0, -100%);
    }
}

.animated {
    &.up {
        animation: infiniteUp 1.5s linear infinite;
    }

    &.down {
        animation: infiniteDown 1.5s linear infinite;
    }
}

.el-link+.el-link {
    margin-left: 10px;
}

.file-name {
    cursor: pointer;

    &:hover,
    &.active {
        color: #409eff;
    }
}

.other-wrap {
    flex: 1;
    overflow: auto;
    display: flex;
    flex-direction: column;
}

.preview-switch {
    display: inline-flex;
    align-items: center;
    margin-left: 10px;
    vertical-align: middle;
    height: 32px;
    width: 90px;
    border-radius: 16px;
    background: #eee;

    .preview-icon {
        cursor: pointer;
        border-radius: 16px;
        color: #909399;
        width: 50%;
        height: 32px;

        &:hover {
            background: #e1e1e1;
        }

        &.active {
            background: #409eff;
            color: #fff;
        }
    }
}

.pic-wrap {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 16px;
    padding: 10px 0;
    overflow: auto;
}

.pic-item {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    padding: 8px;
    border: 1px solid #ebeef5;
    border-radius: 4px;
    cursor: pointer;

    &:hover {
        border-color: #409eff;
    }
}

.pic-content {
    flex: 1;
    min-height: 0;
    overflow: hidden;
}

.pic-img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
}

.pic-name {
    @include textOverflow;
    margin-top: 8px;
    font-size: 12px;
}

.pagination-wrap {
    padding: 10px 0;
    display: flex;
    justify-content: flex-end;
}

.dropdown-icon {
    margin-left: 5px;
    color: #fff;
}

.link-dropdown-icon {
    margin-left: 2px;
}

.wrap {
    min-height: 100%;
    position: relative;

    &.active {
        .layer {
            display: flex;
            position: fixed;
            left: 0;
            top: 0;
            bottom: 0;
            right: 0;
            z-index: 4;
            background: rgba(255, 255, 100, 0.7);
        }

        .tips {
            display: block;
            text-align: center;
            font-size: 20px;
            font-weight: bold;
        }
    }

    .layer {
        display: none;
        pointer-events: none;
    }

    .tips {
        display: none;
    }
}
</style>
<style>
#app {
    height: 100%;
}
</style>
