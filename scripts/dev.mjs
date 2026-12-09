#!/usr/bin/env node
/**
 * 开发模式启动脚本（monorepo 版）。
 *
 * 目标：把「前端 dev server + 主进程」在本机串起来：
 * 1. 启动 packages/frontend 的 Vite dev server（127.0.0.1:3344）；
 * 2. 构建一次 packages/backend（main + preload），产物在 packages/backend/dist；
 * 3. 用 Electron 启动主进程，并通过 VITE_DEV_SERVER_URL 让它加载 dev server 的页面。
 *
 * 说明：这是便捷脚本，不追求主进程热更新；改后端代码后重新执行 npm run dev 即可。
 * 生产构建请使用 `npm run build`。
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import net from 'node:net';

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const DEV_SERVER_URL = 'http://127.0.0.1:3344/';

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
/**
 * npm 在 Windows 上是 `npm.cmd` 包装脚本，Node 18.20+/20.12+ 出于 CVE-2024-27980 的修复
 * 禁止在 `shell: false` 下直接启动 .cmd/.bat（会同步抛 `spawn EINVAL`），
 * 因此 Windows 上一律走 shell。
 */
const needsShell = process.platform === 'win32';

/**
 * 结束子进程（Windows 上要连子进程树一起结束）。
 *
 * 通过 shell 启动的 `npm run dev` 实际链路是 cmd.exe → npm → node(vite)，
 * 只 kill 直接子进程会留下 vite 孙进程继续占着 3344 端口，因此 Windows 上用
 * `taskkill /T` 整棵树一起杀。
 * @param {import('node:child_process').ChildProcess | undefined} child 子进程
 */
function killTree(child) {
    if (!child || child.killed || child.exitCode !== null) {
        return;
    }
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        return;
    }
    child.kill();
}

function run(command, args, { cwd = ROOT, env = process.env } = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { cwd, stdio: 'inherit', env, shell: needsShell });
        child.on('error', reject);
        child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} 退出码 ${code}`))));
    });
}

function waitForPort(host, port, timeoutMs = 30000) {
    const start = Date.now();
    return new Promise((resolve, reject) => {
        const tryOnce = () => {
            const socket = net.connect({ host, port });
            socket.once('connect', () => {
                socket.destroy();
                resolve();
            });
            socket.once('error', () => {
                socket.destroy();
                if (Date.now() - start > timeoutMs) {
                    reject(new Error(`等待 ${host}:${port} 超时`));
                } else {
                    setTimeout(tryOnce, 300);
                }
            });
        };
        tryOnce();
    });
}

/**
 * 前端 dev server 子进程，启动失败时需要在 catch 里一并收掉，
 * 否则它会继续占着 3344 端口，导致下次启动的行为不可预期。
 */
let devServer;

async function main() {
    // 1. 前端 dev server
    devServer = spawn(npmCmd, ['run', 'dev', '--prefix', 'packages/frontend'], {
        cwd: ROOT,
        stdio: 'inherit',
        shell: needsShell,
    });
    devServer.on('exit', (code) => {
        if (code) process.exitCode = code;
        process.exit(code ?? 0);
    });

    await waitForPort('127.0.0.1', 3344);
    console.log('[dev] 前端 dev server 已就绪：', DEV_SERVER_URL);

    // 2. 构建后端（main + preload）
    await run(npmCmd, ['run', 'build', '--prefix', 'packages/backend']);

    // 3. 启动 Electron 主进程
    const mainEntry = resolvePath(ROOT, 'packages/backend/dist/main/index.js');
    if (!existsSync(mainEntry)) {
        throw new Error(`缺少主进程产物：${mainEntry}`);
    }
    const electronBin = require('electron');
    /**
     * 启动 GUI 前必须清掉 `ELECTRON_RUN_AS_NODE`。
     *
     * 该变量会让 electron 以「纯 Node 模式」运行：`import ... from 'electron'`
     * 拿不到 BrowserWindow/app 等导出，主进程会直接崩溃、窗口不会出现。
     * 有些终端或工具链会全局设置它，所以这里显式删除，保证 npm run dev 在任何环境都能弹出窗口。
     */
    const electronEnv = { ...process.env, VITE_DEV_SERVER_URL: DEV_SERVER_URL };
    delete electronEnv.ELECTRON_RUN_AS_NODE;
    const electron = spawn(electronBin, [ROOT], {
        cwd: ROOT,
        stdio: 'inherit',
        env: electronEnv,
    });
    electron.on('exit', (code) => {
        killTree(devServer);
        process.exit(code ?? 0);
    });
}

main().catch((error) => {
    console.error('[dev] 启动失败:', error);
    // 失败时把已经拉起来的 dev server 整棵树一起收掉，避免它变成孤儿进程占着端口
    killTree(devServer);
    process.exit(1);
});
