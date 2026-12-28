# demanda: electricity demand

Energy is MWh, power is MW. All widgets are flat.

| Widget                                                       | Data                                                         | Unit     | `time_trunc`                     | Scopes, default first                          | Earliest in the default scope      |
| ------------------------------------------------------------ | ------------------------------------------------------------ | -------- | -------------------------------- | ---------------------------------------------- | ---------------------------------- |
| `evolucion`                                                  | Demand                                                       | MWh      | `hour`\*, `day`, `month`, `year` | national; systems; `ccaa` by `month`, `year`   | 2007                               |
| `demanda-tiempo-real`                                        | Real, forecast and scheduled demand every 5 minutes          | MW       | `hour`                           | national only                                  | `hour`: 2014, data from 2018-12-28 |
| `demanda-maxima-diaria`                                      | Day with the highest demand of each period                   | MWh      | `month`, `year`                  | mainland; systems                              | 1990 or before                     |
| `demanda-maxima-horaria`                                     | Hour with the highest demand of each period                  | MWh      | `month`, `year`                  | mainland; systems                              | 1990 or before                     |
| `potencia-maxima-instantanea`                                | Highest instantaneous power of each period                   | MW       | `month`, `year`                  | mainland only                                  | 2006                               |
| `potencia-maxima-instantanea-variacion`                      | The same and its % change on a year earlier                  | MW, %    | `month`                          | mainland only                                  | none, data from 2005               |
| `potencia-maxima-instantanea-variacion-historico`            | Monthly peaks                                                | MW       | `month`                          | mainland only                                  | none, data from 2005               |
| `variacion-componentes`                                      | % change in monthly demand on a year earlier, split by cause | %        | `month`                          | national; `peninsular`, `canarias`, `baleares` | 2007, data from 2011               |
| `variacion-componentes-anual`                                | The same, for the year to date                               | %        | `month`                          | national; `peninsular`, `canarias`, `baleares` | 2007, data from 2011               |
| `variacion-componentes-movil`                                | The same, for the last 12 months                             | %        | `month`                          | national; `peninsular`, `canarias`, `baleares` | 2007, data from 2011               |
| `perdidas-transporte`                                        | Transmission losses, with demand alongside                   | MWh      | `day`, `month`, `year`           | national; `peninsular`, `canarias`, `baleares` | 2006                               |
| `ire-general`, `ire-industria`, `ire-servicios`, `ire-otras` | Red Eléctrica Index (IRE) of the month                       | index, % | `month`                          | mainland only                                  | 2010                               |
| `ire-…-anual` (same four)                                    | IRE average for the year to date                             | index, % | `month`                          | mainland only                                  | 2012                               |
| `ire-…-movil` (same four)                                    | IRE average for the last 12 months                           | index, % | `month`                          | mainland only                                  | 2012                               |

Named scopes start on other dates by `month` and `year`:

| Widget                                            | `peninsular`   | `canarias`, `baleares` | `ceuta`, `melilla` | `ccaa` |
| ------------------------------------------------- | -------------- | ---------------------- | ------------------ | ------ |
| `evolucion`                                       | 1990 or before | 2006                   | 2007               | 2011   |
| `perdidas-transporte`                             | 1990 or before | 2006                   |                    |        |
| `demanda-maxima-diaria`, `demanda-maxima-horaria` | 1990 or before | 2016                   | 2016               |        |
| `variacion-componentes*`                          | data from 2011 | 2006, data from 2011   |                    |        |

Not served: `variacion-demanda` (404). For the change in demand use `variacion-componentes`.

## evolucion

One indicator, `Demanda`: 10297, or 10339 with `ccaa`.

\* **`hour` works only for a named electricity system**: `peninsular`, `canarias`, `baleares`, `ceuta` or `melilla`. The national scope and `ccaa` reject it. National demand is the exact sum of the five systems, so for national hourly demand request the five and add the points with the same `datetime`:

```
/es/datos/demanda/evolucion?start_date=2024-03-12T00:00&end_date=2024-03-12T23:59&time_trunc=hour&geo_trunc=electric_system&geo_limit=peninsular&geo_ids=8741
```

## demanda-tiempo-real

288 points per normal day although `time_trunc` is `hour`.

| id   | Indicator                            | First point      | Today, until            |
| ---- | ------------------------------------ | ---------------- | ----------------------- |
| 2037 | Real                                 | 2018-12-28 21:00 | About 10 minutes ago    |
| 2052 | Forecast (`Prevista`)                | 2018-12-28 21:00 | Some hours ahead of now |
| 2053 | Scheduled (`Programada`)             | 2018-12-28 21:00 | Some hours ahead of now |
| 2054 | Total scheduled (`Programada total`) | 2025-12-11 00:00 | Some hours ahead of now |

- **Forecast:** worked out from the consumption of similar earlier periods, corrected for the working calendar, the weather and the economic activity.
- **Scheduled:** what the power plants are due to generate after the markets and the adjustments of the system operator. It leaves out the self-consumption that is not scheduled in the markets.
- **Total scheduled:** the scheduled one plus an estimate of that self-consumption. Since 2025-12-11 the real and the forecast series include it too, so compare them with 2054, and with 2053 before that date.
- **To know how far the forecast reaches, read its last `datetime`**, with `end_date` on the next day: one day at 16:40, it was 02:55 of the next one. A range that goes on beyond the last point returns the points there are, and one that starts after it returns the 502 for no data.
- **Each series has its own gaps.** A past day can have the real demand and lack part or all of the other three.

`percentage` is the share of each series in the sum of all of them at that moment.

## Peaks

In all of them `datetime` is when the peak happened, not the start of the period: the day in `demanda-maxima-diaria`, the hour in `demanda-maxima-horaria`, the minute in the rest.

| Widget                         | id                        |
| ------------------------------ | ------------------------- |
| `demanda-maxima-diaria`        | 1607                      |
| `demanda-maxima-horaria`       | 1608                      |
| `potencia-maxima-instantanea*` | 1606; % change `1606-lpd` |

With `time_trunc=year`, `demanda-maxima-diaria`, `demanda-maxima-horaria` and `potencia-maxima-instantanea` return **two indicators with the same id: first the winter peaks (October to May), then the summer peaks (June to September)**. Both belong to the calendar year of the request, and the yearly peak is the higher of the two. The first one adds the all-time records:

```json
{
  "id": "1606",
  "attributes": {
    "title": "Potencia máxima instantánea",
    "values": [{ "value": 40423, "percentage": 1, "datetime": "2020-01-20T20:22:00.000+01:00" }],
    "maxValueWinter": [
      { "value": 45450, "percentage": 1, "datetime": "2007-12-17T18:53:00.000+01:00" }
    ],
    "maxValueSummer": [
      { "value": 41318, "percentage": 1, "datetime": "2010-07-19T13:26:00.000+02:00" }
    ]
  }
}
```

For the two `-variacion*` widgets use `month`. With `year`, the first returns the December peak of each year, and the second returns monthly peaks in `values` plus those December peaks in `content`, as plain points.

## variacion-componentes*

The last indicator is the sum of the other three. All are percentage points.

| Indicator                                                                               | `variacion-componentes` | `-anual`    | `-movil`    |
| --------------------------------------------------------------------------------------- | ----------------------- | ----------- | ----------- |
| Working patterns (`Laboralidad`)                                                        | 1729 / 1570             | 1732 / 1573 | 1735 / 1576 |
| Temperature                                                                             | 1730 / 1571             | 1733 / 1574 | 1736 / 1577 |
| Adjusted demand (`Demanda corregida`): underlying change once the other two are removed | 1731 / 1572             | 1734 / 1575 | 1737 / 1578 |
| Total variation                                                                         | `1`                     | `1`         | `1`         |

First id for the national scope, second for the others. `day` and `year` return 502. So do Ceuta and Melilla, and `ccaa` returns 400. The three widgets have every month since January 2011.

- **Ask for whole months.** The figures are worked out over the days in the range, up to its last day. Those of the month in progress cover the days with data, up to about two days ago, and so do its `-anual` and `-movil`.
- **Full year:** December of `-anual`, the same as December of `-movil`. A request for that month alone is enough.

## perdidas-transporte

Losses (1579) and demand (10297). `percentage` is the share over losses plus demand; for losses over demand, divide the values of the days that have both.

Losses have data on fewer dates than the ones each scope accepts. On the others, the answer is a 200 with demand only:

| Scope                  | `month`, `year`                         | `day`           |
| ---------------------- | --------------------------------------- | --------------- |
| national, `peninsular` | from January 2006                       | from 2014-01-01 |
| `canarias`             | from June 2006                          | from 2014-01-01 |
| `baleares`             | June 2006 to 2010, and from August 2014 | from 2014-08-01 |

- **Losses arrive later than demand**: about two weeks late, and about two months in `canarias`.
- **The national figure adds up the systems that have data**, with nothing to mark the others. To know which ones it covers, request each system.
- **A month or a year adds up the days that have data**, each indicator its own. To know which days the losses cover, request the last months by `day`.

## IRE

Monthly index of electricity use by consumers with more than 450 kW of contracted power. 2021 = 100.

| Widgets          | Index | Corrected for calendar and temperature | % change on a year earlier | Corrected % change |
| ---------------- | ----- | -------------------------------------- | -------------------------- | ------------------ |
| `ire-general*`   | 1596  | 1599                                   | `1596-lpd`                 | `1599-lpd`         |
| `ire-industria*` | 1597  | 1600                                   | `1597-lpd`                 | `1600-lpd`         |
| `ire-servicios*` | 1598  | 1601                                   | `1598-lpd`                 | `1601-lpd`         |
| `ire-otras*`     | 1602  | 1603                                   | `1602-lpd`                 | `1603-lpd`         |

- `ire-otras*` is "other activities", although its indicators are titled `Índice servicios`.
- Use `month` only. For the figure of a full year, read December of `-anual`.
- **Start the range of `-anual` and `-movil` between November and March**, such as on 1 January. From a month in summer time (April to October) they leave out that month, and every % change of the range compares with 13 months earlier instead of 12.
- Each month is published around the 23rd of the next one.
