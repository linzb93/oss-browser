import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * shared 子项目：纯类型 / 工具库。
 *
 * 只对外暴露一个入口 `src/index.ts`，构建产物输出到本项目的 `dist/`：
 * - `dist/index.js`：Vite library 模式下编译的 ESM 产物（类型在运行时会被擦除）
 * - `dist/index.d.ts` 及 `dist/types/*.d.ts`：由 `tsc -p tsconfig.json` 生成的类型声明
 *
 * frontend / backend 通过包名 `@oss-browser/shared` 引用本项目。
 */
const ROOT = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    resolve: {
        // 代码里 `@/` 指向当前项目的 src 目录
        alias: {
            '@': resolve(ROOT, 'src'),
        },
    },
    build: {
        outDir: resolve(ROOT, 'dist'),
        emptyOutDir: true,
        minify: false,
        sourcemap: false,
        lib: {
            entry: resolve(ROOT, 'src/index.ts'),
            formats: ['es'],
            fileName: () => 'index.js',
        },
    },
});
