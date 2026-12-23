# 0001. One tool per intent

## Context

REData serves about 70 widgets, with Spanish names, their own indicator codes and different limits. Responses rarely carry units. The LLM has to pick a tool and fill in its arguments from a question in plain language.

- **One tool per widget** covers everything, but the definitions fill the client's context and many look alike, so the LLM picks badly.
- **One generic tool** that takes a widget name is little code, but the LLM has to know REData to use it.

## Decision

Offer a few tools, each for one thing a person wants to know, such as demand, generation or prices. The server works out which widgets and indicators answer it.

## Consequences

- The LLM chooses among a few clearly different tools, and needs no knowledge of REData.
- Knowledge of each widget lives in the server, where it can be tested.
- Widgets that answer none of those questions are out of reach.
- A question that shares the intent of a tool extends that tool. One with its own intent gets its own tool.
