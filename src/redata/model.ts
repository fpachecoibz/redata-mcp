import { z } from 'zod';

/**
 * Electricity system: a part of the grid that is balanced on its own.
 */
const systemSchema = z.enum(['mainland', 'canary_islands', 'balearic_islands', 'ceuta', 'melilla']);

// The Canary and Balearic Islands, Ceuta and Melilla are only electricity systems, because as such they
// have daily data too.
/**
 * Autonomous community.
 */
const communitySchema = z.enum([
  'andalusia',
  'aragon',
  'asturias',
  'basque_country',
  'cantabria',
  'castile_and_leon',
  'castilla_la_mancha',
  'catalonia',
  'extremadura',
  'galicia',
  'la_rioja',
  'madrid',
  'murcia',
  'navarre',
  'valencian_community',
]);

/**
 * Autonomous community.
 */
export type Community = z.infer<typeof communitySchema>;

/**
 * Part of Spain.
 */
export const regionSchema = z
  .enum(['spain', ...systemSchema.options, ...communitySchema.options])
  .describe('Part of Spain.');

/**
 * Part of Spain.
 */
export type Region = z.infer<typeof regionSchema>;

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

/**
 * Range of days, in Madrid time.
 */
export const periodSchema = z
  .object({
    /**
     * First day, as YYYY-MM-DD.
     */
    start: z.iso.date().describe('First day, as YYYY-MM-DD.'),

    /**
     * Last day, included, as YYYY-MM-DD.
     */
    end: z.iso.date().describe('Last day, included, as YYYY-MM-DD.'),
  })
  .refine(({ start, end }) => start <= end, { error: '"end" must not be before "start".' })
  .describe('Range of days, in Madrid time.');

/**
 * Range of days, in Madrid time.
 */
export type Period = Readonly<z.infer<typeof periodSchema>>;

/**
 * Size of each point.
 */
export const granularitySchema = z.enum(['day', 'month', 'year']).describe('Size of each point.');

/**
 * Size of each point.
 */
export type Granularity = z.infer<typeof granularitySchema>;

/**
 * Start of a point, in ISO 8601 with the Madrid offset.
 */
export const timeSchema = z.iso
  .datetime({ offset: true })
  .describe('Start of the point, in ISO 8601 with the Madrid offset.');

/**
 * Parts of a period with no data, in order.
 */
export const missingSchema = z
  .array(periodSchema)
  .describe(
    'Parts of the period with no data, such as future dates or months not published yet. Empty when nothing is missing.',
  );

/**
 * What every area of the gateway is asked for.
 */
export type Query = Readonly<{
  /**
   * Part of Spain the data is about.
   */
  region: Region;

  /**
   * Range of days the data covers.
   */
  period: Period;

  /**
   * Size of each point.
   */
  granularity: Granularity;
}>;
