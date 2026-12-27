# Security and privacy

## Reporting a vulnerability

Please keep sensitive findings private. Use **Security → Report a vulnerability** on GitHub if available. If the button is missing, open an issue asking for a private reporting channel, without including vulnerability details.

Include the Lab version, Windows version, profile type, expected permission prompt and a minimal reproduction with synthetic data. Omit keys, account identifiers, employer policies, transcripts, screenshots of private apps, databases and profile directories.

## Trust boundaries

- Review exports before importing. A checksum checks the file contents. Anyone can create an export and calculate a checksum.
- The Electron host compiles artifact source and brokers operations for sandboxed views. A local agent CLI or custom MCP executable runs under your Windows account. Only configure software you trust.
- A provider can receive prompts, source, attachments and approved handover context. Review screenshots before sending. Save Personal keys in Connections. Keep secrets out of source, tool arguments and chat.
- **Always allow** can authorize future inputs. Review saved grants under **Permissions**. Foreground YOLO may authorize writes or data transfers. It never approves metered billing or overrides Work policy.
- Personal and Work separate application state. Both can run under one Windows user. Use your organization's approved environment for sensitive data.
- Normal source launches can use the same profiles as installed builds. Use a disposable Windows account for untrusted branches. Avoid running changes from unknown contributors on a machine with signed-in agents.

See [architecture](docs/architecture.md), [profiles and permissions](docs/profiles.md) and [provider access](docs/providers.md).
