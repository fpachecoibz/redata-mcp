# generacion: electricity generation

Generation is MWh. Widgets are flat.

| Widget                                                | Data                                                                  | Unit                   | `time_trunc`                                                               | Scopes, default first                        | Earliest in the default scope |
| ----------------------------------------------------- | --------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------- |
| `estructura-generacion`                               | Generation by technology and total                                    | MWh                    | `day`, `month`, `year`                                                     | national; systems; `ccaa` by `month`, `year` | 2007                          |
| `evolucion-renovable-no-renovable`                    | Renewable and non-renewable totals                                    | MWh                    | `day`, `month`, `year`                                                     | national; systems; `ccaa` by `month`, `year` | 2007                          |
| `estructura-renovables`                               | Renewable technologies and their total                                | MWh                    | `day`, `month`, `year`                                                     | national; systems; `ccaa` by `month`, `year` | 2007                          |
| `estructura-generacion-emisiones-asociadas`           | Generation by technology, each labelled with or without CO2 emissions | MWh                    | `day`, `month`, `year`                                                     | national; systems; `ccaa` by `month`, `year` | 2007                          |
| `evolucion-estructura-generacion-emisiones-asociadas` | Totals with and without CO2 emissions                                 | MWh                    | `hour` (national and `peninsular`, both from 2014), `day`, `month`, `year` | national; systems; `ccaa` by `month`, `year` | 2007                          |
| `no-renovables-detalle-emisiones-CO2`                 | Emissions by technology and emission factor                           | tCO2 eq., tCO2 eq./MWh | `day`, `month`, `year`                                                     | national; systems                            | 2007                          |
| `maxima-renovable`                                    | Day with the highest renewable generation of each period              | MWh                    | `month`, `year`                                                            | national; systems                            | 2010, data from 2011          |
| `maxima-renovable-historico`                          | Record daily renewable generation                                     | MWh                    | `month`, `year`                                                            | mainland; systems                            | 2010                          |
| `maxima-sin-emisiones-historico`                      | Record daily emission-free generation                                 | MWh                    | `month`, `year`                                                            | mainland; systems                            | 2010                          |

Not served: `potencia-instalada` (404). The API has no installed capacity widget.

Named scopes start on other dates by `month` and `year`:

| Widget                                                                                        | `peninsular`   | `canarias`, `baleares` | `ceuta`, `melilla`              | `ccaa`                          |
| --------------------------------------------------------------------------------------------- | -------------- | ---------------------- | ------------------------------- | ------------------------------- |
| `estructura-generacion`, `estructura-renovables`, `estructura-generacion-emisiones-asociadas` | 1990 or before | 2006                   | 2007                            | 2011 by `year`, 2013 by `month` |
| `evolucion-renovable-no-renovable`                                                            | 1990 or before | 2006                   | 2007 by `year`, 2014 by `month` | 2011 by `year`, 2013 by `month` |
| `evolucion-estructura-generacion-emisiones-asociadas`                                         | 1990 or before | 2006                   | 2007                            | 2015                            |
| `no-renovables-detalle-emisiones-CO2`                                                         | 1990 or before | 2006                   | 2007                            |                                 |
| `maxima-*`                                                                                    | 2010           | 2010                   | 2010                            |                                 |

Ceuta has renewable series only since 2023, and `maxima-sin-emisiones-historico` has data from 2011 in every scope.

## Technology ids

Shared by `estructura-generacion`, `estructura-renovables`, `estructura-generacion-emisiones-asociadas` and `balance/balance-electrico`.

| Technology                             | id    | id with `ccaa` | Renewable | CO2 emissions |
| -------------------------------------- | ----- | -------------- | --------- | ------------- |
| Hydro (pumping excluded)               | 10288 | 10330          | yes       | no            |
| Wind                                   | 10291 | 10333          | yes       | no            |
| Solar photovoltaic                     | 1458  | 1707           | yes       | no            |
| Solar thermal                          | 1459  | 1708           | yes       | no            |
| Hydro-wind (El Hierro)                 | 1455  | 1704           | yes       | no            |
| Biofuels (biogas, biomass)             | 10513 | 10514          | yes       | no            |
| Other renewables (marine, geothermal)  | 10292 | 10334          | yes       | no            |
| Renewable waste                        | 10295 | 10337          | yes       | no            |
| Nuclear                                | 1446  | 1695           | no        | no            |
| Coal                                   | 10289 | 10331          | no        | yes           |
| Fuel + gas                             | 10290 | 10332          | no        | yes           |
| Internal combustion engine             | 10344 | 10345          | no        | yes           |
| Gas turbine                            | 1450  | 1699           | no        | yes           |
| Steam turbine                          | 1451  | 1700           | no        | yes           |
| Combined cycle                         | 1454  | 1703           | no        | yes           |
| Cogeneration                           | 10293 | 10335          | no        | yes           |
| Non-renewable waste                    | 10294 | 10336          | no        | yes           |
| **Total generation** (`type: "total"`) | 10296 | 10338          |           |               |

Half of municipal solid waste counts as renewable and half as non-renewable.

## How each widget labels its series

| Widget                                                | Ids and labels                                                                                                                                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `estructura-generacion`                               | Technology ids. `attributes.type` is `Renovable`, `No-Renovable` or `total`, in Spanish also with `en`. With `ccaa`, classify non-renewable waste by id: its `type` says `Renovable` |
| `evolucion-renovable-no-renovable`                    | Renewable 10299, non-renewable 10298; with `ccaa`, 10343 and 10342. `percentage` is the renewable share of generation                                                                |
| `estructura-renovables`                               | Technology ids. The total has id `1` and `composite: true`                                                                                                                           |
| `estructura-generacion-emisiones-asociadas`           | Technology ids. `attributes.type` is `Sin emisiones de CO2 eq.` or `Con emisiones de CO2 eq.`                                                                                        |
| `evolucion-estructura-generacion-emisiones-asociadas` | Without emissions `1`, with emissions `2`                                                                                                                                            |
| `maxima-renovable`                                    | 1823 national, 1609 any other scope                                                                                                                                                  |
| `maxima-renovable-historico`                          | 1609                                                                                                                                                                                 |
| `maxima-sin-emisiones-historico`                      | 1738                                                                                                                                                                                 |

## Hourly data

`evolucion-estructura-generacion-emisiones-asociadas` is the only generation widget with `hour`, for the national scope and `peninsular`. The hours of a day add up to its `day` value.

**In the national scope, an hour can come in two points**, two parts of its figure with the same local hour and different offsets. One has an offset that Madrid does not use at that time: `+02:00` in winter, `+01:00` in summer. It is often the first hour of the range, but it can be any other, and a series can have none or several. In summer the points also come out of order. To read them:

1. Trust the local hour, and replace an offset that Madrid does not have at that hour with the one it has.
2. Add the points that end up with the same `datetime`, and sort. The two 02:00 of the October clock change have valid offsets, so they stay apart.

**The day in progress comes with its 24 hours**, those still to come included, and its figures change until the day is over. The next day has no data yet (502).

The first hour of 12 March 2024, in two points:

```json
{
  "id": "2",
  "attributes": {
    "title": "Con emisiones de CO2 eq.",
    "values": [
      { "value": 737.862, "percentage": 1, "datetime": "2024-03-12T00:00:00.000+02:00" },
      { "value": 5151.303, "percentage": 0.219, "datetime": "2024-03-12T00:00:00.000+01:00" },
      { "value": 5666.053, "percentage": 0.2456, "datetime": "2024-03-12T01:00:00.000+01:00" }
    ]
  }
}
```

## CO2 emissions

`no-renovables-detalle-emisiones-CO2` uses its own ids:

| Indicator                                                     | id         | Unit         |
| ------------------------------------------------------------- | ---------- | ------------ |
| Coal                                                          | 10315      | tCO2 eq.     |
| Fuel + gas                                                    | 10316      | tCO2 eq.     |
| Internal combustion engine                                    | 10357      | tCO2 eq.     |
| Gas turbine                                                   | 1583       | tCO2 eq.     |
| Steam turbine                                                 | 1584       | tCO2 eq.     |
| Combined cycle                                                | 1587       | tCO2 eq.     |
| Cogeneration                                                  | 10317      | tCO2 eq.     |
| Non-renewable waste                                           | 10318      | tCO2 eq.     |
| Total of the technologies above                               | `tCO2 eq.` | tCO2 eq.     |
| Emission factor over total generation (titled `tCO2 eq./MWh`) | `MWh`      | tCO2 eq./MWh |

The emission factor is in the same `included` list as the tonnes: exclude id `MWh` before adding anything up.

## Records and maximums

`datetime` is the day of the maximum.

- `maxima-renovable` returns one point per month. With `year` it returns **two indicators with the same id: first the winter maximum of each year (October to May), then the summer one (June to September)**, and the first adds the all-time records in `maxValueWinter` and `maxValueSummer`.
- The two `-historico` widgets return **a single point: the record in force at `end_date`**, which can be earlier than `start_date`. `start_date` and `time_trunc` do not change it. To get the current record, end the range today.
