import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const ROOT = dirname(fileURLToPath(import.meta.url));

const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf-8')) as {
    dependencies?: Record<string, string>;
};

// Node 内置模块：带 node: 前缀与不带前缀的都加入 external，避免被打进产物。
const nodeBuiltins = [...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

// 主进程需要保持 external 的运行时依赖：package.json 的 dependencies（electron-builder 从
// node_modules 收集），但排除 @oss-browser/shared —— 它指向源码且是纯类型，需要内联进产物。
const runtimeDeps = Object.keys(pkg.dependencies ?? {}).filter((dep) => dep !== '@oss-browser/shared');

const alias = {
    '@': resolve(ROOT, 'src'),
    '@oss-browser/shared': resolve(ROOT, '../shared/src/index.ts'),
};

export default defineConfig(({ mode }) => {
    if (mode === 'preload') {
        // 预加载脚本：输出 CJS 内容（扩展名 .mjs），external 仅 electron 与 Node 内置模块。
        return {
            resolve: { alias },
            build: {
                outDir: resolve(ROOT, 'dist/preload'),
                emptyOutDir: true,
                target: 'node22',
                minify: false,
                sourcemap: false,
                rollupOptions: {
                    input: resolve(ROOT, 'src/preload/index.ts'),
                    external: ['electron', ...nodeBuiltins],
                    output: {
                        format: 'cjs',
                        entryFileNames: 'index.mjs',
                    },
                },
            },
        };
    }

    // 主进程（mode 默认为 main）：输出 ESM。
    return {
        resolve: { alias },
        build: {
            outDir: resolve(ROOT, 'dist/main'),
            emptyOutDir: true,
            target: 'node22',
            minify: false,
            sourcemap: false,
            rollupOptions: {
                input: resolve(ROOT, 'src/bootstrap/index.ts'),
                external: [...runtimeDeps, 'electron', ...nodeBuiltins],
                output: {
                    format: 'es',
                    entryFileNames: 'index.js',
                },
            },
        },
    };
});
