# Security and privacy
> Browser Work has a separate [local server threat model and IT review](docs/work-it.md). Desktop permissions do not extend to Work.


## Report a security problem

Keep sensitive findings private. Use **Security → Report a vulnerability** on GitHub if available. If the button is missing, ask for a private reporting channel in an issue without including exploit details. Include the Lab version, Windows version, profile type, expected approval and a minimal reproduction with synthetic data. Omit keys, account identifiers, employer policies, transcripts, screenshots of private apps, databases and profile directories.

## Decide what to trust

* Treat generated code, packages, website data, documents, service replies and model output as untrusted. Read the source before installation. Source package hashes detect accidental changes. They cannot prove who made an app.
* Lab is a local Windows program. The Electron host, installed provider clients, OS services and any explicitly trusted external connector program run with your Windows account's authority. Authorize only software you trust. Run an unfamiliar checkout in a disposable Windows account or VM. An alternate test root still sees the Windows user's installed clients.
* External providers receive the selected request, source or attachments and operate under their own privacy and billing terms. Review screenshots and transferred context. Keep passwords, tokens and confidential information out of source, example inputs, screenshots, logs and chat. Redaction catches recognizable formats, never every possible secret.
* The host stores manually entered service credentials and API keys using Windows-backed secure storage and separates purposes and profiles. An app can obtain only permitted references. SQLite, attachments, source, conversations, exported files and recovery copies are not generally encrypted by Lab. Protect their location and retention. Use full-disk encryption and OS-level access controls where appropriate.
* Work uses machine policy and a separate process, registry and client home. The boundary protects against accidental or app-directed cross-profile access. It cannot defend against an administrator or malicious process running as the same Windows user. No enterprise certification, remote enforcement or employer authorization is implied. Lab telemetry is disabled. Local providers and approved network requests are separate.

## Review and revoke

The host checks app identity, contract, version, input, active resource, policy and permission around dispatch. Generated apps cannot approve their own native prompts. **Always allow** can authorize future inputs within scope. **YOLO** can authorize eligible foreground writes and transfers. It cannot grant metered access, change an AI route, authorize sharing or run in the background. Inspect **Permissions**, **Connections** and **Automations** periodically.

Stop a suspected app, revoke grants and withdraw published copies. Check waiting approvals and Activity in the affected profile. If a credential may have escaped, revoke or rotate it at the provider before removing its Lab reference. Review remote effects directly. A cancelled request may already have incurred a charge. An installed app that has legitimately received a value can copy it into its own storage or include it in another separately approved request. Lab does not provide whole-program information-flow control. Revocation prevents further access and cannot erase past disclosures.

## PC Access

Approving a script or executable means trusting it to run as the current Windows user. It can change files, use credentials available to that user, access other same-user profile files and send information over the network. The browser sandbox continues to isolate the renderer. It does not sandbox approved programs. A claimed read purpose, sanitized environment, code hash, file picker or job object cannot restrict what a native program can reach. Use separate Windows accounts for mutually untrusted workloads. See [PC Access](docs/pc-access.md) and [Work policy](docs/profiles.md#native-code-in-work).

Review all helper files, the exact executable, arguments, selected resources and updates. Only select the additional YOLO option for programs you trust with your account. Never enter secrets in parameters. The worker starts with a small environment and the audit omits raw streams and argument values, but application code can retain data and local programs can access other user stores. Elevated work requires a fresh Windows elevation and a separate one-shot worker. Keep the host unelevated. Close the app and review the system directly if you suspect misuse. Revocation cannot undo OS changes.

## External access

Keep the Gateway disabled unless you need it. Start with one read-only operation and a short lifetime. Approving a client gives the holder of its local Windows-user registration the selected operations. An application label is not an executable signature. Treat all local software with your Windows account rights as part of this trust boundary. Use separate Windows accounts where OS-level isolation is required.

Lab uses a per-profile authenticated pipe, per-registration challenge proofs and optional signed loopback HTTP. It rejects browser-originated API calls. The Gateway never offers a remote listener, generic command execution, renderer APIs, authentication tokens or direct SQL. A declared, argument-free PC action such as a drive capacity report requires both client authorization and separate PC Access bound to that client. A caller can still disclose the data you shared with it. Review an assistant's own model provider and privacy settings before granting access.

Repository observers are optional. Inspect the proposed folder and fields, keep machine-local hooks out of source control and use the agent's own trust review. Lab minimizes observations before durable storage. The library stores ordinary application records locally in SQLite. Queued hook observations, configuration backups and client secrets use Windows user protection. These protections do not replace disk encryption or managed endpoint controls.

Review [permissions and protocols](docs/gateway.md), [what Pulse collects](docs/developer-pulse.md) and [the Work boundary](docs/profiles.md). For an unexpected registration, revoke it, review the checkout configuration and inspect the app's retained data. Do not send profile files, hook payloads, secrets or raw activity when reporting a problem.

## Implementation and verification

Guest views run with sandboxing, context isolation, no Node integration and a narrow validated bridge. The host rejects arbitrary paths, processes and network access. The document parser runs in a separate disposable sandbox without the application preload. See [architecture](docs/architecture.md), [policy](docs/profiles.md), [provider access](docs/providers.md) and [verification](docs/verification.md) for the controls, tests and limits.

Use only trusted distributions. A GitHub update requires a valid detached signature and digest. Windows executables do not carry Authenticode signatures. Do not ignore a signature or file-integrity failure, erase a version guard, replace unrelated files or downgrade an upgraded library. Keep a restorable copy and use the [recovery path](docs/migration.md).

## npm distribution

Approve the exact launcher and Windows dependency through a trusted npm registry. npm verifies archive integrity against the registry metadata. The launcher contains the publisher public key and verifies the detached RSA/SHA-256 signature over the exact version, build identity, installer hash and full runtime inventory. The verified, compressed Setup payload contains its own verifier. It extracts without registration, checks a temporary tree and renames it into the per-user Versions directory. The launcher checks all installed files, including on warm starts, before starting the desktop. It rejects missing entries, links, unexpected files or directories, and changed hashes. A cached setup executable is checked before use.

The GitHub updater independently verifies its signed checksum. The private development tarball and synthetic upgrade version use disposable test keys. They must never be published. Only the publisher’s local protected signing operation handles the production private key. The npm trust relationship authorizes package publication separately.

The registry, npm client, launcher bytes and local user account remain trust boundaries. A compromised launcher could replace the public key. Ordinary Start shortcuts target already provisioned desktop files and do not rerun the Node verifier. Do not rely on these checks to stop malicious software running as the same Windows account. The application signatures do not provide Windows Authenticode signing. See [enterprise controls](docs/enterprise.md).
