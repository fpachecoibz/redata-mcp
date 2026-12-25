# redata-mcp

[![npm](https://img.shields.io/npm/v/redata-mcp)](https://www.npmjs.com/package/redata-mcp)
[![CI](https://github.com/fpachecoibz/redata-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/fpachecoibz/redata-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[MCP](https://modelcontextprotocol.io) server for the [REData API](https://www.ree.es/en/datos/apidata) of Red Eléctrica, the operator of the Spanish electricity system. Ask your AI assistant about electricity demand and why it changes, generation, storage, peaks and records, CO2 emissions, cross-border exchanges, prices and what they are made of.

> This is an unofficial project, not affiliated with or endorsed by Red Eléctrica.

## Tools

| Tool                  | Answers                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_demand`          | How much electricity is being consumed right now, and how much was consumed by hour, day, month or year                                                                                     |
| `get_demand_change`   | Why electricity demand goes up or down, and whether it is really growing: how much of the change comes from the temperature, how much from the working calendar, and how much is underlying |
| `get_generation`      | How much electricity was generated, how much was renewable, and how much came from each technology                                                                                          |
| `get_storage`         | How much electricity pumped hydro and batteries gave back to the grid and took from it, and how generation, storage, exchanges and demand add up                                            |
| `get_peaks`           | When electricity demand and renewable generation were at their highest: the all-time records, and the peak of a month, a winter or a year                                                   |
| `get_emissions`       | How much CO2 is emitted by generating electricity, how much comes from each technology, and the emissions per MWh                                                                           |
| `get_exchanges`       | How much electricity Spain imported from and exported to France, Portugal, Morocco and Andorra, and the net balance                                                                         |
| `get_prices`          | How much electricity costs: the regulated tariff (PVPC) and the spot market price, now, tomorrow, on past days, and on average by month or year                                             |
| `get_price_breakdown` | What the final price of electricity is made of, and why it goes up or down: the market, the adjustment services and their cost in euros, the capacity payments and the gas price cap        |

The [notes](#notes) say what the data of each tool covers, how late it is published and how to read it.

## Installation

You need [Node.js](https://nodejs.org) 24 or later. There is no API key to set up.

**Claude Code**

```sh
claude mcp add redata -- npx -y redata-mcp
```

**Claude Desktop, Cursor and other clients**

Add the server to the client's MCP configuration file:

```json
{
  "mcpServers": {
    "redata": {
      "command": "npx",
      "args": ["-y", "redata-mcp"]
    }
  }
}
```

## Notes

Spain has five electricity systems: the mainland, the Canary Islands, the Balearic Islands, Ceuta and Melilla.

### `get_demand`

- **Regions:** all of Spain, its electricity systems and the autonomous communities.
- **Detail:** by hour, day, month or year.
- **Autonomous communities:** by month and year only, published about six months late.
- **By hour:** up to 7 days at a time. All of Spain has data since 2019 and up to this moment. The Canary Islands, the Balearic Islands, Ceuta and Melilla have it since 2011, published a few days late.
- **All of Spain by hour:** the figures come from real-time measurements, which include an estimate of self-consumption since 11 December 2025, so they do not add up to the daily ones.

### `get_demand_change`

- **Regions:** all of Spain, the mainland, the Canary Islands and the Balearic Islands.
- **Detail:** by month since 2012 and by year since 2011, always compared with a year earlier. Every answer adds the last 12 months. By month it covers up to 24 months at a time, and by year up to 5 years.
- **Delay:** each month is published a few days after it ends. The month in progress is left out, and a year in progress covers the months published so far and is marked as partial.
- **Revisions:** the last month or two are marked as provisional, because they can still change by up to about one point.
- **Underlying change:** what is left without the temperature and the calendar, such as economic activity, electrification, efficiency and self-consumption. It is a change in %, not an amount of electricity.
- **Temperature:** compared with a year earlier, not with a normal year.
- **Difference with `get_demand`:** the change worked out from its figures is up to 0.8 points higher in 2023 and 0.4 in 2025 for all of Spain, and up to 1.2 in 2023 for the Canary Islands, because the level of its series steps up in those years. Take percentages from here and amounts from there.
- **Canary Islands:** some months from October 2013 to October 2015 differ by up to 7 points from the change in `get_demand`.
- **Leap years:** in February of a leap year and of the year after, the extra day can count in any of the three parts.

### `get_generation`

- **Regions:** all of Spain, its electricity systems and the autonomous communities.
- **Detail:** by day, month or year.
- **Autonomous communities:** by month and year only, published about four months late.

### `get_storage`

- **Regions:** all of Spain, its electricity systems and the autonomous communities.
- **Detail:** by day since 2011, and by month or year since 2007 for all of Spain.
- **Batteries:** data since 2023, published about two weeks late. The figures for the current month are provisional.
- **Autonomous communities:** by month and year only, published about four months late. They come without the generation, exchanges and demand that go with storage, and leave out most of the batteries installed since 2026.

### `get_peaks`

- **Regions:** all of Spain and its electricity systems, but not the autonomous communities.
- **Period:** since 2011 and up to 24 months at a time, besides the all-time records.
- **Highest power:** that of the mainland.
- **Highest hour:** only for the islands, Ceuta and Melilla, since 2016.
- **Self-consumption:** left out of the demand figures.

### `get_emissions`

- **Regions:** all of Spain and its electricity systems, but not the autonomous communities.
- **Detail:** by day, month or year.
- **Delay:** the emissions of some technologies are published about four weeks late.

### `get_exchanges`

- **Regions:** the whole country.
- **Detail:** by day since 2011, and by month or year since 1990.
- **Delay:** published about two weeks late.
- **Physical exchanges:** the figures are the electricity that crossed the border.

### `get_prices`

- **Regions:** the mainland.
- **Detail:** by hour, day, month or year. By month it covers up to 24 months at a time, and by year up to 5 years.
- **Spot price:** since 2014.
- **PVPC:** since June 2021, so 2021 has no yearly PVPC. It includes tolls and charges, but not taxes or the fixed charge for contracted power, so it is not the cost of a bill.
- **Tomorrow:** available once its prices are published.
- **Averages:** every hour counts the same, so they differ from the day-ahead price of `get_price_breakdown`.

### `get_price_breakdown`

- **Regions:** the mainland.
- **Detail:** by month or year since 2014. By month it covers up to 24 months at a time, and by year up to 5 years.
- **Delay:** each month is published around the 11th of the next one. A year in progress covers the months published so far, and is marked as partial.
- **Final price:** the average for all consumers, before tolls, charges and taxes, so it is not the cost of a bill.
- **Averages:** weighted by energy, so the hours and months with more electricity count more.
- **Difference:** the part of the final price that REData does not explain with its components. Until June 2020 it is the interruptibility service. Since June 2025 it is negative, because the components add up to 1 to 2 €/MWh more than the final price.
- **Gas price cap:** it only appears in the months when it changed the price, from June 2022 to February 2023.
- **Cost in euros:** calculated as the price of the adjustment services times the energy of each month. Since June 2025 it is higher than the cost that REData publishes, which leaves out part of the components.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) to get started, and [SECURITY.md](SECURITY.md) to report a vulnerability.

[![Contributors](https://contrib.rocks/image?repo=fpachecoibz/redata-mcp)](https://github.com/fpachecoibz/redata-mcp/graphs/contributors)

## License

[MIT](LICENSE)
