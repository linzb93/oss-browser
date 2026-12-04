#!/usr/bin/env node
/**
 * `npm run build:app` 的包装脚本。
 *
 * electron-builder 26 的依赖收集器会以 info 级别打印一条
 * `duplicate dependency references dependencies=[...]` 日志，数组里是它在
 * npm / pnpm 依赖树中去重掉的 package id。依赖多时这一行会非常长，但只是
 * 说明“这些重复引用已合并”，不影响打包结果。
 *
 * 这里把这一条折叠成一行汇总，其余输出（包括真正的 warn / error）原样透传。
 * 需要看原始完整日志时：
 *   BUILD_APP_VERBOSE=1 npm run build:app
 * 或：
 *   npm run build:app -- --verbose
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cli = require.resolve('electron-builder/cli.js');

const verbose =
    process.env.BUILD_APP_VERBOSE === '1' || process.argv.includes('--verbose');
const args = [
    cli,
    '--config',
    'electron-builder.config.ts',
    '--publish',
    'never',
    ...process.argv.slice(2).filter((arg) => arg !== '--verbose'),
];

const childEnv = { ...process.env, FORCE_COLOR: "3" };
// FORCE_COLOR 与 NO_COLOR 同时存在时 node 会打印告警，且已显式强制着色，删掉 NO_COLOR 免噪。
delete childEnv.NO_COLOR;

const child = spawn(process.execPath, args, {
    stdio: verbose ? 'inherit' : ['inherit', 'pipe', 'pipe'],
    // 必须继承父进程环境变量：electron-builder 的依赖收集器需要 PATH 等变量才能
    // 调用 npm / pnpm 生成依赖树；若这里只给一个对象会整体替换掉 process.env，
    // 导致收集器执行包管理器时找不到 node，输出为空 -> "No JSON content found in output"。
    env: childEnv,
});

let folded = 0;

/**
 * 只折叠 info 级别的 `duplicate dependency references`，
 * 保留 `unresolved duplicate dependency references`（这是真正的 warning）。
 */
function isFoldedLine(line) {
    return (
        line.includes('duplicate dependency references') &&
        !line.includes('unresolved duplicate dependency references')
    );
}

function pipeLines(stream, output) {
    let buffer = '';
    const handleLine = (line) => {
        if (isFoldedLine(line)) {
            folded += 1;
            return;
        }
        output.write(`${line}\n`);
    };

    stream.on('data', (chunk) => {
        buffer += chunk.toString();
        let newlineIndex;
        while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
            handleLine(buffer.slice(0, newlineIndex));
            buffer = buffer.slice(newlineIndex + 1);
        }
    });
    stream.on('end', () => {
        if (buffer.length > 0) {
            handleLine(buffer);
        }
    });
}

if (!verbose) {
    pipeLines(child.stdout, process.stdout);
    pipeLines(child.stderr, process.stderr);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => child.kill(signal));
}

child.on('error', (error) => {
    console.error('[build:app] 启动 electron-builder 失败', error);
    process.exitCode = 1;
});

child.on('close', (code, signal) => {
    if (folded > 0) {
        console.log(
            `[build:app] 已折叠 ${folded} 条 duplicate dependency references 提示` +
                '（依赖去重信息，不影响打包；需要查看请设置 BUILD_APP_VERBOSE=1）',
        );
    }
    process.exitCode = signal ? 1 : (code ?? 1);
});
