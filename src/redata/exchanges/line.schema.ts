import { z } from 'zod';

/**
 * Power line that crosses the border, named after the places at its ends, the one in Spain first.
 */
export const lineSchema = z
  .enum([
    'irun_errondenia',
    'arkale_argia',
    'hernani_argia',
    'biescas_pragneres',
    'benos_lac_d_oo',
    'santa_llogaia_baixas',
    'vic_baixas',
    'cartelle_lindoso',
    'conchas_lindoso',
    'aldeadavila_lagoaca',
    'aldeadavila_pocinho_1',
    'aldeadavila_pocinho_2',
    'saucelle_pocinho',
    'cedillo_falagueira',
    'badajoz_alcacovas',
    'brovales_alqueva',
    'encinasola_barrancos',
    'puebla_de_guzman_tavira',
    'rosal_ficalho',
    'puerto_de_la_cruz_melloussa',
    'adrall_margineda',
  ])
  .describe(
    'Power line across the border, named after the places at its ends, the one in Spain first.',
  );

/**
 * Power line that crosses the border, named after the places at its ends, the one in Spain first.
 */
export type Line = z.infer<typeof lineSchema>;
