import { causeOutsideTotalSchema } from './cause-outside-total.schema.ts';
import { unavailabilityCauseSchema } from './unavailability-cause.schema.ts';

/**
 * Cause that the total unavailability counts.
 */
export const causeInTotalSchema = unavailabilityCauseSchema.exclude(
  causeOutsideTotalSchema.options,
);
