/**
 * Against the real mermaid, not a mock: that mermaid 13 really returns the
 * warnings this package relies on to say an option was ignored or changed.
 * mermaid 13 renders without a DOM; 11 and 12 need a browser, so this skips
 * there.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import mermaid from 'mermaid';
import { loadMermaid, renderDiagram, resetMermaidLoader } from '../render';
import { resetMermaidConfig } from '../config';

const { version } = createRequire(import.meta.url)('mermaid/package.json') as { version: string };
const major = Number(version.split('.')[0]);

const SOURCE = 'flowchart TD\n A-->B\n click A callback "tip"';

describe.skipIf(major < 13)('mermaid 13', () => {
    afterEach(() => {
        resetMermaidLoader();
        resetMermaidConfig();
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

    const logged = () => vi.mocked(console.warn).mock.calls.map((call) => String(call[0]));

    it.each(['sandbox', 'antiscript'] as const)('says that securityLevel %s is now strict, even in production', async (securityLevel) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubEnv('NODE_ENV', 'production');
        await renderDiagram(SOURCE, { securityLevel });
        await renderDiagram(SOURCE, { securityLevel });
        expect(logged()).toHaveLength(1);
        expect(logged()[0]).toContain('SECURITY_LEVEL');
    });

    it('reports ignored options and click callbacks outside production', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        await renderDiagram(SOURCE, { config: { htmlLabels: true, look: 'neo', themeCSS: 'a{}' } });
        const all = logged().join('\n');
        expect(all).toContain('htmlLabels');
        expect(all).toContain('LOOK_REMOVED');
        expect(all).toContain('themeCSS');
        expect(all).toContain('CALLBACK_IGNORED');
    });

    it('has the plugin registry `plugins` needs', async () => {
        const api = await loadMermaid();
        expect(typeof api.registerPlugins).toBe('function');
        expect(api).toBe(mermaid);
    });
});
