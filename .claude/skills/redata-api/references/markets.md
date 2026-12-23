# mercados: prices and system services

Earliest `start_date`: 2014-01-01, except `energia-precios-ponderados-gestion-desvios-after` (2020-03-01). Prices are €/MWh and carry `magnitude: "price"`; energy is MWh. Downward energy is negative. Widgets are flat except where noted.

Single scope, mainland: send no geo parameters. Naming `peninsular` in `precios-mercados-tiempo-real` drops the spot price.

| Widget                                              | Data                                                                                       | `time_trunc`    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------- |
| `precios-mercados-tiempo-real`                      | PVPC and spot price                                                                        | `hour`          |
| `componentes-precio-energia-cierre-desglose`        | Final price by component, and closing energy                                               | `month`, `year` |
| `energia-gestionada-servicios-ajuste`               | Energy managed by adjustment services                                                      | `month`, `year` |
| `volumen-energia-servicios-ajuste-variacion`        | Total adjustment energy and its % change on the same period a year earlier                 | `month`, `year` |
| `coste-servicios-ajuste`                            | Cost of adjustment services, €                                                             | `month`         |
| `energia-restricciones`                             | Energy redispatched for technical constraints                                              | `month`, `year` |
| `precios-restricciones`                             | Average price of those constraints                                                         | `month`, `year` |
| `banda-regulacion-secundaria`                       | Secondary reserve band: power (MW) and price                                               | `month`, `year` |
| `energia-precios-regulacion-secundaria`             | Secondary regulation energy and price                                                      | `month`, `year` |
| `energia-precios-regulacion-terciaria`              | Tertiary regulation energy and price                                                       | `month`, `year` |
| `reserva-potencia-adicional`                        | Additional upward power reserve: volume and price. Data from January 2014 to November 2019 | `month`, `year` |
| `energia-precios-ponderados-gestion-desvios`        | Deviation management and RR balancing prices                                               | `month`, `year` |
| `energia-precios-ponderados-gestion-desvios-before` | Only the deviation management part of the previous one                                     | `month`, `year` |
| `energia-precios-ponderados-gestion-desvios-after`  | Only the RR part, with the same ids                                                        | `month`, `year` |

Not served: `componentes-precio` (500 by `month`, 502 by `year`; use `componentes-precio-energia-cierre-desglose`) and `energia-precios-gestion-desvios` (404; use `energia-precios-ponderados-gestion-desvios`).

## precios-mercados-tiempo-real

| id   | Indicator         | Points                                                                                                      |
| ---- | ----------------- | ----------------------------------------------------------------------------------------------------------- |
| 1001 | PVPC              | Hourly. Regulated retail tariff. Starts on 2021-06-01; earlier ranges return only the spot series           |
| 600  | Spot market price | From 2014. Hourly until December 2024, every 15 minutes since January 2025, although `time_trunc` is `hour` |

Up to September 2025 the four quarters of each hour repeat one price; from 2025-10-01 they differ. For one spot price per hour, average the four quarters.

```json
{
  "type": "Precio mercado spot",
  "id": "600",
  "attributes": {
    "magnitude": "price",
    "values": [
      {
        "value": 105.1,
        "percentage": 0.43842816619389285,
        "datetime": "2025-10-01T00:00:00.000+02:00"
      },
      { "value": 104.24, "percentage": 1, "datetime": "2025-10-01T00:15:00.000+02:00" }
    ]
  }
}
```

Prices for the next day arrive in two steps, Madrid time: spot around 16:10 and PVPC around 20:45. In between, a request for tomorrow returns 200 with the spot series only.

## componentes-precio-energia-cierre-desglose

Nested. Everything is €/MWh, averaged over the period, except the closing energy. Numeric ids differ by `time_trunc`. Text ids are translated with `en`, except `Precio total`. The names below are descriptive; the label to show is in `attributes.title`.

| Group (`es` / `en`)                    | Indicator                                                            | id by `month`                          | id by `year`       |
| -------------------------------------- | -------------------------------------------------------------------- | -------------------------------------- | ------------------ |
| `Mercados` / `Markets`                 | Day-ahead market                                                     | 883                                    | 961                |
|                                        | Intraday market (auctions and continuous)                            | 886                                    | 964                |
| `Ajustes` / `Adjustments`              | Technical constraints, PDBF                                          | 884                                    | 962                |
|                                        | Secondary regulation band                                            | 889                                    | 967                |
|                                        | Technical constraints, real time                                     | 885                                    | 963                |
|                                        | Balancing energy non-compliance                                      | 1362                                   | 1365               |
|                                        | Cost of deviations                                                   | 890                                    | 968                |
|                                        | Balance of deviations                                                | 891                                    | 969                |
|                                        | Power factor control                                                 | 1289                                   | 1292               |
|                                        | Balance under P.O. 14.6                                              | 893                                    | 971                |
|                                        | Adjustment services: sum of the group                                | `Ajustes` / `Adjustments`              | same as by `month` |
| `Pagos` / `Payments`                   | Capacity payments                                                    | 892                                    | 970                |
|                                        | Gas price cap mechanism, RD-L 10/2022. Absent when it does not apply | 10406                                  | 10406              |
| `Precio total` / `Precio total`        | Final price, €/MWh                                                   | `Precio total`                         | `Precio total`     |
| `Energía de cierre` / `Closing energy` | Closing energy, **MWh**                                              | `Energía de cierre` / `Closing energy` | same as by `month` |

By `month`, `Precio total` is the sum of the prices above it. By `year` it is not an exact sum, so read it instead of computing it.

## Adjustment services

| Widget                                       | Indicators (id)                                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `energia-gestionada-servicios-ajuste`        | Scheduled for security up (10321), down (10322); balancing up (`10323+1839`), down (`10324+1840`)  |
| `volumen-energia-servicios-ajuste-variacion` | Volume (10325), % change (`10325-lpd`)                                                             |
| `energia-restricciones`                      | PDBF phase I up (701), down (702); real time up (720), down (721)                                  |
| `precios-restricciones`                      | Nested. Group `Precio-PDBF`: up (10326), down (10327). Group `Precio-TR`: up (10340), down (10341) |
| `banda-regulacion-secundaria`                | Power up (632) and down (633, negative), MW; average price (10388)                                 |
| `energia-precios-regulacion-secundaria`      | Energy up (680), down (681); price up (`718/680`), down (`719/681`)                                |
| `energia-precios-regulacion-terciaria`       | Energy up (10395), down (10394); price up (`716/10395`), down (`717/10394`)                        |
| `reserva-potencia-adicional`                 | Volume (627), price (`711/627`)                                                                    |

**`coste-servicios-ajuste`** has one indicator, whose id is its own title: `Coste de servicios de ajuste` with `es`, `Cost of adjustment services` with `en`. It is in €, despite `magnitude: "price"`. For a yearly cost, request the twelve months and add them; the `year` value is not their sum.

**`energia-precios-ponderados-gestion-desvios`** (nested, like its `-before` and `-after` variants) returns two prices and the two terms of a third:

| id                   | Meaning                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| `714/666`, `715/667` | Upward and downward deviation management price, €/MWh                                                           |
| `714+715`            | RR balancing amount, €                                                                                          |
| `666+667`            | RR balancing energy, MWh. RR price = `714+715` ÷ `666+667`: 23 850 955 ÷ 288 082 = 82.79 €/MWh for October 2023 |

It also contains empty groups (`"content": []`). Skip those, and treat a period with all values at 0 as one without deviation management.

## Publication lag

Monthly price components and the cost of adjustment services run up to the last finished month, published around the 11th of the next one.
