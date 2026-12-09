import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

const ROOT = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    plugins: [
        // 与被测代码保持一致：NestJS 的装饰器元数据需要 swc 生成
        swc.vite({
            jsc: {
                parser: { syntax: 'typescript', decorators: true },
                transform: {
                    legacyDecorator: true,
                    decoratorMetadata: true,
                    useDefineForClassFields: false,
                },
                target: 'es2022',
            },
            module: { type: 'es6' },
        }),
    ],
    resolve: {
        alias: {
            '@': resolve(ROOT, 'src'),
            '@oss-browser/shared': resolve(ROOT, '../shared/src/index.ts'),
        },
    },
    test: {
        environment: 'node',
        include: ['src/**/*.{test,spec}.{ts,tsx}'],
    },
});
