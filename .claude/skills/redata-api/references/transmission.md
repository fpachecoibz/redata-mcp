# transporte: transmission grid quality and size

Only `month` and `year`. Scopes: national (default), `peninsular`, `canarias`, `baleares`. Widgets are flat except `ens-tim` and `numero-cortes`.

| Widget                          | Data                                                               | Unit                          | Earliest `start_date`, national |
| ------------------------------- | ------------------------------------------------------------------ | ----------------------------- | ------------------------------- |
| `energia-no-suministrada-ens`   | Energy not supplied                                                | MWh                           | 2015-01-01                      |
| `tiempo-interrupcion-medio-tim` | Average interruption time (ENS ÷ average system power)             | minutes (`magnitude: "time"`) | 2015-01-01                      |
| `ens-tim`                       | Both of the above, by electricity system                           | MWh, minutes                  | 2015-01-01                      |
| `numero-cortes`                 | Number of outages                                                  | count                         | 2007-01-01                      |
| `indice-indisponibilidad`       | Unavailability, by cause and total                                 | %                             | 2015-01-01                      |
| `indice-disponibilidad`         | Availability                                                       | %                             | 2015-01-01                      |
| `indice-disponibilidad-total`   | The same monthly availability. `month` only: `year` is empty (502) | %                             | 2015-01-01                      |
| `kilometros-lineas`             | Circuit length by voltage. `year` only                             | km                            | 2005-01-01                      |

Named scopes start earlier: `peninsular` in 2005, `canarias` and `baleares` in 2006. `kilometros-lineas` starts in 2005 in the three. Mainland energy not supplied and interruption time have data from 2006.

## Indicator ids

The id depends on `time_trunc` and on whether the scope is national or one of the three systems.

| Indicator                                                        | National, `month` | National, `year`   | System, `month` | System, `year`     |
| ---------------------------------------------------------------- | ----------------- | ------------------ | --------------- | ------------------ |
| Energy not supplied                                              | 1613              | 1613               | 1613            | 1613               |
| Average interruption time                                        | 1758              | 1759               | 1615            | 1616               |
| Number of outages                                                | 1614              | 1614               | 1614            | 1614               |
| Availability                                                     | 1766              | 1773               | 1623            | 1630               |
| Unavailability: scheduled, preventive and predictive maintenance | 1760              | 1767               | 1617            | 1624               |
| Unavailability: scheduled, reasons other than maintenance        | 1761              | 1768               | 1618            | 1625               |
| Unavailability: unscheduled, corrective maintenance              | 1762              | 1769               | 1619            | 1626               |
| Unavailability: unscheduled, unforeseen circumstances            | 1763              | 1770               | 1620            | 1627               |
| Force majeure or third parties (not counted in the total)        | 1764              | 1771               | 1621            | 1628               |
| Unclassified                                                     | 1765              | 1772               | 1622            | 1629               |
| Unavailability: total                                            | 1766              | 1773               | 1623            | 1630               |
| Circuit length: 400 kV / 220 kV / up to 132 kV                   |                   | 1610 / 1611 / 1612 |                 | 1610 / 1611 / 1612 |

- **`kilometros-lineas`: use `year`.** One value per year: the length at year end, or the latest one for the current year. By `month`, only that month carries the figure and the rest are 0.
- **The total of `indice-indisponibilidad` and the availability widgets share id** and are complementary: 3.23 % unavailable, 96.77 % available. Tell them apart by widget.
- **`numero-cortes`** is nested with a single group, whose id is also 1614.
- **`ens-tim`** takes no geo parameters, because it already separates the systems. It is nested with groups `ENS-TIM Nacional`, `ENS-TIM Peninsular`, `ENS-TIM Baleares`, `ENS-TIM Canarias`. Each holds ENS (1613) and TIM (1758 national, 1615 the rest), so ids repeat between groups: identify a series by group and id. For national ENS use `energia-no-suministrada-ens`.
- Data runs up to the last finished month, and each year is audited in September of the next one.
