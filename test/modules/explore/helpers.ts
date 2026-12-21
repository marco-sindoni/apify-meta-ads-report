import type { DatasetProfile, Place } from '../../../src/data/types.js';
import { runExplore } from '../../../src/modules/explore/index.js';
import { ExploreParamsSchema, type ExploreParams } from '../../../src/modules/explore/params.js';
import type { CollectionInfo } from '../../../src/modules/types.js';
import { fullProfile } from '../helpers.js';

export const exploreParams = (raw: Record<string, unknown> = {}): ExploreParams => ExploreParamsSchema.parse(raw);

export const runWith = (
    places: readonly Place[],
    raw: Record<string, unknown> = {},
    profile: DatasetProfile = fullProfile(),
    collection?: CollectionInfo,
) => runExplore(places, exploreParams(raw), { profile, ...(collection ? { collection } : {}) });
