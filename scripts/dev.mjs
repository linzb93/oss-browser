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
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import net from 'node:net';

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const DEV_SERVER_URL = 'http://127.0.0.1:3344/';

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, args, { cwd = ROOT, env = process.env } = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { cwd, stdio: 'inherit', env, shell: false });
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

async function main() {
    // 1. 前端 dev server
    const devServer = spawn(npmCmd, ['run', 'dev', '--prefix', 'packages/frontend'], {
        cwd: ROOT,
        stdio: 'inherit',
        shell: process.platform === 'win32',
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
    const electron = spawn(electronBin, [ROOT], {
        cwd: ROOT,
        stdio: 'inherit',
        env: { ...process.env, VITE_DEV_SERVER_URL: DEV_SERVER_URL },
    });
    electron.on('exit', (code) => {
        devServer.kill();
        process.exit(code ?? 0);
    });
}

main().catch((error) => {
    console.error('[dev] 启动失败:', error);
    process.exit(1);
});
