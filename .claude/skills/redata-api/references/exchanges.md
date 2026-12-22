# intercambios: cross-border exchanges

All widgets accept `day`, `month` and `year`, in a single scope: send no geo parameters. All values MWh, seen from Spain: exports negative, imports positive, `saldo` = imports + exports (negative means net exporter).

| Widget                                                                                                                        | Data                                                                                                                        | Shape                         |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `todas-fronteras-fisicos`                                                                                                     | Physical exchanges of the four borders at once                                                                              | nested, one group per country |
| `frontera-fisicos`                                                                                                            | Physical, all borders added                                                                                                 | flat                          |
| `francia-frontera`, `portugal-frontera`, `marruecos-frontera`, `andorra-frontera`                                             | Physical, one border                                                                                                        | flat                          |
| `lineas-francia`, `lineas-portugal`, `lineas-marruecos`, `lineas-andorra`                                                     | Physical, line by line                                                                                                      | nested, one group per line    |
| `todas-fronteras-programados`                                                                                                 | Scheduled (commercial) exchanges of the four borders                                                                        | nested, one group per country |
| `frontera-programados`                                                                                                        | Scheduled, all borders added                                                                                                | flat                          |
| `francia-frontera-programado`, `portugal-frontera-programado`, `marruecos-frontera-programado`, `andorra-frontera-programado` | Scheduled, one border                                                                                                       | flat                          |
| `enlace-baleares`                                                                                                             | Mainland to Balearic Islands link, one indicator (1473). Negative: energy sent to the islands; positive: received from them | flat                          |

## Indicators

Read the direction from `attributes.type`: `export`, `import` or `saldo`.

| Widgets                                         | Export id             | Import id            | `saldo` id       |
| ----------------------------------------------- | --------------------- | -------------------- | ---------------- |
| Physical, any border                            | 10310                 | 10309                | the country name |
| `frontera-programados`                          | 10238                 | 10237                | `Intercambios`   |
| Scheduled France / Portugal / Morocco / Andorra | 102 / 103 / 104 / 105 | 98 / 99 / 100 / none | the country name |
| `lineas-*`                                      | see [Lines](#lines)   | see [Lines](#lines)  | the line name    |

- 10310 and 10309 are the same for every border, so in nested widgets identify a series by group and id.
- Country ids follow the language: `Marruecos` with `es`, `Morocco` with `en`. `Intercambios` is the same in both.
- Andorra has no scheduled imports, and Morocco often lacks one direction by `day`.
- In `lineas-*`, export and import share the line name as title, so read the direction from `type`. A line with no data keeps its group with `"content": []` and a slug as `title` (`rosal-ficalho-fisicos`).

```json
{
  "type": "francia",
  "id": "Francia",
  "attributes": {
    "title": "francia",
    "content": [
      {
        "type": "Exportación",
        "id": "10310",
        "groupId": "Francia",
        "attributes": {
          "type": "export",
          "values": [
            {
              "value": -434909.499,
              "percentage": 0.3222,
              "datetime": "2023-10-01T00:00:00.000+02:00"
            }
          ]
        }
      },
      {
        "type": "Importación",
        "id": "10309",
        "groupId": "Francia",
        "attributes": {
          "type": "import",
          "values": [
            {
              "value": 914786.953,
              "percentage": 0.6778,
              "datetime": "2023-10-01T00:00:00.000+02:00"
            }
          ]
        }
      },
      {
        "type": "saldo",
        "id": "Francia",
        "groupId": "Francia",
        "attributes": {
          "type": "saldo",
          "composite": true,
          "values": [
            { "value": 479877.454, "percentage": 1, "datetime": "2023-10-01T00:00:00.000+02:00" }
          ]
        }
      }
    ]
  }
}
```

## Lines

Each group holds export, import and `saldo`. The id of the group and of its `saldo` is the line name, exactly as written here.

| Widget             | Line                        | Export id | Import id |
| ------------------ | --------------------------- | --------- | --------- |
| `lineas-francia`   | `Irún - Errondenia`         | 1550      | 1529      |
|                    | `Arkale - Argia`            | 1551      | 1530      |
|                    | `Hernani - Argia`           | 1552      | 1531      |
|                    | `Biescas - Pragnéres`       | 1553      | 1532      |
|                    | `Benós - Lac D'Oo`          | 1554      | 1533      |
|                    | `Santa Llogaia - Baixas`    | 1555      | 1534      |
|                    | `Vic-Baixas`                | 1556      | 1535      |
| `lineas-portugal`  | `Cartelle - Lindoso`        | 1557      | 1536      |
|                    | `Conchas - Lindoso`         | 1558      | 1537      |
|                    | `Aldeadávila - Lagoaça`     | 1559      | 1538      |
|                    | `Aldeadávila - Pocinho1`    | 1560      | 1539      |
|                    | `Aldeadávila - Pocinho2`    | 1561      | 1540      |
|                    | `Saucelle - Pocinho`        | 1562      | 1541      |
|                    | `Cedillo - Falagueira`      | 1563      | 1542      |
|                    | `Badajoz - Alcáçovas`       | 1564      | 1543      |
|                    | `Brovales - Alqueva`        | 1565      | 1544      |
|                    | `Encinasola - Barrancos`    | 1566      | 1545      |
|                    | `Puebla de Guzmán - Tavira` | 1567      | 1546      |
|                    | `Rosal - Ficalho`           | 1568      | 1547      |
| `lineas-marruecos` | `P. de la Cruz - Melloussa` | 1569      | 1548      |
| `lineas-andorra`   | `Adrall - Margineda`        | 1549      | 1528      |

## Earliest data

By `month` and `year` no `start_date` is rejected as too early.

| Data                                      | Starts        |
| ----------------------------------------- | ------------- |
| Physical exchanges, by border and by line | At least 1990 |
| Balearic link                             | November 2011 |
| Scheduled exchanges, by border and total  | January 2014  |
