/**
 * End-to-end build test: builds `examples/basic` through the real @sigx/ssg
 * production pipeline and asserts on the emitted files.
 *
 * This is the only test that exercises the part unit tests cannot see — that
 * the plugin's figure shell survives the real markdown pipeline, MDX
 * compilation and SSR, that other fences come out untouched, and that mermaid
 * stays out of the entry chunk.
 *
 * Requires `packages/mermaid/dist` (the example resolves `@sigx/mermaid`
 * through the workspace link's exports map). CI builds first; the suite skips
 * with a notice otherwise.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const PKG_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const REPO_ROOT = path.resolve(PKG_ROOT, '../..');
const EXAMPLE_DIR = path.join(REPO_ROOT, 'examples', 'basic');
const DIST = path.join(EXAMPLE_DIR, 'dist');
const CHUNK_REPORT = path.join(os.tmpdir(), `sigx-mermaid-chunks-${process.pid}.json`);

interface Chunk {
    file: string;
    imports: string[];
    modules: string[];
}

const distBuilt = fs.existsSync(path.join(PKG_ROOT, 'dist', 'ssg.js'));
if (!distBuilt) {
    console.warn('[example-e2e] packages/mermaid/dist not built — skipping e2e build test (run `pnpm build` first)');
}

function read(...segments: string[]): string {
    return fs.readFileSync(path.join(DIST, ...segments), 'utf-8');
}

describe.skipIf(!distBuilt)('examples/basic — end-to-end production build', () => {
    let home = '';
    let second = '';

    beforeAll(async () => {
        fs.rmSync(DIST, { recursive: true, force: true });
        await execFileAsync(process.execPath, ['build.mjs'], {
            cwd: EXAMPLE_DIR,
            timeout: 300_000,
            env: { ...process.env, CHUNK_REPORT },
        });
        home = read('index.html');
        second = read('second', 'index.html');
    }, 320_000);

    it('emits the figure shell for a mermaid fence', () => {
        expect(home).toContain('<figure class="sigx-mermaid" data-sigx-mermaid=""');
        expect(home).toContain('class="sigx-mermaid-source"');
    });

    it('keeps the diagram source in the HTML as the no-JS fallback', () => {
        // Escaped, because it went through MDX and the SSR serializer — this is
        // the text the client enhancer reads back out.
        expect(home).toContain('Payment --&gt;|authorised| Confirm');
    });

    it('lifts the fence `title=` meta into a caption', () => {
        expect(home).toContain('<figcaption class="sigx-mermaid-caption">Checkout</figcaption>');
        expect(home).toContain('data-mermaid-title="Checkout"');
        // …and a fence without the meta gets none.
        expect(home.match(/sigx-mermaid-caption/g)?.length).toBe(2);
    });

    it('claims mermaid fences and nothing else', () => {
        // The page also has a .ts fence. It must come out untouched by us and
        // fully rendered by whatever the site uses for code — proof the plugin
        // does not over-claim.
        expect(home).toContain('code-window');
        const figure = /<figure class="sigx-mermaid"[\s\S]*?<\/figure>/.exec(home)?.[0] ?? '';
        expect(figure).not.toContain('code-window');
        expect(figure).not.toContain('language-mermaid');
    });

    it('renders every diagram on a page, and on other pages', () => {
        // flowchart + sequence + state + pie — but not the .ts fence.
        expect(home.match(/data-sigx-mermaid/g)?.length).toBe(4);
        expect(second).toContain('data-sigx-mermaid');
    });

    it('ships an invalid diagram as source rather than failing the build', () => {
        expect(second).toContain('this is not )( valid mermaid');
    });

    it('keeps mermaid out of the entry chunk', () => {
        const chunks: Chunk[] = JSON.parse(fs.readFileSync(CHUNK_REPORT, 'utf-8'));
        fs.rmSync(CHUNK_REPORT, { force: true });
        const byFile = new Map(chunks.map((chunk) => [chunk.file, chunk]));
        const hasMermaid = (chunk: Chunk) =>
            chunk.modules.some((id) => /\/node_modules\/(mermaid|@mermaid-js)\//.test(id.replace(/\\/g, '/')));

        // Everything a page loads up front: the scripts and preloads it names,
        // plus whatever those import statically.
        const eager = new Set<string>();
        const visit = (file: string) => {
            const chunk = byFile.get(file);
            if (!chunk || eager.has(file)) return;
            eager.add(file);
            chunk.imports.forEach(visit);
        };
        for (const [, file] of home.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)) visit(file);

        expect(eager.size, 'the page should load an entry chunk').toBeGreaterThan(0);
        // Not vacuous: mermaid is in the build, in chunks loaded on demand.
        expect(chunks.some(hasMermaid)).toBe(true);
        // ~200 kB gzipped that only a reader who scrolls to a diagram should pay for.
        expect([...eager].filter((file) => hasMermaid(byFile.get(file)!))).toEqual([]);
    });
});
