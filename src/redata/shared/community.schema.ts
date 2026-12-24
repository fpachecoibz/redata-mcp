import { z } from 'zod';

/**
 * Autonomous community.
 */
export const communitySchema = z.enum([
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
