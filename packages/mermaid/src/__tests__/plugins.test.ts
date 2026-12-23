import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
    initialize: vi.fn(),
    render: vi.fn(async () => ({ svg: '<svg></svg>' })),
    registerPlugins: vi.fn(async (_plugins: unknown[]) => {}) as
        | undefined
        | ReturnType<typeof vi.fn>,
}));
vi.mock('mermaid', () => ({ default: api }));

import { renderDiagram, resetMermaidLoader } from '../render';
import { configureMermaid, resetMermaidConfig } from '../config';

describe('plugins', () => {
    const plugin = { id: 'interactions' };

    beforeEach(() => {
        resetMermaidLoader();
        resetMermaidConfig();
        vi.restoreAllMocks();
        api.render.mockClear();
        api.registerPlugins = vi.fn(async () => {});
    });

    it('registers them once, before the first render', async () => {
        const plugins = vi.fn(async () => [plugin]);
        configureMermaid({ plugins });
        await Promise.all([renderDiagram('graph TD'), renderDiagram('graph LR')]);
        expect(plugins).toHaveBeenCalledTimes(1);
        expect(api.registerPlugins).toHaveBeenCalledExactlyOnceWith([plugin]);
        expect(vi.mocked(api.registerPlugins!).mock.invocationCallOrder[0]).toBeLessThan(
            api.render.mock.invocationCallOrder[0]
        );
    });

    it('still renders when a plugin fails to load', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        configureMermaid({ plugins: () => Promise.reject(new Error('offline')) });
        await expect(renderDiagram('graph TD')).resolves.toEqual({ svg: '<svg></svg>' });
        expect(error).toHaveBeenCalled();
    });

    it('ignores them on mermaid 11 and 12, without loading them', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        api.registerPlugins = undefined;
        const plugins = vi.fn(() => [plugin]);
        configureMermaid({ plugins });
        await renderDiagram('graph TD');
        expect(plugins).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('mermaid 13'));
    });
});
