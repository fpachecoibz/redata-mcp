import type { Granularity } from '../shared/granularity.schema.ts';
import type { Period } from '../shared/period.schema.ts';
import { requestIndicators } from '../shared/request.ts';
import type { Country } from './country.schema.ts';
import { takeFlows } from './flows.ts';
import type { Flow } from './flows.ts';
import { lineSchema } from './line.schema.ts';
import type { Line } from './line.schema.ts';

/**
 * What REData knows a power line by.
 */
type BorderLine = Readonly<{
  /**
   * Country at the other end.
   */
  country: Country;

  /**
   * Name of the line, which is the code of its net balance too.
   */
  name: string;

  /**
   * Code of its exports.
   */
  exportsId: string;

  /**
   * Code of its imports.
   */
  importsId: string;
}>;

/**
 * Power lines that cross the border.
 */
export const borderLines: Readonly<Record<Line, BorderLine>> = {
  irun_errondenia: {
    country: 'france',
    name: 'Irún - Errondenia',
    exportsId: '1550',
    importsId: '1529',
  },
  arkale_argia: {
    country: 'france',
    name: 'Arkale - Argia',
    exportsId: '1551',
    importsId: '1530',
  },
  hernani_argia: {
    country: 'france',
    name: 'Hernani - Argia',
    exportsId: '1552',
    importsId: '1531',
  },
  biescas_pragneres: {
    country: 'france',
    name: 'Biescas - Pragnéres',
    exportsId: '1553',
    importsId: '1532',
  },
  benos_lac_d_oo: {
    country: 'france',
    name: "Benós - Lac D'Oo",
    exportsId: '1554',
    importsId: '1533',
  },
  santa_llogaia_baixas: {
    country: 'france',
    name: 'Santa Llogaia - Baixas',
    exportsId: '1555',
    importsId: '1534',
  },
  vic_baixas: {
    country: 'france',
    name: 'Vic-Baixas',
    exportsId: '1556',
    importsId: '1535',
  },
  cartelle_lindoso: {
    country: 'portugal',
    name: 'Cartelle - Lindoso',
    exportsId: '1557',
    importsId: '1536',
  },
  conchas_lindoso: {
    country: 'portugal',
    name: 'Conchas - Lindoso',
    exportsId: '1558',
    importsId: '1537',
  },
  aldeadavila_lagoaca: {
    country: 'portugal',
    name: 'Aldeadávila - Lagoaça',
    exportsId: '1559',
    importsId: '1538',
  },
  aldeadavila_pocinho_1: {
    country: 'portugal',
    name: 'Aldeadávila - Pocinho1',
    exportsId: '1560',
    importsId: '1539',
  },
  aldeadavila_pocinho_2: {
    country: 'portugal',
    name: 'Aldeadávila - Pocinho2',
    exportsId: '1561',
    importsId: '1540',
  },
  saucelle_pocinho: {
    country: 'portugal',
    name: 'Saucelle - Pocinho',
    exportsId: '1562',
    importsId: '1541',
  },
  cedillo_falagueira: {
    country: 'portugal',
    name: 'Cedillo - Falagueira',
    exportsId: '1563',
    importsId: '1542',
  },
  badajoz_alcacovas: {
    country: 'portugal',
    name: 'Badajoz - Alcáçovas',
    exportsId: '1564',
    importsId: '1543',
  },
  brovales_alqueva: {
    country: 'portugal',
    name: 'Brovales - Alqueva',
    exportsId: '1565',
    importsId: '1544',
  },
  encinasola_barrancos: {
    country: 'portugal',
    name: 'Encinasola - Barrancos',
    exportsId: '1566',
    importsId: '1545',
  },
  puebla_de_guzman_tavira: {
    country: 'portugal',
    name: 'Puebla de Guzmán - Tavira',
    exportsId: '1567',
    importsId: '1546',
  },
  rosal_ficalho: {
    country: 'portugal',
    name: 'Rosal - Ficalho',
    exportsId: '1568',
    importsId: '1547',
  },
  puerto_de_la_cruz_melloussa: {
    country: 'morocco',
    name: 'P. de la Cruz - Melloussa',
    exportsId: '1569',
    importsId: '1548',
  },
  adrall_margineda: {
    country: 'andorra',
    name: 'Adrall - Margineda',
    exportsId: '1549',
    importsId: '1528',
  },
};

const widgets: Readonly<Record<Country, string>> = {
  france: 'intercambios/lineas-francia',
  portugal: 'intercambios/lineas-portugal',
  morocco: 'intercambios/lineas-marruecos',
  andorra: 'intercambios/lineas-andorra',
};

/**
 * Requests the electricity that crossed the border with a country through each power line to REData.
 *
 * @param country - Country at the other end of the lines.
 * @param period - Range of days to cover.
 * @param granularity - Size of each point.
 * @returns The figures of each line with the country, none for a line with no data.
 * @throws {Error} If REData fails.
 */
export const requestFlowsByLine = async (
  country: Country,
  period: Period,
  granularity: Granularity,
): Promise<ReadonlyMap<Line, readonly Flow[]>> => {
  const indicators = await requestIndicators(widgets[country], { period, granularity });
  const linesWithCountry = lineSchema.options.filter(
    (line) => borderLines[line].country === country,
  );

  return new Map(
    linesWithCountry.map((line) => {
      const { name, exportsId, importsId } = borderLines[line];
      const codes = { imports: importsId, exports: exportsId, netImports: name };

      return [line, takeFlows(indicators, country, codes)];
    }),
  );
};

/**
 * Requests the electricity that crossed the border through a power line to REData.
 *
 * @param line - The line.
 * @param period - Range of days to cover.
 * @param granularity - Size of each point.
 * @returns The figures that have data: the imports in order, then the exports, and then the balance.
 * @throws {Error} If REData fails.
 */
export const requestFlowsOfLine = async (
  line: Line,
  period: Period,
  granularity: Granularity,
): Promise<readonly Flow[]> => {
  const flowsByLine = await requestFlowsByLine(borderLines[line].country, period, granularity);

  return flowsByLine.get(line) ?? [];
};
