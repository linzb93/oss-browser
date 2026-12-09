import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import swc from 'unplugin-swc';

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

/**
 * NestJS 的依赖注入依赖 `emitDecoratorMetadata` 产出的 `design:paramtypes`，
 * 而 vite 内置的 esbuild 不支持它，因此这里用 swc 接管 TS 转换（在 esbuild 之前执行）。
 */
const decoratorPlugin = swc.vite({
    jsc: {
        parser: {
            syntax: 'typescript',
            decorators: true,
        },
        transform: {
            legacyDecorator: true,
            decoratorMetadata: true,
            // 与根 tsconfig 的 useDefineForClassFields: false 保持一致，
            // 否则类字段的初始化语义会变，装饰器拿不到预期的原型
            useDefineForClassFields: false,
        },
        target: 'es2022',
    },
    module: {
        type: 'es6',
    },
});

export default defineConfig(({ mode }) => {
    if (mode === 'preload') {
        // 预加载脚本：输出 CJS 内容（扩展名 .mjs），external 仅 electron 与 Node 内置模块。
        return {
            resolve: { alias },
            plugins: [decoratorPlugin],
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
        plugins: [decoratorPlugin],
        /**
         * vite 默认把主进程当作「客户端」环境构建，会把 `process.env` 整体替换成 `{}`，
         * 于是 `process.env.VITE_DEV_SERVER_URL` 在产物里恒为 undefined，
         * 开发模式下窗口会退化成加载 packages/frontend/dist 里的旧产物。
         * 主进程跑在 Node 里，`process.env` 本来就可用，这里显式声明为恒等替换保留它。
         */
        define: {
            'process.env': 'process.env',
        },
        build: {
            outDir: resolve(ROOT, 'dist/main'),
            emptyOutDir: true,
            target: 'node22',
            minify: false,
            sourcemap: false,
            rollupOptions: {
                input: resolve(ROOT, 'src/main.ts'),
                external: [...runtimeDeps, 'electron', ...nodeBuiltins],
                output: {
                    format: 'es',
                    entryFileNames: 'index.js',
                },
            },
        },
    };
});
