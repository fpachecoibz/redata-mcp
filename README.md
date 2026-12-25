# redata-mcp

[![npm](https://img.shields.io/npm/v/redata-mcp)](https://www.npmjs.com/package/redata-mcp)
[![CI](https://github.com/fpachecoibz/redata-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/fpachecoibz/redata-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[MCP](https://modelcontextprotocol.io) server for the [REData API](https://www.ree.es/en/datos/apidata) of Red Eléctrica, the operator of the Spanish electricity system. Ask your AI assistant about electricity demand, generation, storage, peaks and records, CO2 emissions, cross-border exchanges and prices.

> This is an unofficial project, not affiliated with or endorsed by Red Eléctrica.

## Tools

| Tool             | Answers                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_demand`     | How much electricity is being consumed right now, and how much was consumed by hour, day, month or year                                          |
| `get_generation` | How much electricity was generated, how much was renewable, and how much came from each technology                                               |
| `get_storage`    | How much electricity pumped hydro and batteries gave back to the grid and took from it, and how generation, storage, exchanges and demand add up |
| `get_peaks`      | When electricity demand and renewable generation were at their highest: the all-time records, and the peak of a month, a winter or a year        |
| `get_emissions`  | How much CO2 is emitted by generating electricity, how much comes from each technology, and the emissions per MWh                                |
| `get_exchanges`  | How much electricity Spain imported from and exported to France, Portugal, Morocco and Andorra, and the net balance                              |
| `get_prices`     | How much electricity costs: the regulated tariff (PVPC) and the spot market price, now, tomorrow, on past days, and on average by month or year  |

`get_demand` and `get_generation` cover all of Spain or one part of it, by day, month or year. Autonomous communities have data by month and year only, published about four months late for generation and six for demand. `get_demand` also covers the demand by hour, up to 7 days at a time: for all of Spain since 2019 and up to this moment, and for the Canary Islands, the Balearic Islands, Ceuta and Melilla since 2011, published a few days late. The hourly demand of Spain comes from real-time measurements, which include an estimate of self-consumption since 11 December 2025, so it does not add up to the daily figures. `get_storage` covers all of Spain or one part of it, by day since 2011, and by month or year since 2007 for all of Spain. Batteries have data since 2023, are published about two weeks late, and their figures for the current month are provisional. Autonomous communities have data by month and year only, about four months late, without the generation, exchanges and demand that go with storage, and they leave out most of the batteries installed since 2026. `get_peaks` covers all of Spain and its electricity systems, but not the autonomous communities, since 2011 and up to 24 months at a time, besides the all-time records. The highest power is that of the mainland, and the highest hour is only available for the islands, Ceuta and Melilla, since 2016. Its demand figures leave out self-consumption. `get_emissions` covers all of Spain and its electricity systems, but not the autonomous communities, by day, month or year; the emissions of some technologies are published about four weeks late. `get_exchanges` covers the physical exchanges of the whole country, by day since 2011 and by month or year since 1990; they are published about two weeks late. `get_prices` covers the mainland, by hour, day, month or year, up to tomorrow once its prices are published: the spot price since 2014, and the PVPC since June 2021, so 2021 has no yearly PVPC. By month it covers up to 24 months at a time, and by year up to 5 years. Its averages count every hour the same. The PVPC includes tolls and charges, but not taxes or the fixed charge for contracted power, so it is not the cost of a bill.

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

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) to get started, and [SECURITY.md](SECURITY.md) to report a vulnerability.

[![Contributors](https://contrib.rocks/image?repo=fpachecoibz/redata-mcp)](https://github.com/fpachecoibz/redata-mcp/graphs/contributors)

## License

[MIT](LICENSE)
