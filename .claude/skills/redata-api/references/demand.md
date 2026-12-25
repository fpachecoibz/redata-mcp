# demanda: electricity demand

Energy is MWh, power is MW. All widgets are flat.

| Widget                                                       | Data                                                         | Unit     | `time_trunc`                     | Scopes, default first                          | Earliest in the default scope        |
| ------------------------------------------------------------ | ------------------------------------------------------------ | -------- | -------------------------------- | ---------------------------------------------- | ------------------------------------ |
| `evolucion`                                                  | Demand                                                       | MWh      | `hour`\*, `day`, `month`, `year` | national; systems; `ccaa` by `month`, `year`   | 2007                                 |
| `demanda-tiempo-real`                                        | Real, forecast and scheduled demand every 5 minutes          | MW       | `hour`                           | national only                                  | `hour`: 2014, data from January 2019 |
| `demanda-maxima-diaria`                                      | Day with the highest demand of each period                   | MWh      | `month`, `year`                  | mainland; systems                              | 1990 or before                       |
| `demanda-maxima-horaria`                                     | Hour with the highest demand of each period                  | MWh      | `month`, `year`                  | mainland; systems                              | 1990 or before                       |
| `potencia-maxima-instantanea`                                | Highest instantaneous power of each period                   | MW       | `month`, `year`                  | mainland only                                  | 2006                                 |
| `potencia-maxima-instantanea-variacion`                      | The same and its % change on a year earlier                  | MW, %    | `month`                          | mainland only                                  | none, data from 2005                 |
| `potencia-maxima-instantanea-variacion-historico`            | Monthly peaks                                                | MW       | `month`                          | mainland only                                  | none, data from 2005                 |
| `variacion-componentes`                                      | % change in monthly demand on a year earlier, split by cause | %        | `month`                          | national; `peninsular`, `canarias`, `baleares` | 2007, data from 2011                 |
| `variacion-componentes-anual`                                | The same, for the year to date                               | %        | `month`                          | national; `peninsular`, `canarias`, `baleares` | 2007, data from 2011                 |
| `variacion-componentes-movil`                                | The same, for the last 12 months                             | %        | `month`                          | national; `peninsular`, `canarias`, `baleares` | 2007, data from 2011                 |
| `perdidas-transporte`                                        | Transmission losses, with demand alongside                   | MWh      | `day`, `month`, `year`           | national; `peninsular`, `canarias`, `baleares` | 2006                                 |
| `ire-general`, `ire-industria`, `ire-servicios`, `ire-otras` | Red Eléctrica Index (IRE) of the month                       | index, % | `month`                          | mainland only                                  | 2010                                 |
| `ire-…-anual` (same four)                                    | IRE average for the year to date                             | index, % | `month`                          | mainland only                                  | 2012                                 |
| `ire-…-movil` (same four)                                    | IRE average for the last 12 months                           | index, % | `month`                          | mainland only                                  | 2012                                 |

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

288 points per normal day although `time_trunc` is `hour`. Past days hold all the series complete; for today they reach:

| id   | Indicator                                               | Today, until               |
| ---- | ------------------------------------------------------- | -------------------------- |
| 2037 | Real                                                    | The last few minutes       |
| 2052 | Forecast (`Prevista`)                                   | About 4 hours ahead of now |
| 2053 | Scheduled (`Programada`)                                | About 4 hours ahead of now |
| 2054 | Total scheduled (`Programada total`). Recent dates only | About 4 hours ahead of now |

`percentage` compares the three series with each other and has no use here.

## Peaks

In all of them `datetime` is when the peak happened, not the start of the period: the day in `demanda-maxima-diaria`, the hour in `demanda-maxima-horaria`, the minute in the rest.

| Widget                         | id                        |
| ------------------------------ | ------------------------- |
| `demanda-maxima-diaria`        | 1607                      |
| `demanda-maxima-horaria`       | 1608                      |
| `potencia-maxima-instantanea*` | 1606; % change `1606-lpd` |

With `time_trunc=year`, `demanda-maxima-diaria`, `demanda-maxima-horaria` and `potencia-maxima-instantanea` return **two indicators with the same id: first the winter peaks, then the summer peaks**. Both belong to the calendar year of the request, and the yearly peak is the higher of the two. The first one adds the all-time records:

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

**Ask up to the last day of a month.** The figures are worked out over the days in the range, and a cut month is wrong in the named scopes, even one that ended long ago: the Balearic Islands from 1 to 10 October 2026 give +4.56, and their daily demand gives +12.27. In the national scope a cut month holds in `variacion-componentes`, but not in `-movil`. The first day of the range changes nothing.

- **The month in progress is always cut**, with data up to about two days ago, and it moves `-anual` and `-movil` too. Use the last month whose last day has data in `evolucion`.
- **Full year:** December of `-anual`, the same as December of `-movil`. A request for that month alone is enough.
- **Revisions:** a month is recalculated around the 12th of the next two, and again almost a year later. The total or the adjusted demand can move by up to about one point: adjusted demand of October 2026 went from +1.8 to +2.77.
- **Sum:** the three components differ from the total by up to 0.022 in a few months.

The total does not always match the change worked out from `evolucion`. Published minus calculated, in points:

| Period                            | Scope              | Difference                          |
| --------------------------------- | ------------------ | ----------------------------------- |
| 2012 to 2022, and 2024            | all                | 0, except in the rows below         |
| 2023                              | national, mainland | -0.65 the year, up to -0.82 a month |
| 2023                              | `canarias`         | -1.1 the year, up to -1.24 a month  |
| 2023                              | `baleares`         | -0.7 the year, up to -1.1 a month   |
| 2025                              | national, mainland | -0.35 the year, up to -0.43 a month |
| 2025                              | `canarias`         | 0                                   |
| 2025                              | `baleares`         | +0.07                               |
| 2026                              | all                | between -0.4 and +0.2 by month      |
| Months of 2011                    | national, mainland | up to 7; the whole year, 0.1        |
| Some months, October 2013 to 2015 | `canarias`         | up to 7; the whole years, 0.5 to 1  |

In 2023 and 2025 `evolucion` steps up to a new level, and the published change compares like with like. This is deduced from the figures: Red Eléctrica does not document it.

**In February of a leap year and of the year after**, the extra day falls in a different component depending on the scope and the year: working patterns in February 2017 are -0.25 in the national scope and -3.54 on the mainland, with the difference in temperature.

## perdidas-transporte

Losses (1579) and demand (10297). `percentage` is the share over losses plus demand; for losses over demand, divide the values.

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
- `-anual` and `-movil` leave out the first month of the range when it falls in summer time (April to October). Start one month earlier and discard it.
- Each month is published around the 23rd of the next one.
