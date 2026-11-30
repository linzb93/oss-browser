#!/usr/bin/env node
/**
 * 统一的 electron-vite 构建入口。
 *
 * electron-vite 的 CLI 没有“只构建主进程 / 只构建渲染进程”的参数，所以这里把
 * 构建目标通过环境变量传给 electron.vite.config.ts，由配置决定返回哪些构建项。
 *
 * 用 Node 脚本设置环境变量（而不是 `ELECTRON_VITE_BUILD_TARGET=ui electron-vite build`），
 * 是为了同时兼容 Windows 与 macOS 的 shell。
 *
 * 用法：node scripts/build.mjs <all|main|ui>
 *   all  = 主进程 + 预加载脚本 + 渲染进程
 *   main = 主进程 + 预加载脚本（产物在 dist-electron/）
 *   ui   = 渲染进程（产物在 dist/）
 */
import { copyFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'electron-vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 渲染进程缓存库：构建时被 external，不进入 bundle，
 * 由 index.html 以 <script> 引入，因此需要复制到 dist/lib 一并发布。
 */
const STATIC_LIBS = [
    { file: 'vue.runtime.global.prod.js', source: 'scripts/lib/vue.runtime.global.prod.js' },
    { file: 'element-plus.full.js', source: 'scripts/lib/element-plus.full.js' },
];
const STATIC_LIB_DIST = resolve(ROOT, 'dist/lib');

const VALID_TARGETS = ['all', 'main', 'ui'];
const target = process.argv[2] ?? 'all';

if (!VALID_TARGETS.includes(target)) {
    console.error(`[build] 未知构建目标：${target}，可选值：${VALID_TARGETS.join(' / ')}`);
    process.exit(1);
}

/** 渲染进程构建前先确认缓存库存在，避免打出一个运行时 404 的包。 */
function ensureStaticLibs() {
    const missing = STATIC_LIBS.filter(({ source }) => !existsSync(resolve(ROOT, source)));
    if (missing.length > 0) {
        throw new Error(
            `缺少渲染进程缓存库：${missing.map(({ source }) => source).join('、')}\n` +
                '请先从 CDN 下载到 scripts/lib（见 electron.vite.config.ts 的 STATIC_LIBS）。',
        );
    }
}

/** 构建结束后把缓存库复制到 dist/lib，供 index.html 以相对路径加载。 */
async function copyStaticLibs() {
    await mkdir(STATIC_LIB_DIST, { recursive: true });
    await Promise.all(
        STATIC_LIBS.map(({ file, source }) =>
            copyFile(resolve(ROOT, source), resolve(STATIC_LIB_DIST, file)),
        ),
    );
    console.log(
        `[build] 已复制缓存库到 dist/lib：${STATIC_LIBS.map(({ file }) => file).join('、')}`,
    );
}

process.env.ELECTRON_VITE_BUILD_TARGET = target;

try {
    if (target !== 'main') {
        ensureStaticLibs();
    }

    // 按目标构建时配置里必然缺少另外两部分，关闭 electron-vite 的“config is missing”提示。
    await build({ ignoreConfigWarning: target !== 'all' });

    if (target !== 'main') {
        await copyStaticLibs();
    }
} catch (error) {
    console.error(`[build] ${target} 构建失败`);
    console.error(error);
    process.exit(1);
}
