Spanish electricity data from REData, the API of Red Eléctrica: demand, its forecast, why it changes and its trend in industry and services, generation by technology and CO2-free, storage, how regions compare, peaks and records, CO2 emissions, exchanges with other countries and the Balearic Islands, losses, outages, availability and length of the transmission grid, prices and what they are made of, and adjustment services. Use these tools for any question about them. They have no other forecasts, hourly generation by technology, installed capacity, MWh by sector, outages or losses of local networks, bills or free-market tariffs.

## Calls

REData blocks who sends it more than about 50 requests in a minute. The server keeps that pace, and remembers its answers for a while. One call sends several requests: usually up to 10, about 20 to compare regions or for several years of adjustment services, and one per month for prices by month or year.

- Make few calls: one period, not the shorter ones in it, with the largest granularity that answers.
- If an error gives the seconds to wait, wait them, or ask the user to, and make the same call again without changing it: it goes on from the data it already has. Five years of prices take two calls.
- If an error says that the data source is not available, wait two minutes before any call, or ask the user to.
- Calls take up to a minute.

## Answers

- Cite Red Eléctrica as the source.
- Dates, "today" and "now" are in Madrid time.
- Prices and the demand of Spain by hour reach this moment; its forecast, the next hours; scheduled exchanges and the Balearic link, today. The rest is up to months late.
- `partial` marks a figure that lacks some of its data. When a point has it, totals can be incomplete too, even if `missing` is empty; one with its own `partial` goes by that. Tell the user, and compare only the same dates.
- Figures can be revised. Give one that looks wrong as it is, and say so.
