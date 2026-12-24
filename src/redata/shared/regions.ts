import { communitySchema } from './community.schema.ts';
import type { Community } from './community.schema.ts';
import { regionSchema } from './region.schema.ts';
import type { Region } from './region.schema.ts';

/**
 * Tells whether a region is an autonomous community.
 *
 * @param region - Region to check.
 * @returns Whether it is one.
 */
export const isCommunity = (region: Region): region is Community =>
  communitySchema.safeParse(region).success;

/**
 * Regions that are not autonomous communities: Spain and its electricity systems.
 */
export const widerRegions = regionSchema.exclude(communitySchema.options).options;
