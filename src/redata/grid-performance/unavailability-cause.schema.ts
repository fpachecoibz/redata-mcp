import { z } from 'zod';

/**
 * Cause of the unavailability of part of the transmission grid.
 */
export const unavailabilityCauseSchema = z.enum([
  'preventive_maintenance',
  'other_scheduled_work',
  'corrective_maintenance',
  'unforeseen_circumstances',
  'unclassified',
  'force_majeure_or_third_parties',
]);

/**
 * Cause of the unavailability of part of the transmission grid.
 */
export type UnavailabilityCause = z.infer<typeof unavailabilityCauseSchema>;
