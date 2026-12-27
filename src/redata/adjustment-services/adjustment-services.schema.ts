import { z } from 'zod';

import { missingSchema } from '../shared/missing.schema.ts';
import { periodSchema } from '../shared/period.schema.ts';
import { timeSchema } from '../shared/time.schema.ts';
import { adjustmentServicesGranularitySchema } from './adjustment-services-granularity.schema.ts';

/**
 * Energy of a service in both directions, without prices.
 */
const energyByDirectionSchema = z.object({
  /**
   * Energy upward, in MWh.
   */
  upward: z.number().optional().describe('Energy upward, in MWh. Absent when it has no figure.'),

  /**
   * Energy downward, in MWh, as a positive number.
   */
  downward: z
    .number()
    .optional()
    .describe('Energy downward, in MWh, as a positive number. Absent when it has no figure.'),
});

/**
 * Energy that a service moves in one direction, and its price.
 */
const pricedEnergySchema = z.object({
  /**
   * Energy, in MWh, as a positive number.
   */
  energy: z.number().describe('Energy, in MWh, as a positive number.'),

  /**
   * Average price of that energy, in €/MWh.
   */
  price: z
    .number()
    .optional()
    .describe(
      'Average price of that energy, in €/MWh. Absent when it has no figure. In the summary of several points, absent too when it cannot be averaged exactly: use the prices of the points.',
    ),
});

/**
 * Energy that a service moves in each direction, and its price.
 */
const pricedEnergyByDirectionSchema = z.object({
  /**
   * Energy upward and its price.
   */
  upward: pricedEnergySchema
    .optional()
    .describe(
      'Upward: plants generate more, or consumers use less, than scheduled. The price is what they are paid for it. Absent when it has no figure.',
    ),

  /**
   * Energy downward and its price.
   */
  downward: pricedEnergySchema
    .optional()
    .describe(
      'Downward: plants generate less than scheduled. The price is what they give back for the electricity they stop producing; when it is negative, they are paid to stop. Absent when it has no figure.',
    ),
});

/**
 * Technical constraints.
 */
const technicalConstraintsSchema = z.object({
  /**
   * Energy of all the technical constraints.
   */
  energy: energyByDirectionSchema
    .optional()
    .describe(
      'Energy of all the technical constraints, those of "dailySchedule" and "realTime" together. Absent when it has no figure and, in the summary of several points, absent in a direction when some point has none.',
    ),

  /**
   * Constraints solved in the schedule of the day before.
   */
  dailySchedule: pricedEnergyByDirectionSchema
    .optional()
    .describe(
      'Changes made the day before, to the schedule that comes out of the market. The summary of several points has no prices, because they cannot be averaged exactly: use those of the points, or granularity "year" for a whole year. Absent when no energy was moved or it has no figure, such as one not published yet.',
    ),

  /**
   * Constraints solved on the day itself.
   */
  realTime: pricedEnergyByDirectionSchema
    .optional()
    .describe(
      'Changes made on the day itself, in real time. Absent when no energy was moved or it has no figure, such as one not published yet.',
    ),
});

/**
 * Secondary regulation band.
 */
const secondaryReserveSchema = z.object({
  /**
   * Power kept ready in each direction.
   */
  power: z
    .object({
      /**
       * Power ready to go upward, in MW.
       */
      upward: z
        .number()
        .optional()
        .describe('Power ready to generate more, in MW. Absent when it has no figure.'),

      /**
       * Power ready to go downward, in MW, as a positive number.
       */
      downward: z
        .number()
        .optional()
        .describe(
          'Power ready to generate less, in MW, as a positive number. Absent when it has no figure.',
        ),
    })
    .describe(
      'Power kept ready, as the average of the hours. In the summary of several points, absent in a direction when some point has no figure.',
    ),

  /**
   * Average price of the power kept ready.
   */
  price: z
    .number()
    .optional()
    .describe(
      'Average price of keeping that power ready, not of the energy used from it. Absent when it has no figure, and in the summary of several points, because it cannot be averaged exactly: use those of the points, or granularity "year" for a whole year.',
    ),
});

/**
 * Deviation management and replacement reserves.
 */
const deviationManagementSchema = z.object({
  /**
   * Energy of both directions together, in MWh.
   */
  energy: z
    .number()
    .describe(
      'Energy, in MWh, upward and downward together: there is no figure for each direction.',
    ),

  /**
   * Average price of the energy of both directions.
   */
  averagePrice: z
    .number()
    .optional()
    .describe(
      'Average price of the energy of both directions, in €/MWh. Absent when it has no figure and, in the summary of several points, when some point with energy has none.',
    ),

  /**
   * Average price of the energy upward.
   */
  upwardPrice: z
    .number()
    .optional()
    .describe(
      'Average price of the energy upward, in €/MWh. Absent when it has no figure, and in the summary of several points, because it cannot be averaged exactly: use those of the points, or granularity "year" for a whole year.',
    ),

  /**
   * Average price of the energy downward.
   */
  downwardPrice: z
    .number()
    .optional()
    .describe(
      'Average price of the energy downward, in €/MWh: what plants give back for the electricity they stop producing or, when it is negative, what they are paid to stop. Absent when it has no figure, and in the summary of several points, for the same reason as "upwardPrice".',
    ),
});

/**
 * Additional upward power reserve.
 */
const additionalReserveSchema = z.object({
  /**
   * Reserve contracted, in MWh.
   */
  energy: z.number().describe('Volume of the reserve, in MWh.'),

  /**
   * Average price of the reserve.
   */
  price: z
    .number()
    .optional()
    .describe(
      'Average price of the reserve, in €/MWh. Absent when it has no figure and, in the summary of several points, when some point with energy has none.',
    ),
});

/**
 * Adjustment services that were used, by name.
 */
const servicesSchema = z.object({
  /**
   * Technical constraints, of the daily schedule and in real time.
   */
  technicalConstraints: technicalConstraintsSchema
    .optional()
    .describe(
      'Technical constraints, which change the plants that run so that the grid can carry the electricity safely.',
    ),

  /**
   * Secondary regulation band.
   */
  secondaryReserve: secondaryReserveSchema
    .optional()
    .describe(
      'Secondary reserve, the power kept ready to correct the balance between generation and demand within minutes. It is power, in MW, and not energy: what is used of it is in "secondaryEnergy".',
    ),

  /**
   * Secondary regulation energy.
   */
  secondaryEnergy: pricedEnergyByDirectionSchema
    .optional()
    .describe('Secondary energy, the energy used from the secondary reserve.'),

  /**
   * Tertiary regulation energy.
   */
  tertiaryEnergy: pricedEnergyByDirectionSchema
    .optional()
    .describe(
      'Tertiary energy, or tertiary regulation, which plants give within about 15 minutes to free the secondary reserve for the next imbalance.',
    ),

  /**
   * Deviation management and replacement reserves.
   */
  deviationManagement: deviationManagementSchema
    .optional()
    .describe(
      'Deviation management, which corrects differences from the schedule expected to last for hours. It includes the balancing energy of replacement reserves (RR).',
    ),

  /**
   * Additional upward power reserve.
   */
  additionalReserve: additionalReserveSchema
    .optional()
    .describe(
      'Additional upward power reserve, from plants asked to be on in case more generation was needed.',
    ),
});

/**
 * Energy and prices of the adjustment services over some months.
 */
const figuresSchema = z.object({
  /**
   * Volume of all the adjustment services.
   */
  total: z
    .object({
      /**
       * Energy, in MWh.
       */
      energy: z
        .number()
        .optional()
        .describe(
          'Energy, in MWh. Absent when it has no figure and, in the summary of several points, when some point has none.',
        ),

      /**
       * Change on a year earlier, in %.
       */
      change: z
        .number()
        .optional()
        .describe(
          'Change of "energy", in %, on the same month or year of a year earlier, which is always whole: with "partial", it does not serve to compare. Absent when it has no figure, and in the summary of several points.',
        ),
    })
    .optional()
    .describe(
      'Volume of all the adjustment services, as Red Eléctrica gives it. It is a figure of its own, not the sum of "services": do not add them up. Absent when it has no figure.',
    ),

  /**
   * Energy that balances generation and demand.
   */
  balancing: energyByDirectionSchema
    .optional()
    .describe(
      'Energy that balances generation and demand, as Red Eléctrica gives it. It is a figure of its own, not the sum of some of "services", and it is not to be added to them. In the summary of several points, absent in a direction when some point has none.',
    ),

  /**
   * Services that were used.
   */
  services: servicesSchema.describe(
    'Services that were used, each with its energy and its price. One that is absent moved no energy or has no figure. Do not add them up: "total" has the total volume.',
  ),
});

/**
 * Energy and prices of the adjustment services over a period.
 */
export const adjustmentServicesSchema = z.object({
  /**
   * Part of Spain with these services.
   */
  region: z.literal('mainland').describe('Part of Spain with these services.'),

  /**
   * Range of days asked for.
   */
  period: periodSchema,

  /**
   * Size of each point.
   */
  granularity: adjustmentServicesGranularitySchema,

  /**
   * Unit of all the energy.
   */
  energyUnit: z.literal('MWh').describe('Unit of all the energy.'),

  /**
   * Unit of all the prices.
   */
  priceUnit: z.literal('€/MWh').describe('Unit of all the prices.'),

  /**
   * Unit of `power`.
   */
  powerUnit: z.literal('MW').describe('Unit of "power".'),

  /**
   * Figures of the whole period.
   */
  summary: figuresSchema
    .extend({
      /**
       * Present when the figures do not cover the whole period.
       */
      partial: z
        .literal(true)
        .optional()
        .describe(
          'Present when some point is "partial" or some months of the period are in "missing": the figures do not cover all of it. Do not compare them with those of a whole period.',
        ),
    })
    .describe(
      'Figures of the whole period: those of the point when there is only one. With several, the energy is added up, "power" is averaged over the hours, and each price is averaged by its energy, or left out when that average would not be exact.',
    ),

  /**
   * Figures over time, in order.
   */
  points: z
    .array(
      z.object({
        /**
         * Start of the point, in ISO 8601 with the Madrid offset.
         */
        time: timeSchema,

        ...figuresSchema.shape,

        /**
         * Present when the figures may not cover the whole point yet.
         */
        partial: z
          .literal(true)
          .optional()
          .describe(
            'Present when the figures may lack days, because the month or the year is in progress or has just ended. Do not compare them with those of a whole one.',
          ),
      }),
    )
    .describe('Figures over time, in order. A month or a year with no data is left out.'),

  /**
   * Parts of the period with no data.
   */
  missing: missingSchema,
});

/**
 * Energy and prices of the adjustment services over a period.
 */
export type AdjustmentServices = Readonly<z.infer<typeof adjustmentServicesSchema>>;
