Data on the Spanish electricity system from REData, the API of Red Eléctrica: demand, its forecast, why it changes and its trend in industry and services, generation by technology and CO2-free, storage, peaks and records, CO2 emissions, exchanges with other countries and the Balearic Islands, losses, outages, availability and length of the transmission grid, prices and what they are made of, and adjustment services. Use these tools for any question about them. They have no other forecasts, hourly generation by technology, installed capacity, MWh by sector, outages or losses of local networks, bills or free-market tariffs.

## Calls

REData can block every tool for a minute or two after about 50 requests in a minute. One call sends several: usually up to 10, about 20 for two years of emissions or several of adjustment services or business demand, and one per month for prices by month or year.

- Make few calls: one period, not the shorter ones in it, with the largest granularity that answers.
- Make up to four calls a minute, or eight when each covers a month or less, except for adjustment services and business demand. A call for a year or more of emissions or prices, or of adjustment services in several calendar years, counts as four, and one for five years of business demand as two.
- Ask for up to four years of prices per call.
- Reuse the answers you have. Calls take up to a minute.

If an error says the data source is unavailable, wait two minutes before any call, or tell the user to.

## Answers

- Dates, "today" and "now" are in Madrid time.
- Prices and the demand of Spain by hour reach this moment; its forecast, the next hours; scheduled exchanges and the Balearic link, today. The rest is up to months late.
- `partial` marks a figure that lacks some of its data. When a point has it, totals can be incomplete too, even if `missing` is empty; one with its own `partial` goes by that. Tell the user, and compare only the same dates.
- Figures can be revised. Give one that looks wrong as it is, and say so.
