Data on the Spanish electricity system from the REData API of its operator, Red Eléctrica: demand, why it changes and its trend in industry and services, generation by technology, storage, peaks and records, CO2 emissions, exchanges with other countries and the Balearic Islands, the outages, availability and length of the transmission grid, prices and what they are made of, and adjustment services. Use these tools for any question about them, now or in the past. They have no forecasts, hourly generation, installed capacity, MWh by sector, outages of local networks, bills or free-market tariffs.

## Calls

REData can block every tool for a minute or two after about 50 requests in a minute. One call sends several: usually 10 or fewer, about 20 for two years of emissions or several of adjustment services or business demand, and one per month for prices by month or year.

- Make few calls: one period, not the shorter ones inside it, with the largest granularity that answers.
- Make up to four calls a minute, or eight when each covers a month or less, except for adjustment services and business demand. A call for a year or more of emissions or prices, or of adjustment services in several calendar years, counts as four, and one for five years of business demand as two.
- Ask for up to four years of prices per call.
- Reuse the answers you have. A call can take up to a minute.

If an error says the data source is not available, wait two minutes before any call, or tell the user to.

## Answers

- Dates, "today" and "now" are in Madrid time.
- Prices and the demand of Spain by hour reach this moment; scheduled exchanges and the Balearic link, today. The rest is days to months late.
- `partial` marks a figure that lacks some of its data. When a point has it, totals can be incomplete too, even if `missing` is empty; one with its own `partial` goes by that. Tell the user, and compare only periods with the same dates.
- Red Eléctrica publishes the figures, and can revise them. Give one that looks wrong as it is, and say so.
