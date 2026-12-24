import type { Region } from './model.ts';

/**
 * Geographic scope of a request, as REData names it.
 */
type Scope = Readonly<{
  /**
   * Kind of scope: the name of an electricity system, or `ccaa` for an autonomous community.
   */
  geoLimit: string;

  /**
   * Code of the scope.
   */
  geoIds: string;
}>;

// `geoIds` decides the data, and REData does not warn when it does not match `geoLimit`.
/**
 * Scope of each region.
 */
export const scopes: Readonly<Record<Region, Scope | undefined>> = {
  // REData only gives the whole country when no scope is sent.
  spain: undefined,
  mainland: { geoLimit: 'peninsular', geoIds: '8741' },
  canary_islands: { geoLimit: 'canarias', geoIds: '8742' },
  balearic_islands: { geoLimit: 'baleares', geoIds: '8743' },
  ceuta: { geoLimit: 'ceuta', geoIds: '8744' },
  melilla: { geoLimit: 'melilla', geoIds: '8745' },
  andalusia: { geoLimit: 'ccaa', geoIds: '4' },
  aragon: { geoLimit: 'ccaa', geoIds: '5' },
  asturias: { geoLimit: 'ccaa', geoIds: '11' },
  basque_country: { geoLimit: 'ccaa', geoIds: '10' },
  cantabria: { geoLimit: 'ccaa', geoIds: '6' },
  castile_and_leon: { geoLimit: 'ccaa', geoIds: '8' },
  castilla_la_mancha: { geoLimit: 'ccaa', geoIds: '7' },
  catalonia: { geoLimit: 'ccaa', geoIds: '9' },
  extremadura: { geoLimit: 'ccaa', geoIds: '16' },
  galicia: { geoLimit: 'ccaa', geoIds: '17' },
  la_rioja: { geoLimit: 'ccaa', geoIds: '20' },
  madrid: { geoLimit: 'ccaa', geoIds: '13' },
  murcia: { geoLimit: 'ccaa', geoIds: '21' },
  navarre: { geoLimit: 'ccaa', geoIds: '14' },
  valencian_community: { geoLimit: 'ccaa', geoIds: '15' },
};
