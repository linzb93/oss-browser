<template>
    <el-dialog v-model="imgPreview.visible" :title="dialogTitle" :width="`${imgPreview.width}px`" top="2%">
        <template v-if="type === 'img'">
            <p class="size">图片尺寸：{{ imgPreview.realWidth }} * {{ imgPreview.realHeight }}</p>
            <div class="center" :style="{ backgroundColor: imgPreview.bgColor }">
                <img :src="fileURL" class="img-dialog-preview" />
            </div>
        </template>
        <template v-else-if="type === 'text'">
            <div class="text-dialog-preview">
                {{ textPreview.content }}
            </div>
        </template>
        <template #footer>
            <div class="flexalign-center flexpack-end">
                <el-button @click="requestActions.open('web', fileURL)">在浏览器打开</el-button>
                <el-button type="primary" @click="requestActions.copy(fileURL)">复制地址</el-button>
                <el-dropdown class="ml10" @command="handleCommand">
                    <span class="curp">
                        更多功能
                        <el-icon class="ml5">
                            <arrow-down />
                        </el-icon>
                    </span>
                    <template #dropdown>
                        <el-dropdown-item command="forceRefresh">强制刷新</el-dropdown-item>
                        <el-dropdown-item command="changeBgColor">背景色替换</el-dropdown-item>
                    </template>
                </el-dropdown>
            </div>
        </template>
    </el-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { usePreview } from '@/renderer/hooks/service/usePreview';
import { requestActions } from '@/renderer/utils/request';
import { ArrowDown } from '@element-plus/icons-vue';
const { imgPreview, textPreview, changeBgColor } = usePreview();

const props = defineProps({
    type: {
        type: String,
        default: 'img',
    },
    domain: {
        type: String,
        default: '',
    },
});

/**
 * 计算文件 URL，根据类型
 */
const fileURL = computed(() => {
    if (props.type === 'img') {
        return `${imgPreview.value.url}`;
    }
    if (props.type === 'text') {
        return `${textPreview.value.content}`;
    }
    return '';
});

/**
 * 计算对话框标题，根据类型
 */
const dialogTitle = computed(() => {
    if (props.type === 'img') {
        return '图片预览';
    }
    if (props.type === 'text') {
        return '文本预览';
    }
    return '';
});

const handleCommand = (cmd: string) => {
    switch(cmd) {
        case 'forceRefresh':
            imgPreview.value.url = `imgPreview.value.url?timeStamp=${Date.now()}`;
            break;
        case 'changeBgColor':
            changeBgColor();
            break;
        default:
            break;
    }
};
</script>
<style lang="scss" scoped>
.center {
    text-align: center;
    border-radius: 4px;
}
.img-dialog-preview {
    max-width: 100%;
    border-radius: 4px;
}
.file-content {
    max-height: 50vh;
    overflow: auto;
    word-break: break-all;
}
</style>
