---
name: redata-api
description: REData API (apidatos.ree.es, Red Eléctrica / REE) reference - every widget with its parameters, indicator ids and units, plus response shapes, errors, limits and timing. Use before writing, changing or testing anything that requests or parses REData, when choosing which widget holds a piece of Spanish electricity data (demand, generation mix, CO2 emissions, cross-border exchanges, grid outages, spot price, PVPC), when splitting a period into requests or sending several at once, and when a REData response is an error, empty or unexpected.
---

# REData API

Public JSON API with Spanish electricity system data. Read-only, no key, no pagination. Each URL returns one **widget**: a fixed set of time series called **indicators**.

## Build a request

1. Pick the category and read its file. Every widget accepts its own `time_trunc` values and scopes, and only the file lists them, with the ids and units needed to read the answer.
2. Choose a `time_trunc` and a [scope](#geographic-scope) that the widget's row lists.
3. Set the [dates](#dates): whole periods, from the widget's earliest date, within the range limit.

| Category       | Holds                                                                                              | File                                                     |
| -------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `demanda`      | Demand by period and in real time, peaks, variation and its causes, IRE index, transmission losses | [references/demand.md](references/demand.md)             |
| `generacion`   | Generation by technology, renewable share, CO2 emissions, renewable records                        | [references/generation.md](references/generation.md)     |
| `balance`      | Generation, storage, exchanges and demand in one answer                                            | [references/balance.md](references/balance.md)           |
| `intercambios` | Physical and scheduled exchanges with France, Portugal, Morocco and Andorra, and the Balearic link | [references/exchanges.md](references/exchanges.md)       |
| `mercados`     | PVPC and spot price, final price components, adjustment services                                   | [references/markets.md](references/markets.md)           |
| `transporte`   | Grid outages, availability and circuit length                                                      | [references/transmission.md](references/transmission.md) |

```
GET https://apidatos.ree.es/{lang}/datos/{category}/{widget}?start_date=…&end_date=…&time_trunc=…
```

| Part                                | Required | Values                                                                                                                                  |
| ----------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `lang`                              | yes      | `es` or `en`. Changes titles, text ids and error messages; numbers and numeric ids are the same. Some titles stay in Spanish with `en`. |
| `category`, `widget`                | yes      | Spanish names in both languages, case-sensitive. A widget exists in one category only.                                                  |
| `start_date`, `end_date`            | yes      | `YYYY-MM-DDTHH:MM`, Madrid time, both inclusive. `end_date` must be later than `start_date`.                                            |
| `time_trunc`                        | yes      | `hour`, `day`, `month` or `year`, lowercase.                                                                                            |
| `geo_trunc`, `geo_limit`, `geo_ids` | no       | The three together or none.                                                                                                             |

Daily demand of the Canary Islands in the first week of March 2024:

```
https://apidatos.ree.es/es/datos/demanda/evolucion?start_date=2024-03-01T00:00&end_date=2024-03-07T23:59&time_trunc=day&geo_trunc=electric_system&geo_limit=canarias&geo_ids=8742
```

Use `GET` over `https`, without trailing slash: other methods are blocked with 403, and a trailing slash redirects (301) to plain `http`. Headers are optional. Unknown query parameters are ignored without warning.

## Dates

| `time_trunc` | Maximum range per request | Earliest `start_date`                                                                                          |
| ------------ | ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `hour`       | 744 hours                 | 2014-01-01, except `demanda/evolucion`: 2011-01-01                                                             |
| `day`        | 366 days                  | 2011-01-01, except `perdidas-transporte` and `evolucion-estructura-generacion-emisiones-asociadas`: 2014-01-01 |
| `month`      | 24 months                 | By widget and scope, in the category file                                                                      |
| `year`       | 5 years                   | By widget and scope, in the category file                                                                      |

- Both ends count: a 31-day month by `hour`, a leap year by `day` or 2018 to 2022 by `year` fit in one request. Split longer periods.
- A year given as earliest date means 1 January of that year.
- **Ask for whole periods**, from `T00:00` on the first day to `T23:59` on the last. A cut month or year comes back as a normal point that adds up only the days in the range, with nothing to mark it: from 15 January by `month`, January 2024 is 12.3 TWh instead of 22.4. A cut day is returned whole. With `hour`, only the points inside the range are returned.
- Parsing is lenient: `2024-02-30` is reinterpreted instead of rejected, and `Z` shifts the range to Madrid time, which can add a day.

## Geographic scope

Without geo parameters a widget returns its **default scope**: _national_ (the five electricity systems added) or _mainland_. Category files give it first in each row. **Leave the geo parameters out to get it**: the national scope has no name, and several mainland or national widgets answer 502 when `peninsular` is named.

For any other scope send `geo_trunc=electric_system`, always that value, with a `geo_limit` and a `geo_ids`. The five electricity systems, which category files call **systems**:

| System           | `geo_limit`  | `geo_ids` |
| ---------------- | ------------ | --------- |
| Mainland         | `peninsular` | 8741      |
| Canary Islands   | `canarias`   | 8742      |
| Balearic Islands | `baleares`   | 8743      |
| Ceuta            | `ceuta`      | 8744      |
| Melilla          | `melilla`    | 8745      |

For an autonomous community, `geo_limit=ccaa` and one of these `geo_ids`: Andalucía 4, Aragón 5, Cantabria 6, Castilla-La Mancha 7, Castilla y León 8, Cataluña 9, País Vasco 10, Asturias 11, Comunidad de Madrid 13, Navarra 14, Comunitat Valenciana 15, Extremadura 16, Galicia 17, La Rioja 20, Región de Murcia 21.

- **Communities have monthly data at most.** Use `month` or `year` with `ccaa`. A month is returned whole when its first day is inside the range, and left out when it is not.
- For the islands, Ceuta and Melilla use their system, which has daily data. As `ccaa`, Ceuta is 12, the Balearic Islands 18 and the Canary Islands 19, with the limits and indicator ids of a community; 8742-8745 return 502.
- One id per request: a list such as `13,9` returns 502.
- **`geo_ids` decides the data; `geo_limit` is only checked against what the widget accepts.** `geo_limit=canarias` without `geo_ids` returns 200 with the default scope, and `geo_limit=peninsular&geo_ids=8742` returns the Canary Islands. The response never says which scope it holds, so a wrong pair goes unnoticed.
- Indicator ids are the same for the national scope and the systems, and different for `ccaa` (demand is 10297 and 10339). Category files list both, and the few widgets where systems have their own ids.

## Response

`Content-Type: application/json`, always an object with `data` (the widget) and `included` (its indicators).

```json
{
  "data": {
    "type": "Evolución de la demanda",
    "id": "dem1",
    "attributes": {
      "title": "Evolución de la demanda",
      "last-update": "2026-01-13T18:00:33.000+01:00",
      "description": null
    },
    "meta": { "cache-control": { "cache": "HIT", "expireAt": "2026-12-22T09:49:24" } }
  },
  "included": [
    {
      "type": "Demanda",
      "id": "10297",
      "groupId": null,
      "attributes": {
        "title": "Demanda",
        "description": null,
        "color": "#2fa688",
        "icon": null,
        "type": null,
        "magnitude": null,
        "composite": false,
        "last-update": "2026-01-13T18:00:33.000+01:00",
        "values": [
          { "value": 729467.223, "percentage": 1, "datetime": "2024-03-01T00:00:00.000+01:00" }
        ]
      }
    }
  ]
}
```

**Two shapes.** Most widgets are _flat_, as above. _Nested_ ones put groups in `included`, and each group holds its indicators in `attributes.content`. Category files say which are nested:

```json
{
  "type": "Renovable",
  "id": "Renovable",
  "attributes": {
    "title": "Renovable",
    "magnitude": null,
    "content": [
      {
        "type": "Hidráulica",
        "id": "10288",
        "groupId": "Renovable",
        "attributes": {
          "title": "Hidráulica",
          "type": "distinct",
          "composite": false,
          "values": [
            {
              "value": 1484878.345,
              "percentage": 0.1414,
              "datetime": "2023-10-01T00:00:00.000+02:00"
            }
          ],
          "total": 20750559.044,
          "total-percentage": 0.2757
        }
      }
    ]
  }
}
```

| Field                                  | Meaning                                                                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id` (indicator)                       | Usually numeric, as a string. Composite indicators have text ids (`1596-lpd`, `718/680`, `Francia`). Not always unique within a response, and it can change with `time_trunc`. |
| `attributes.title`                     | Indicator name in the requested language.                                                                                                                                      |
| `attributes.type`                      | Role: `distinct` or `null` (plain series), `total`, `export`, `import`, `saldo` (net), `last-period` (% change), or the class of a technology (`Renovable`, `No-Renovable`).   |
| `attributes.composite`                 | `true` if REData computes it from other indicators.                                                                                                                            |
| `attributes.magnitude`                 | Almost always `null`. **The response does not carry units**; take them from the category file.                                                                                 |
| `values[].value`                       | The figure. Negative for downward energy, exports and consumption.                                                                                                             |
| `values[].percentage`                  | Share from 0 to 1 of the group in that period, using absolute values. Not a percentage change. Can be the string `"1"`.                                                        |
| `values[].datetime`                    | Start of the period, or the moment of the peak in maximum widgets.                                                                                                             |
| `attributes.total`, `total-percentage` | Nested widgets only. Sum of `value` over the range, and its share of the group. Meaningless for prices.                                                                        |
| `last-update`                          | When REData last recalculated that data, not the date of the last point.                                                                                                       |
| `color`, `icon`, `groupId`, `meta`     | Presentation, grouping and server cache.                                                                                                                                       |

**Missing data is absent, never `null`.** Points are dropped from `values`, and an indicator with no data in the range disappears from `included`. Series in one response can have different lengths, so join them by `datetime`.

**Time zone.** `datetime` carries the Madrid offset, `+01:00` or `+02:00`. Clock-change days have 23 or 25 hours, and in October 02:00 appears twice with different offsets. `variacion-componentes*`, `kilometros-lineas` by `year` and `tiempo-interrupcion-medio-tim` by `year` return `2023-10-01T00:00` with no offset; read it as Madrid time.

## Errors

```json
{
  "errors": [
    {
      "status": "400",
      "title": "Error Interno",
      "detail": "Los datos solicitados no están disponibles en este momento. Inténtelo de nuevo más tarde.",
      "description": "Petición incorrecta. El geo_limit peninsular no admite el time_trunc day para este widget."
    }
  ]
}
```

`title` and `detail` are the same in every error, including permanent ones. **The cause is in `description`**, in the language of `lang`. `status` is a string and there is no `code`.

| Status   | `description` (es)                                                                 | Cause                                                                                                                                                                                                                                     |
| -------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400      | `Falta: start_date end_date time_trunc.`                                           | Missing parameters, listed                                                                                                                                                                                                                |
| 400      | `El formato de fecha especificado no es válido.`                                   | Unparseable date                                                                                                                                                                                                                          |
| 400      | `La fecha de fin debe ser posterior a la fecha de incio.`                          | `end_date` equal to or before `start_date`                                                                                                                                                                                                |
| 400      | `No se ha especificado un time_trunc válido.`                                      | Value outside the four, or in uppercase                                                                                                                                                                                                   |
| 400      | `El geo_limit … no admite el time_trunc … para este widget.`                       | Granularity not available in the default scope                                                                                                                                                                                            |
| 400      | `El parámetro geo_limit … no admite el parámetro time_trunc …`                     | Granularity not available in the requested scope                                                                                                                                                                                          |
| 400      | `El parámetro geo_trunc electric_system no admite el parámetro geo_limit …`        | Scope not available in the widget                                                                                                                                                                                                         |
| 400      | `El parámetro geo_trunc electric_system espera los parámetros geo_ids y geo_limit` | Incomplete geo parameters                                                                                                                                                                                                                 |
| 400      | `Petición fuera de rango. Límite a nivel horario: 744.`                            | Range limit exceeded                                                                                                                                                                                                                      |
| 400      | `No se pueden obtener datos anteriores a 2007-01-01 …`                             | Before the earliest date of the widget                                                                                                                                                                                                    |
| 404      | `La categoría … no existe.` / `… no se encuentra el widget …`                      | Wrong category or widget                                                                                                                                                                                                                  |
| 404      | HTML body                                                                          | Wrong `lang`, or no widget in the path                                                                                                                                                                                                    |
| **502**  | `No hay datos para los filtros seleccionados.`                                     | **Valid request with no data**: future dates, before the series starts, wrong `geo_ids`. Retrying does not help                                                                                                                           |
| 500      | `No se pudo conectar al servidor de datos.`                                        | Permanent in `mercados/componentes-precio`                                                                                                                                                                                                |
| 500      | HTML body                                                                          | `start_date` too early for a named scope (immediate), a range of Ceuta or Melilla with no published day in `no-renovables-detalle-emisiones-CO2` (immediate), or server timeout (after 60 s, see [Limits and timing](#limits-and-timing)) |
| 403, 503 | HTML body from Imperva, the firewall in front of the API                           | 403: request blocked. 503: the firewall got no answer from the API within 15 s; it carries `Retry-After: 5`, but after a [burst](#limits-and-timing) it lasts one or two minutes                                                          |

Error bodies can be HTML, so check `Content-Type` before parsing.

### Successful answers to check

A 200 does not guarantee the data asked for:

- **Fewer points than requested**: the range reaches into the future or before the series starts. Compare the last `datetime` with `end_date`.
- **Empty `values`, or zeros**: the widget accepts that `time_trunc` but only fills another one. The category file gives the one to use.
- **Another scope**: incomplete or mismatched [geo parameters](#geographic-scope).

## Limits and timing

- **Rate limit:** about 50 requests per minute. This is an unofficial estimate; the API does not publish or announce a limit in its headers.
- **At once:** up to 12 requests.
- **After a burst**, the firewall answers 503 to everything, single requests too, for one or two minutes.
- **Freshness:** daily data includes the current day, and the current month or year is returned with what has accumulated so far, with nothing to mark it as partial. Small technologies can arrive days later than the rest. Slower series are noted in each category file.
- **Latency** grows with the days a request covers, whatever its `time_trunc`. A repeated request takes under a second. A first one takes:

| Widgets                                                                                                                      | Scope                 | One year    |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------- |
| `demanda/evolucion`, `demanda/perdidas-transporte`, `balance/balance-electrico`, and those of `generacion` except `maxima-*` | national, mainland    | 10 to 15 s  |
| The same                                                                                                                     | other systems, `ccaa` | 3 to 5 s    |
| `intercambios`                                                                                                               |                       | 2 s         |
| `generacion/maxima-*`, `demanda/potencia-maxima-instantanea`                                                                 |                       | 1 s or less |

`mercados/precios-mercados-tiempo-real` takes under a second per month, and `demanda/demanda-tiempo-real` about a second per week.

### Split a slow request

Split the widgets that take 3 s or more per year, and send the parts together:

| Scope                 | Period              | Parts                                              | Time                                                                            |
| --------------------- | ------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------- |
| National, mainland    | Up to two years     | One per calendar quarter                           | 4 to 6 s for one year, 3 to 10 s for two, and up to 18 s for two of the balance |
| National, mainland    | Three to five years | One per calendar year: smaller parts are no faster | 10 to 15 s                                                                      |
| Other systems, `ccaa` | Any                 | One per calendar year                              | 3 to 5 s for one year                                                           |

- **Parts add up exactly** to the figure of the whole range, with any `time_trunc`.
- **By `year`, every part is dated 1 January**, even one that starts in July. Add the points that share a `datetime`.
- **Every part of Ceuta or Melilla in `no-renovables-detalle-emisiones-CO2` has to reach a published day.** Join the last days to the part before them.
