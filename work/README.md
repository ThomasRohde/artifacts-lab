# Artifacts Lab Work

Run `npx artifacts-lab@4` with Node.js 24 LTS or newer, npm and an existing Chrome or Edge browser. The browser displays a number. Enter it in the launching terminal. Closing the tab leaves Work running. Type `revoke` to disconnect browsers or press Ctrl+C to stop.

Use `--no-open` to open the loopback address yourself, `--port 4210` for a fixed port or `--profile work` for compatibility. Run `npx --offline artifacts-lab@4` with a populated npm cache. Registry policy and npm configuration apply. Data stays in ~/.artifacts-lab-work outside the cache.

## Upgrading from 3.x

4.x opens Work in a browser. 3.x remains the native launcher. No existing profile, apps, sign-ins or permissions are imported automatically. Personal runs in [Artifacts Lab Desktop](https://github.com/ThomasRohde/artifacts-lab/releases). Open your existing Windows shortcut or pin `npx artifacts-lab@3` for the older launcher.

See the [Work setup guide](https://github.com/ThomasRohde/artifacts-lab/blob/main/docs/work.md) and [workstation review](https://github.com/ThomasRohde/artifacts-lab/blob/main/docs/work-it.md) for deployment, policy and the scope of optional agent and Gateway integrations. Core Work needs no AI account.

The package ships prebuilt JavaScript, the SDK, examples and offline model data. It requires no npm runtime dependencies or install scripts. See SBOM.json, THIRD-PARTY.txt and MODEL.md. Keep the terminal and browser on a trusted workstation. Same-user processes are outside the protection of browser pairing.
