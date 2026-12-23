import { writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import sigx from '@sigx/vite';
import { ssgPlugin } from '@sigx/ssg/vite';

/**
 * For the e2e test: record which modules ended up in which chunk, so it can
 * check that mermaid stays out of the entry without guessing chunk file names.
 */
function chunkReport(): Plugin {
    return {
        name: 'chunk-report',
        applyToEnvironment: (environment) => environment.name === 'client',
        writeBundle(_options, bundle) {
            const file = process.env.CHUNK_REPORT;
            if (!file) return;
            const chunks = Object.values(bundle).flatMap((output) =>
                output.type === 'chunk'
                    ? [{ file: output.fileName, imports: output.imports, modules: output.moduleIds }]
                    : []
            );
            writeFileSync(file, JSON.stringify(chunks));
        },
    };
}

export default defineConfig({
    plugins: [sigx(), ssgPlugin(), chunkReport()],
    oxc: {
        jsx: {
            runtime: 'automatic',
            importSource: 'sigx',
        },
    },
    // mermaid is imported lazily at runtime, so Vite's dependency scanner
    // never sees it — name it for the optimizer explicitly. Without this, dev
    // serves mermaid's CJS dependencies raw (dayjs resolves to a UMD build
    // with no ESM default) and every diagram fails to render in dev.
    optimizeDeps: {
        include: ['mermaid'],
    },
});
