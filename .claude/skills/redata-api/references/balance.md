# balance: electricity balance

One widget, `balance-electrico`: generation by technology, storage, exchanges and demand in one answer. All values MWh.

- **`time_trunc`:** `day`, `month`, `year`.
- **Scopes:** national (default); systems; `ccaa` by `month`, `year`. `ccaa` by `day` answers 200, but with one point per month.
- **Earliest `start_date`:** by `month` and `year`, 2007 national, 1990 or before `peninsular`, 2006 `canarias` and `baleares`, 2007 `ceuta` and `melilla`, 2011 `ccaa`.

Use it when generation and demand are needed together. For generation only, `generacion/estructura-generacion` is flat and lighter.

## Response

Nested. Group ids follow the language, except `Almacenamiento`.

| Group (`es` / `en`)                     | Indicator                                              | id    | id with `ccaa` |
| --------------------------------------- | ------------------------------------------------------ | ----- | -------------- |
| `Renovable` / `Renewable`               | Hydro                                                  | 10288 | 10330          |
|                                         | Wind                                                   | 10291 | 10333          |
|                                         | Solar photovoltaic                                     | 1458  | 1707           |
|                                         | Solar thermal                                          | 1459  | 1708           |
|                                         | Hydro-wind (El Hierro)                                 | 1455  | 1704           |
|                                         | Biofuels                                               | 10513 | 10514          |
|                                         | Other renewables                                       | 10292 | 10334          |
|                                         | Renewable waste                                        | 10295 | 10337          |
|                                         | **Renewable generation**                               | 10299 | 10343          |
| `No-Renovable` / `Non-renewable`        | Nuclear                                                | 1446  | 1695           |
|                                         | Combined cycle                                         | 1454  | 1703           |
|                                         | Coal                                                   | 10289 | 10331          |
|                                         | Fuel + gas                                             | 10290 |                |
|                                         | Internal combustion engine                             | 10344 | 10345          |
|                                         | Gas turbine                                            | 1450  | 1699           |
|                                         | Steam turbine                                          | 1451  | 1700           |
|                                         | Cogeneration                                           | 10293 | 10335          |
|                                         | Non-renewable waste                                    | 10294 | 10336          |
|                                         | **Non-renewable generation**                           | 10298 | 10342          |
| `Total` / `Total`                       | **Total generation**                                   | 10296 | 10338          |
| `Almacenamiento` / `Almacenamiento`     | Pumping turbine (output)                               | 1445  | 1694           |
|                                         | Pumping consumption (negative)                         | 1472  | 1721           |
|                                         | Battery delivery                                       | 2180  | 2182           |
|                                         | Battery charging (negative)                            | 2181  | 2183           |
|                                         | **Storage balance**                                    | 10483 | 10484          |
| `Demanda en b.c.` / `Demand at busbars` | International exchange balance (positive = net import) | 1474  |                |
|                                         | Mainland-Balearic link (`peninsular` only)             | 1473  |                |
|                                         | Exchange balance with the rest of Spain and abroad     |       | 1722           |
|                                         | **Demand**                                             | 10297 | 10339          |

Totals have `attributes.type` = `total`. The identity is exact:

```
demand = total generation + storage balance + exchanges
```

- A group with no data comes with `"content": []`, as storage does in the Canary Islands.
- `percentage` is the share within the group, not of total generation.
