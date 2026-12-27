import { unavailabilityCauseSchema } from './unavailability-cause.schema.ts';

/**
 * Cause that the total unavailability does not count.
 */
export const causeOutsideTotalSchema = unavailabilityCauseSchema.extract([
  'force_majeure_or_third_parties',
]);
