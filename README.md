# redata-mcp

[![npm](https://img.shields.io/npm/v/redata-mcp)](https://www.npmjs.com/package/redata-mcp)
[![CI](https://github.com/fpachecoibz/redata-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/fpachecoibz/redata-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[MCP](https://modelcontextprotocol.io) server for the [REData API](https://www.ree.es/en/datos/apidata) of Red Eléctrica, the operator of the Spanish electricity system. Ask your AI assistant about electricity demand, its forecast for the next hours and why it changes, the consumption of industry and services, generation, storage, how the regions of Spain compare, peaks and records, CO2 emissions, exchanges with other countries and with the Balearic Islands, the transmission grid and its losses, prices and what they are made of, and the adjustment services that keep the grid stable.

> This is an unofficial project, not affiliated with or endorsed by Red Eléctrica.

Ask things such as:

- What are the cheapest hours of electricity tomorrow?
- How many hours has the market price been zero or negative this year?
- How much of the electricity of this year has been renewable, compared with last year?
- Is electricity demand really growing, or is it just the heat?
- Which autonomous community generates the most wind power?
- Which country does Spain export the most electricity to?
- When was the highest electricity demand ever, and how close did this winter get?

## Tools

| Tool                      | Answers                                                                                                                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_demand`              | How much electricity is being consumed right now, and how much was consumed by hour, day, month or year                                                                                                     |
| `get_demand_forecast`     | How much electricity is expected to be consumed in the next hours, when the highest demand is expected, whether more or less than expected is being consumed, and how far off the forecast was on past days |
| `get_demand_change`       | Why electricity demand goes up or down, and whether it is really growing: how much of the change comes from the temperature, how much from the working calendar, and how much is underlying                 |
| `get_business_demand`     | Whether businesses consume more or less electricity, and whether industry or services grow faster, with and without the effect of the calendar and the temperature                                          |
| `get_generation`          | How much electricity was generated and how much of it did not emit CO2, also by hour; how much was renewable, and how much came from each technology                                                        |
| `get_storage`             | How much electricity pumped hydro and batteries gave back to the grid and took from it, and how generation, storage, exchanges and demand add up                                                            |
| `get_region_comparison`   | Which autonomous community consumes or generates the most electricity, which one is the most renewable, and which ones generate less than they consume                                                      |
| `get_peaks`               | When electricity demand and renewable and emission-free generation were at their highest: the all-time records, the peak of a month, a winter or a year, and how it has changed over the years              |
| `get_emissions`           | How much CO2 is emitted by generating electricity, how much comes from each technology, and the emissions per MWh                                                                                           |
| `get_exchanges`           | How much electricity Spain imported from and exported to France, Portugal, Morocco and Andorra, and the net balance: what was scheduled, what crossed the border, and through which lines                   |
| `get_balearic_link`       | How much electricity the mainland sends to the Balearic Islands, and how it has changed                                                                                                                     |
| `get_grid_performance`    | How reliable the transmission grid is: how many outages there were, how much electricity was not supplied, how long the average interruption was, and what part of the grid was unavailable and why         |
| `get_transmission_losses` | How much electricity is lost in the transmission grid, what percentage of the demand it is, how it has changed, and in which month or on which day most was lost                                            |
| `get_grid_size`           | How many kilometers of lines the transmission grid has, by voltage, and how much it has grown                                                                                                               |
| `get_prices`              | How much electricity costs: the regulated tariff (PVPC) and the spot market price, now, tomorrow, on past days, and on average by month or year, and how many hours the spot price was zero or negative     |
| `get_price_breakdown`     | What the final price of electricity is made of, and why it goes up or down: the market, the adjustment services and their cost in euros, the capacity payments and the gas price cap                        |
| `get_adjustment_services` | Which adjustment services keep the grid stable, how much energy each one moves, up and down, and at what price                                                                                              |

The [notes](#notes) say what the data of each tool covers, how late it is published and how to read it.

## Installation

There is no API key to set up.

**Claude Desktop**

Download [redata-mcp.mcpb](https://github.com/fpachecoibz/redata-mcp/releases/latest/download/redata-mcp.mcpb) and open it with Claude Desktop, which has everything it needs to run it. To update it, download it and open it again.

The rest of the clients need [Node.js](https://nodejs.org) 24 or later. They get the latest version each time they start the server, so there is nothing to update.

**Claude Code**

```sh
claude mcp add redata -- npx -y redata-mcp
```

**Codex**

```sh
codex mcp add redata -- npx -y redata-mcp
```

**Cursor and VS Code**

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=redata&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsInJlZGF0YS1tY3AiXX0%3D)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_server-0098FF)](https://insiders.vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522redata%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522redata-mcp%2522%255D%257D)

**Other clients**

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

## Privacy

The server runs on your computer and collects no data. It only connects to the REData API, and all it sends is which data you ask for: the kind, the dates and the part of Spain.

## Notes

Spain has five electricity systems: the mainland, the Canary Islands, the Balearic Islands, Ceuta and Melilla.

REData blocks for a minute or two the connections that ask for too much in a short time. The server keeps the pace that it allows and remembers its answers for a while, so this should not happen unless something else on your connection asks REData too, such as another client with this server. After many questions in a row, or one about several years of prices, the assistant may have to wait up to a minute before it goes on.

### `get_demand`

- **Regions:** all of Spain, its electricity systems and the autonomous communities.
- **Detail:** by hour, day, month or year. By hour, up to 7 days at a time.
- **Delay:** by day, month and year, the figures of Spain and its electricity systems reach today or a couple of days ago. The points that are not complete yet are marked as partial.
- **All of Spain by hour:** real-time measurements since 2019 and up to this moment. They are not comparable with the metered figures of the rest. An hour that lacks some of them is marked as partial.
- **Electricity systems by hour:** metered figures since 2011, with the same delay.
- **Autonomous communities:** by month and year only. The last six months or so are incomplete, and marked as partial.

### `get_demand_forecast`

- **Regions:** all of Spain.
- **Detail:** by hour since 28 December 2018, up to 7 days at a time.
- **Reach:** the hours that Red Eléctrica has already published, which are the next ones and not the next days. While any is left, the answer tells the last one.
- **Forecast:** worked out by Red Eléctrica from the consumption of similar periods, the working calendar, the weather and the economic activity.
- **Demand:** the same real-time measurements as `get_demand`. The hour in progress is marked as partial, and only whole hours are compared with the forecast.
- **Scheduled:** what power plants are due to generate, without the self-consumption that does not go through the markets. Since 11 December 2025 there is also a figure that adds an estimate of it, as the demand and the forecast do since that day.
- **Past days:** some have no forecast, or only that of some hours. They are listed as missing.

### `get_demand_change`

- **Regions:** all of Spain, the mainland, the Canary Islands and the Balearic Islands.
- **Detail:** by month or year since 2011, always compared with a year earlier. Every answer adds the last 12 months. By month it covers up to 24 months at a time, and by year up to 5 years.
- **Delay:** about two days. The month and the year in progress are marked as partial.
- **Underlying change:** what is left without the temperature and the calendar, such as economic activity, electrification, efficiency and self-consumption. It is a change in %, not an amount of electricity.
- **Temperature:** compared with a year earlier, not with a normal year.

### `get_business_demand`

- **Regions:** the mainland.
- **Businesses:** those with more than 450 kW of contracted power, all together and split into industry, services and other activities. It does not cover homes, small businesses or the branches of industry.
- **Detail:** by month since 2011, up to 24 months at a time, and by year since 2012, up to 5 years. Every answer adds the last 12 months, except for periods that end in 2011.
- **Delay:** each month is published around the 23rd of the next one. The year in progress covers the months published so far, and is marked as partial.
- **Index:** the Red Eléctrica Index (IRE), with 2021 = 100. It has no unit and is not an amount of electricity, so it does not tell which sector consumes more.
- **Change:** in %, on the same months a year earlier.
- **Underlying figures:** the index and the change that Red Eléctrica publishes without the effect of the calendar and the temperature.

### `get_generation`

- **Regions:** all of Spain, its electricity systems and the autonomous communities.
- **Detail:** by hour, day, month or year. By hour, up to 7 days at a time.
- **By hour:** all of Spain and the mainland, since 2014. It has the total and the emission-free generation, but not the renewable part or the technologies.
- **Emission-free generation:** what is generated without emitting CO2, which is the renewable generation and the nuclear.
- **Delay:** the figures of Spain and its electricity systems reach today or a couple of days ago. The points that are not complete yet are marked as partial.
- **Today by hour:** it already has the hours still to come. All of them can change, and are marked as partial.
- **Autonomous communities:** by month and year only, published about four months late.

### `get_storage`

- **Regions:** all of Spain, its electricity systems and the autonomous communities.
- **Detail:** by day since 2011, and by month or year since 2007 for all of Spain.
- **Delay:** the figures of Spain and its electricity systems reach today or a couple of days ago, except those of batteries.
- **Batteries:** data since 2023, published about two weeks late.
- **Autonomous communities:** by month and year only, published about four months late.
- **Balance:** the generation, exchanges and demand that go with storage. Those of the autonomous communities lack the exchanges of the last six months or so, and are marked as partial.

### `get_region_comparison`

- **Regions:** the 15 autonomous communities of the mainland, the Canary Islands, the Balearic Islands, Ceuta and Melilla.
- **Detail:** whole months since 2011, up to 12 at a time, added up. It does not give the evolution over time.
- **Delay:** the autonomous communities have their demand and generation about four months late, and their exchanges about six. The islands, Ceuta and Melilla reach today or a couple of days ago.
- **Comparable dates:** the regions that lack part of the period are marked as partial, and the answer tells the last day that all of them reach.
- **Generation in % of the demand:** below 100%, the region generates less than it consumes. It is left out while some month of the region lacks its exchanges, because its demand is not whole.

### `get_peaks`

- **Regions:** all of Spain and its electricity systems, but not the autonomous communities.
- **Period:** since 2011, or 2014 for the emission-free generation, besides the all-time records. It covers up to 24 months at a time, or 5 years by year.
- **Detail:** one peak for the whole period or, to see how it has changed, also that of each month or year.
- **Demand:** the highest power, the highest hour and the highest day.
- **Highest power:** that of the mainland, also for all of Spain.
- **Highest hour:** that of the mainland for all of Spain. The islands, Ceuta and Melilla have it since 2016.
- **Renewable and emission-free generation:** the highest day.
- **All-time records:** also those of winter and of summer, except for the emission-free generation. For all of Spain, those of demand and of the emission-free generation are those of the mainland.
- **Delay:** the figures reach today or a couple of days ago. A period that can still change is marked as partial.

### `get_emissions`

- **Regions:** all of Spain and its electricity systems, but not the autonomous communities.
- **Detail:** by day, month or year.
- **Delay:** the emissions of some technologies are published about four weeks late.

### `get_exchanges`

- **Regions:** the whole country, with each country on the other side of the border.
- **Detail:** by day, month or year.
- **Physical exchanges:** the electricity that crossed the border, by day since 2011, and by month or year since 1990. Published about two weeks late.
- **Scheduled exchanges:** the electricity that was agreed to be exchanged, mostly by buying and selling in the markets, since 2014. They reach today, whose figures can still change and are marked as partial.
- **Lines:** the physical exchanges of each of the 21 lines that cross the border, with the same dates and delay. It gives the total of every line with a country, or the evolution of one line.

### `get_balearic_link`

- **Regions:** the link between the mainland and the Balearic Islands.
- **Detail:** by day, month or year since November 2011.
- **Delay:** the figures reach today, which can still change and is marked as partial.
- **Net figure:** what the mainland sends minus what it receives, in MWh. It does not tell what went in each direction.

### `get_grid_performance`

- **Regions:** all of Spain, the mainland, the Canary Islands and the Balearic Islands.
- **Detail:** by month or year. By month it covers up to 24 months at a time, and by year up to 5 years.
- **First date:** 2015 for all of Spain, 2005 for the mainland, and 2006 for the Canary Islands and the Balearic Islands.
- **Delay:** each month is published during the next one. The year in progress covers the months published so far, and is marked as partial.
- **Outages:** those of the high-voltage transmission grid, not those of the local distribution networks that reach homes.
- **Average interruption time:** in minutes. That of a year is not the sum of its months, so ask for it by year.
- **Unavailability:** the percentage of the grid that was out of service, for planned work too. It does not mean that anyone lost supply.
- **Causes:** force majeure and third parties have their own figure, which is not part of the total.

### `get_transmission_losses`

- **Regions:** all of Spain, the mainland, the Canary Islands and the Balearic Islands.
- **Detail:** by day since 2014, and by month or year since 2006. By day it covers up to 366 days at a time, by month up to 24 months, and by year up to 5 years.
- **Islands:** by month and year, since June 2006. The Balearic Islands have no data from January 2011 to July 2014. The figures of Spain do not include the islands on the dates when they have no data, and are marked as partial.
- **Delay:** about two weeks, and about two months for the Canary Islands. The points that are not complete yet are marked as partial.
- **Losses:** those of the high-voltage transmission grid, not those of the local distribution networks that reach homes.
- **Percentage:** the losses divided by the demand. When some losses are not published, it compares only the days and the regions that have both figures.

### `get_grid_size`

- **Regions:** all of Spain, the mainland, the Canary Islands and the Balearic Islands.
- **Detail:** by year since 2005, with no limit on the number of years.
- **Length:** that of the end of each year. The year in progress has the latest one published, and is marked as partial.
- **Kilometers:** those of circuit, so a line that carries two circuits counts twice.
- **Voltages:** 400 kV, 220 kV, and 132 kV or less.

### `get_prices`

- **Regions:** the mainland.
- **Detail:** by quarter of an hour, hour, day, month or year. By quarter of an hour it covers up to 2 days at a time, by month it covers up to 24 months at a time, and by year up to 5 years.
- **Spot price:** since 2014, and by quarter of an hour since 2025. The four quarters of each hour have the same price until 30 September 2025, because the market still set it by hour.
- **PVPC:** by hour or longer, since June 2021, so the average of that year covers its last seven months and is marked as partial. It includes tolls and charges, but not taxes or the fixed charge for contracted power, so it is not the cost of a bill.
- **Zero and negative hours:** how many hours the spot price was exactly zero, and how many below it, by day, month or year. A household on the PVPC still pays tolls and charges in them.
- **Tomorrow:** available once its prices are published.
- **Averages:** every hour counts the same, so they differ from the day-ahead price of `get_price_breakdown`.
- **Incomplete prices:** an hour, day, month or year that lacks part of its prices is marked as partial, and so is the average of a period that does. The cheapest and the most expensive are chosen among the complete ones.

### `get_price_breakdown`

- **Regions:** the mainland.
- **Detail:** by month or year since 2014. By month it covers up to 24 months at a time, and by year up to 5 years.
- **Delay:** each month is published around the 11th of the next one. The year in progress is marked as partial.
- **Final price:** the average for all consumers, before tolls, charges and taxes, so it is not the cost of a bill.
- **Averages:** weighted by energy, so the hours and months with more electricity count more.
- **Cost in euros:** that of the adjustment services.

### `get_adjustment_services`

- **Regions:** the mainland.
- **Detail:** by month or year since 2014. By month it covers up to 24 months at a time, and by year up to 3 years.
- **Delay:** the month in progress reaches today or a couple of days ago, depending on the service. It is marked as partial, and so is a month or a year that ended less than about ten days ago.
- **Services:** technical constraints, secondary reserve and the energy used from it, tertiary energy, deviation management and additional power reserve. One that was not used in a month or a year is left out.
- **Energy:** in MWh, upward when plants generate more and downward when they generate less. The secondary reserve is power kept ready, in MW.
- **Prices:** in €/MWh. The downward price is what plants pay back for the electricity that they do not generate. When it is negative, they are paid for it.
- **Totals:** the total energy and the balancing energy are figures of their own, not the sum of the services.
- **Whole period:** it adds up the energy, and gives the average of the prices that can be worked out from their months or years. The rest are in each month or year.
- **Cost in euros:** in `get_price_breakdown`, with the weight of these services in the final price.

## Contributing

To ask a question, report a problem or suggest something, [open an issue](https://github.com/fpachecoibz/redata-mcp/issues/new/choose), in English or Spanish.

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) to get started, and [SECURITY.md](SECURITY.md) to report a vulnerability.

[![Contributors](https://contrib.rocks/image?repo=fpachecoibz/redata-mcp)](https://github.com/fpachecoibz/redata-mcp/graphs/contributors)

## License

The code is under the [MIT](LICENSE) license, which does not cover the data. The data comes from Red Eléctrica, and its terms are the ones that apply:

- **REData API:** [its page](https://www.ree.es/en/datos/apidata) offers the data to third parties for their own purposes, without naming a license.
- **Website of Red Eléctrica:** its [legal notice](https://www.ree.es/es/aviso-legal) (in Spanish) allows its contents to be published for information and not for commercial purposes, citing Red Eléctrica as the source, with the date of the last update and without altering their meaning. It does not say whether it applies to the API.

If you publish the data, cite Red Eléctrica as the source. Before any commercial use, ask Red Eléctrica.
