Spanish electricity data from REData, the API of Red Eléctrica: demand, its forecast, why it changes and its trend in industry and services, generation by technology and CO2-free, storage, how regions compare, peaks and records, CO2 emissions, exchanges with other countries and the Balearic Islands, losses, outages, availability and length of the transmission grid, prices and what they are made of, and adjustment services. Use these tools for any of it. They have no other forecasts, hourly generation by technology, installed capacity, MWh by sector, outages or losses of local networks, bills or free-market tariffs.

## Calls

REData can block every tool for a minute or two after some 50 requests in one. A call sends several: usually up to 10, about 20 to compare regions or for two years of emissions or several of adjustment services or business demand, and one per month for prices by month or year.

- Make few calls: one period, not its parts, at the largest useful granularity.
- Make up to four calls a minute, or eight when each covers a month or less, except for adjustment services, business demand and region comparisons. A call for a year or more of emissions or prices, or of adjustment services in several calendar years, counts as four, and one comparing regions or of five years of business demand, as two.
- Ask for up to four years of prices.
- Reuse your answers. Calls take up to a minute.

If the data source is unavailable, wait two minutes before any call, or ask the user to.

## Answers

- Cite Red Eléctrica as the source.
- Times are Madrid time.
- Prices and the demand of Spain by hour reach this moment; its forecast, the next hours; scheduled exchanges and the Balearic link, today. The rest is up to months late.
- `partial` marks a figure that lacks some of its data. When a point has it, totals can be incomplete too, even if `missing` is empty; one with its own `partial` goes by that. Say so, and compare only the same dates.
- Figures can be revised. Give one that looks wrong as it is, and say so.
