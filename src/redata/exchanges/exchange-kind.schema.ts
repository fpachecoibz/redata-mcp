import { z } from 'zod';

/**
 * What the figures of the exchanges measure: the electricity that crossed the border, or the one
 * that was agreed to be exchanged.
 */
export const exchangeKindSchema = z
  .enum(['physical', 'scheduled'])
  .describe(
    'What the figures measure. "physical": electricity that crossed the border. "scheduled": electricity that was agreed to be exchanged.',
  );

/**
 * What the figures of the exchanges measure: the electricity that crossed the border, or the one
 * that was agreed to be exchanged.
 */
export type ExchangeKind = z.infer<typeof exchangeKindSchema>;
