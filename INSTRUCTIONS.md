Data on the Spanish electricity system, published by its operator, Red Eléctrica, in the REData API: demand and why it changes, generation by technology, storage, peaks and records, CO2 emissions, cross-border exchanges, the outages, availability and length of the transmission grid, prices and what they are made of, and the adjustment services. Use these tools for any question about them in Spain, now or in past years. They have no forecasts, hourly generation, installed capacity, outages of local networks, bills or free-market tariffs.

## Calls

REData can block this connection, for every tool and a minute or two, after about 50 requests in a minute. One call sends several: usually 10 or fewer, about 20 for two years of emissions or several of adjustment services, and one per month of the period for prices by month or year.

- Make few calls: one period instead of the shorter ones inside it, with the largest granularity that answers.
- Make up to four calls a minute, or eight when each covers a month or less, except for adjustment services. A call for a year or more of emissions or prices, or of adjustment services in more than one calendar year, counts as four.
- Ask for up to four years of prices per call: five are 60 requests.
- Reuse the answers you have. A call can take up to a minute.

When an error says that the data source is not available, wait two minutes before calling any tool, or tell the user to ask again then.

## Answers

- Dates and hours are in Madrid time, and so are "today" and "now".
- Prices, and the demand of Spain by hour, reach this moment. The rest arrives late, from days to months.
- `partial` marks a figure that lacks some of its data. When a point has it, the totals of the period can be incomplete too, even if `missing` is empty; a total or a summary with its own `partial` goes by that one. Tell the user, and compare only periods that cover the same dates.
- The figures are the ones Red Eléctrica publishes, and it can revise them. Give one that looks wrong as it is, and say so.
