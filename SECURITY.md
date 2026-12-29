# Security policy

## Supported versions

Security fixes are released for the latest published version.

## Reporting a vulnerability

Please do not open a public issue. [Report it privately on GitHub](https://github.com/fpachecoibz/redata-mcp/security/advisories/new) and include:

- the affected version
- the steps to reproduce it
- the impact you expect

## What to report

The server runs on the user's computer, has no credentials and connects only to the REData API. A vulnerability is anything that breaks that or takes advantage of it, such as:

- running code, or reading or changing files, through the arguments of a tool or an answer from REData
- sending data anywhere else, or more than [what the server needs to ask](README.md#privacy)
- a package on npm or an extension that does not match the code of its release

Report these somewhere else:

- **Figures that look wrong:** in [an issue](https://github.com/fpachecoibz/redata-mcp/issues/new/choose).
- **Vulnerabilities in the REData API:** to Red Eléctrica.
- **Vulnerabilities in an MCP client:** to whoever makes it.
