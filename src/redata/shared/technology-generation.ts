import type { Query } from './query.ts';
import type { Region } from './region.schema.ts';
import { isCommunity } from './regions.ts';
import { requestIndicatorsInParts } from './request-in-parts.ts';
import type { IndicatorInParts } from './request-in-parts.ts';
import { joinByPoint } from './technology-points.ts';
import type { Technology } from './technology.schema.ts';

const codes: Readonly<Record<Technology, string>> = {
  hydro: '10288',
  wind: '10291',
  solar_photovoltaic: '1458',
  solar_thermal: '1459',
  hydro_wind: '1455',
  biofuels: '10513',
  other_renewables: '10292',
  renewable_waste: '10295',
  nuclear: '1446',
  coal: '10289',
  fuel_and_gas: '10290',
  internal_combustion: '10344',
  gas_turbine: '1450',
  steam_turbine: '1451',
  combined_cycle: '1454',
  cogeneration: '10293',
  non_renewable_waste: '10294',
};

const communityCodes: Readonly<Record<Technology, string>> = {
  hydro: '10330',
  wind: '10333',
  solar_photovoltaic: '1707',
  solar_thermal: '1708',
  hydro_wind: '1704',
  biofuels: '10514',
  other_renewables: '10334',
  renewable_waste: '10337',
  nuclear: '1695',
  coal: '10331',
  fuel_and_gas: '10332',
  internal_combustion: '10345',
  gas_turbine: '1699',
  steam_turbine: '1700',
  combined_cycle: '1703',
  cogeneration: '10335',
  non_renewable_waste: '10336',
};

/**
 * Joins the indicators of the generation of a region by technology into points.
 *
 * @param indicators - Indicators of a widget that has the generation by technology.
 * @param region - Region they are of, which decides their codes.
 * @returns The points that have data, in the order of REData.
 */
export const joinGeneration = (indicators: readonly IndicatorInParts[], region: Region) =>
  joinByPoint(
    indicators,
    isCommunity(region)
      ? { total: '10338', technologies: communityCodes }
      : { total: '10296', technologies: codes },
  );

/**
 * Requests the electricity generated in a region, by technology, to REData.
 *
 * @param query - Region, period and granularity.
 * @returns The points that have data, in the order of REData.
 * @throws {Error} If REData fails.
 */
export const requestGeneration = async (query: Query) =>
  joinGeneration(
    await requestIndicatorsInParts('generacion/estructura-generacion', query),
    query.region,
  );
