import { z } from 'zod';

/**
 * Voltage of the lines of the transmission grid.
 */
export const lineVoltageSchema = z.enum(['400_kv', '220_kv', 'up_to_132_kv']);

/**
 * Voltage of the lines of the transmission grid.
 */
export type LineVoltage = z.infer<typeof lineVoltageSchema>;
