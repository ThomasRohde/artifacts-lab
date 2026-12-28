# Contributing to Artifacts Lab

Use a Windows x64 checkout with Node.js and npm. Choose a regular directory outside hidden or protected folders. Tests exercise real file handles and intentionally reject those locations. See [the README](README.md) for startup and [Windows builds](docs/packaging.md) for packaging prerequisites.

Run the same checks as the [Windows workflow](.github/workflows/ci.yml) from a fresh checkout.

```powershell
npm ci
npm run check
npm run lint
npm test
npm run build
npm run docs:check
npm run apps
```

The unit tests use controlled inputs and need no funded provider account. Add a regression test for behavior changes. For an adapter, follow [Extend a capability](docs/architecture.md#extend-a-capability) and run `npm run docs` after changing its contract. Commit the regenerated files with the implementation. For permissions, cover both the permitted action and the denied path. Keep application privileges in the host and update the [SDK guide](docs/sdk.md) when its contract changes.

## Desktop checks

On an interactive Windows test desktop, run `npm run test:experience` for the frame, approvals and Markdown or `npm run test:offline` for import, installation, profile boundaries and display scales. Use `npm run test:placement` for window and settings persistence across Electron restarts. Build first. These tests use disposable profiles and can inspect installed clients during startup. The profile tests expect Work to be unconfigured. Never change workplace policy to satisfy a test.

See the [verification matrix](docs/verification.md) for the platform, flagship, guide, migration, packaging, update and display checks. Review other test scripts before running them. In particular, `test:desktop`, provider probes and live edit tests can consume account quota, access local account services or create local exports. They are outside CI.

## Pull requests

Explain the change, how to try it and which checks you ran. Show UI changes with synthetic data. Keep logs, screenshots of accounts, local paths, private exports, binaries and credentials out of commits. Inspect `git diff --cached` before submitting. Use [private reporting](SECURITY.md) for security issues.
