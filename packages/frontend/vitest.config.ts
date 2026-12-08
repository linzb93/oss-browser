import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

/**
 * 本项目目录（packages/frontend）。
 *
 * 配置文件按 ESM 执行（package.json 是 `type: module`），
 * 所以用 import.meta.url 推导目录，而不是 __dirname。
 */
const ROOT = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    plugins: [vue()],
    resolve: {
        alias: {
            '@': resolve(ROOT, 'src'),
            // 与 vite.config.ts 保持一致：直接指向 shared 的源码入口，
            // 这样不需要先构建 shared 也能跑测试。
            '@oss-browser/shared': resolve(ROOT, '../shared/src/index.ts'),
        },
    },
    test: {
        // 默认 Node 环境；需要 DOM 的组件测试在文件顶部用
        // `// @vitest-environment jsdom` 单独声明。
        environment: 'node',
        include: ['src/**/*.{test,spec}.{ts,tsx}'],
    },
});
