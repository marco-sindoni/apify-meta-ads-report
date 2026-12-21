import { compose, type ComposeInput } from '../../src/compose/index.js';
import type { AcceptedResult } from '../../src/data/types.js';
import { curious } from '../modules/helpers.js';
import { FakeLlm, selection, type Scripted } from './fake-llm.js';

/** Real rows (120 ads, 19 pages), report in Italian and in English. */
export const italian = curious('it');
export const english = curious('en');

/** Scripted choice: the longest-running ads of one advertiser. */
export const gymshark = selection([{ module: 'longevity', params: { advertisers: ['Gymshark'], minDays: 30 } }]);

/** Runs the composition with scripted answers; keeps the log lines. */
export async function composeWith(
    script: Scripted[],
    question?: string,
    data: AcceptedResult = italian,
    extra: Partial<ComposeInput> = {},
) {
    const llm = new FakeLlm(script);
    const lines: { message: string; data?: Record<string, unknown> | undefined }[] = [];
    const composition = await compose({
        ...(question === undefined ? {} : { question }),
        ads: data.ads,
        quality: data.quality,
        llm,
        logger: { info: (message, info) => lines.push({ message, data: info }) },
        ...extra,
    });
    return { composition, llm, lines };
}
