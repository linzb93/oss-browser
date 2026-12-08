import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig, type Plugin } from 'vite';
import importToCDN from 'vite-plugin-cdn-import';

/**
 * 本项目目录（packages/frontend）。
 *
 * 配置文件按 ESM 执行（package.json 是 `type: module`），
 * 所以用 import.meta.url 推导目录，而不是 __dirname。
 */
const ROOT = dirname(fileURLToPath(import.meta.url));

/** 仓库根目录（monorepo 根，scripts/ 与 packages/ 都在这里） */
const WORKSPACE_ROOT = resolve(ROOT, '../..');

/** 运行时第三方库的源文件目录（仓库根目录下的 scripts/lib） */
const STATIC_LIB_SRC_DIR = resolve(WORKSPACE_ROOT, 'scripts/lib');

/** 构建产物目录：packages/frontend/dist */
const OUT_DIR = resolve(ROOT, 'dist');

/** 运行时库在产物中的落点：packages/frontend/dist/lib */
const STATIC_LIB_OUT_DIR = resolve(OUT_DIR, 'lib');

/**
 * 渲染进程使用的第三方运行时库。
 *
 * 这些库体积大、几乎不随业务代码变动，因此不参与每次 Vite 打包：
 * - 构建时由 vite-plugin-cdn-import 把它们 external 成全局变量（Vue / ElementPlus）；
 * - 构建结束后由下面的 staticLibsPlugin 把 scripts/lib 下的文件复制到 dist/lib；
 * - index.html 里注入的 <script> 会先加载它们，再执行渲染进程 bundle。
 *
 * path 相对于 dist 根目录，prodUrl 负责拼接成 `./lib/xxx.js`，
 * 这样 Electron 用 file:// 加载 dist/index.html 时也能找到文件。
 */
const STATIC_LIBS = [
    { name: 'vue', var: 'Vue', path: 'lib/vue.runtime.global.prod.js' },
    { name: 'element-plus', var: 'ElementPlus', path: 'lib/element-plus.full.js' },
];

/**
 * 构建结束后把 scripts/lib 下的运行时库复制到 dist/lib。
 *
 * 源文件是仓库根目录里的固定文件（不是 npm 依赖），缺少它产物会加载失败，
 * 所以在 buildStart 阶段就先校验，尽早以明确的错误信息中断构建。
 */
function staticLibsPlugin(): Plugin {
    return {
        name: 'oss-browser:static-libs',
        apply: 'build',
        buildStart() {
            const missing = STATIC_LIBS.map((lib) => basename(lib.path)).filter(
                (fileName) => !existsSync(resolve(STATIC_LIB_SRC_DIR, fileName)),
            );

            if (missing.length > 0) {
                throw new Error(
                    `[static-libs] 缺少运行时库文件：${missing.join(', ')}；` +
                        `期望位于 ${STATIC_LIB_SRC_DIR}`,
                );
            }
        },
        closeBundle() {
            mkdirSync(STATIC_LIB_OUT_DIR, { recursive: true });

            for (const lib of STATIC_LIBS) {
                const fileName = basename(lib.path);
                copyFileSync(
                    resolve(STATIC_LIB_SRC_DIR, fileName),
                    resolve(STATIC_LIB_OUT_DIR, fileName),
                );
            }
        },
    };
}

/**
 * 创建 CDN 插件。
 *
 * vite-plugin-cdn-import 会按 `process.cwd()/node_modules/<name>/package.json` 读取依赖版本，
 * 读不到就直接抛错（即使我们的 path 里并不使用 `{version}`）。
 * monorepo 里依赖既可能被包管理器链接到包目录，也可能只存在于仓库根的 node_modules，
 * 因此这里挑一个能解析到依赖的目录，仅在创建插件期间临时切换 cwd，随后立刻还原。
 */
function createCdnPlugin() {
    const cwd = process.cwd();
    const canResolve = (dir: string) =>
        STATIC_LIBS.every((lib) =>
            existsSync(resolve(dir, 'node_modules', lib.name, 'package.json')),
        );

    const options = {
        modules: STATIC_LIBS,
        prodUrl: './{path}',
        // 本地 file:// 加载，不需要 CORS 模式的 crossorigin 属性；
        // 追加到 </head> 前，确保 CSP meta 先于这些脚本生效。
        generateScriptTag: () => ({
            attrs: { crossorigin: false },
            injectTo: 'head' as const,
        }),
    };

    const resolvableDir = [cwd, ROOT, WORKSPACE_ROOT].find(canResolve);
    if (!resolvableDir || resolvableDir === cwd) {
        return importToCDN(options);
    }

    process.chdir(resolvableDir);
    try {
        return importToCDN(options);
    } finally {
        process.chdir(cwd);
    }
}

export default defineConfig(({ command, mode }) => {
    // 只有生产构建才把 vue / element-plus 换成全局变量；
    // 开发模式（serve）不启用 CDN 插件，仍由 Vite 正常预构建，热更新不受影响。
    const isBuild = command === 'build';
    // 仅 `npm run report` 时生成体积分析报告
    const isReport = mode === 'report';

    return {
        root: ROOT,
        // Electron 通过 file:// 加载 dist/index.html，必须使用相对路径
        base: './',
        resolve: {
            alias: {
                // 代码里 `@/` 指向当前项目的 src 目录
                '@': resolve(ROOT, 'src'),
                // shared 是纯类型包，直接指向源码入口，不依赖其构建产物
                '@oss-browser/shared': resolve(WORKSPACE_ROOT, 'packages/shared/src/index.ts'),
            },
        },
        plugins: [
            vue(),
            // 生产构建把 vue / element-plus 从 bundle 中剔除，改为引用
            // dist/lib 下的本地文件（脚本标签由插件注入 index.html）。
            isBuild && createCdnPlugin(),
            isReport &&
                visualizer({
                    open: true, // 打包完成后自动打开分析页面
                    filename: 'stats.renderer.html',
                    gzipSize: true,
                    brotliSize: true,
                    title: 'Bundle Analysis - renderer',
                }),
            staticLibsPlugin(),
        ],
        build: {
            outDir: OUT_DIR,
            emptyOutDir: true,
            minify: 'esbuild',
        },
        server: {
            host: '127.0.0.1',
            port: 3344,
            // 端口被占用时直接失败，避免主进程加载到错误的地址
            strictPort: true,
        },
    };
});
