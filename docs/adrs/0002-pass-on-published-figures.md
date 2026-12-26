# 0002. Pass on published figures

## Context

Some of the figures that REData publishes look wrong: a record that never happened, a month that lacks part of its data, two widgets that disagree. The server could do three things with them:

- **Correct them.** The answer looks better, but each correction is code tied to one day, one region or one series. REData revises its data without notice, so a correction can outlive the error and break a good figure. The user no longer sees what Red Eléctrica publishes.
- **Warn about them.** Every tool description fills up with exceptions that few questions need, and that go out of date in the same way.
- **Pass them on.** The answer is what Red Eléctrica publishes, errors included.

## Decision

Pass them on. The server makes REData easy to ask and quick to answer. The quality of the data belongs to Red Eléctrica.

## Consequences

- Every figure can be checked against REData.
- The code depends on how the API works, and not on what its data says.
- An error in REData reaches the LLM, and the user.
