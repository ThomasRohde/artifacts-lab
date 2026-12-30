# Agents, models, entitlements and charges

> This guide describes Desktop unless stated otherwise. See [the browser guide](browser.md) and [optional integrations](browser-integrations.md).

Choose **who builds the app** in the Library or Studio composer. Choose **which AI the app may use** in Settings or App settings. Both need a profile, an agent or orchestrator, a model provider and model, an authentication identity and a billing source. Verify the whole line before sending. A sign-in for building does not establish a right to use an installed app for inference.

## Development support

| Route | Selection and sign-in | Inside an app | Evidence for 2.0.0 |
| --- | --- | --- | --- |
| [Codex with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server) | Local app server, eligible ChatGPT identity. Uses reported models, efforts and image modalities. | Personal text and structured tasks on the chosen model. Image analysis requires advertised image input. | Live discovery, generation and conversational editing. One short runtime reply. No blanket verification of every model or image input. |
| [Claude Code](https://code.claude.com/docs/en/cli-reference) | First-party subscription login. Sonnet, Opus and Haiku are aliases. Effort choices are shown for Sonnet and Opus. Plan and client determine access. | Disabled. | Live status, streamed Haiku reply and usage event. Other alias eligibility unverified. |
| [Antigravity](https://antigravity.google/docs/ide/extensions/acp/) | Local ACP client. Models, thought levels and image support follow session capabilities. The observed client did not disclose account identity. | Disabled. | Live discovery, streamed low-effort Gemini reply and quota reading. Check the active Google account outside Lab before using. |
| [GitHub Copilot](https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/authenticate) | Official SDK and CLI. Use the GitHub account signed in to the CLI. Lab checks available models and included usage before sending. | Native Copilot disabled. | Live sign-in, model list and exhausted quota. Paid overage and native inference were blocked. Session, streaming, quota error and cancellation checked with a local endpoint. |
| [Copilot with OpenAI BYOK](https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/byok) | Personal only. The Copilot SDK orchestrates a user-selected OpenAI Responses model billed to the supplied API key. | Text and structured requests after explicit selection and metered approval. | Official SDK and CLI against a controlled endpoint. No live API billing or model entitlement verified. |

**Installed** means a supported executable is present. **Signed in** depends on the client's account response. **Authorized** reflects what the adapter can confirm about eligibility under policy. An authorized route can still be paused by exhausted usage. A completed turn verifies the tested route in that process. A model list alone cannot certify inference, vision or corporate approval.

## Choose a development model

In **Settings → New apps in Studio**, choose a development agent and model. Each agent remembers its own selection for new briefs and imports in this profile. Choose the default entry to follow the agent’s current default or first eligible model. The separate **AI inside installed apps** setting controls runtime requests. Existing projects keep their own settings.

Use the model beside a Library or Studio prompt to change the model, effort or mode. Switching agents clears incompatible options. Review the handover when required. An unavailable saved model needs a new selection.

## Set up or repair a connection

Install the official Windows CLI for the agent you want. Use the vendor’s sign-in outside Lab. Personal setup commands are `codex login`, `claude auth login`, `agy login` and `copilot login`. Return to **Connections → Refresh**. The host resolves native executables and does not run npm wrappers or a login shell. See [CLI authentication](https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/authenticate) and the [browser setup](browser.md#build-with-copilot).

On Desktop, Lab checks the CLI through the SDK. In your browser, choose **Use my Copilot CLI** to connect your existing login. You can also configure a [separate account](browser-integrations.md#connecting-particular-accounts). **Quota exhausted** means the CLI is signed in. Check the usage and reset time in Connections. Refresh after renewal or explicitly select another route. Signing in again will not replenish the allowance.

For Copilot, the Lab checks direct user/account authentication, host and expected identity, filters out disabled and non-Copilot models, and fails closed if included usage cannot be confirmed or paid overage might apply. Checks repeat before sending. Desktop and CLI account settings can differ. The Lab never reads a Desktop secret. A failed request retains its input on the timeline. Use **Review & retry** after renewal or select a different connection and review the handover.

## Choose a Personal OpenAI key explicitly

1. In **Connections → GitHub Copilot → Add key**, enter a local label, the exact GPT model ID for your account and the key. Saving uses Windows protected storage and makes no inference request. The label is user-supplied, not proof of API account identity.
2. Select **Copilot · OpenAI API** in the Library or Studio. Verify the route in the composer. Queued work keeps its selected route unless you approve a handover. This is separate from **Codex · ChatGPT**. A key never becomes an automatic fallback.
3. To enable it in an installed artifact choose the metered route explicitly under **Runtime AI**. Read the outgoing text. **Allow once** can incur a charge. **Always allow** asks you to confirm future charges for that app, key and model. YOLO never authorizes payment. An interrupted or cancelled call can already have been billed.
4. Remove or replace a key from Connections. A new key receives a new route ID. Existing queued and runtime references stop until reviewed.

The host binds a single GPT model to an OpenAI Responses provider. The SDK session has GitHub inference disabled and no logged-in GitHub fallback. The host supplies a token to the selected provider through the SDK’s bearer callback. Image use for this route is disabled until verified. The Lab makes no automatic second repair turn for paid keys. A provider may apply its own token accounting or retries. This is the supported BYOK route for development. Direct media credentials are kept separate. No user-configurable service endpoints, general key forwarding or silent substitutions.

## Session and tool boundaries

Studio sessions belong to one app and one profile. **New session** starts without earlier conversation context. **Session history** restores a session's route, messages, draft and queue. Files, installed data and version history belong to the app. A restored queue stays paused until resumed. Finish an active request or handover before switching sessions.

If an earlier Codex identity lacks a workspace, Lab offers a new session with the displayed connection. Confirm the account and billing choice. The last failed prompt and its attachments can be copied into an unsent draft. Changing sessions never sends a request or substitutes a paid key.

Every turn starts an isolated working directory and a fresh provider session. Lab persists the visible history, the current source, short recent context and explicitly approved handovers locally. Cross-provider handovers transfer the reviewed summary, draft and indicated queued context. Earlier screenshots and raw chat stay behind. This does not resume a vendor’s entire hidden session.

For development and runtime AI, Codex uses an ephemeral read-only thread and checks that inherited MCP tools have been disabled. Claude Code uses restricted structured print mode with no tools or persisted session. Antigravity uses ACP plan mode, declines client permissions and exposes its advertised model options. The CLI itself remains a trusted external program. Copilot disables inherited hooks, extensions, MCP and tool availability and declines tool requests. The UI shows observed deltas, summaries, warnings, reported usage, file changes and host validation. No raw internal reasoning or fabricated tool traces. The deliberate restrictions mean there is no general interactive terminal or arbitrary package installation inside Studio.

See [the adapters](../src/agents), [Copilot tests](../tests/copilot-local.ts) and [permission fixture](../tests/copilot-session.test.ts).

Review the [billing controls](https://docs.github.com/en/copilot/how-tos/copilot-sdk/features/usage-and-billing) for your organization. If the route is blocked, review Connections and preserve the draft. Changing agents cannot authorize spending on a different billing source. Keep model IDs, provider support and screenshots out of logs unless needed for a specific support case.

## Runtime selection

In Personal, check **Settings → AI inside installed apps**. Use an eligible Codex subscription or an explicitly configured Copilot API route. Choose a per-app override where desired. **If a runtime request fails** supports **Stop and show the error** or **Offer to review the route**. The second choice opens a review, and you must send again yourself. No provider, payment or model failover. Use **App access → Runtime AI** to disable external runtime processing profile-wide, including media routes. In the browser, Studio connections are for creating apps. They do not run models for installed apps. Check each local operation independently.

Apps call `lab.ai.models.list()` to inspect active routes, provider, model, identity label, billing, supported operations and verification. A stored key with a name is a configured candidate. Only a successful operation verifies use. Pass a selected opaque `route` when needed. The SDK cannot change Lab’s selected text model.

| Requirement | Behaviour |
| --- | --- |
| `localOnly` | Rejects an external route. Local embeddings and Windows speech are available where permitted. There is no bundled generative language model. |
| `includedOnly` | Accepts a local or eligible subscription route. A subscription can still have limits. |
| `destinations` | Restricts the provider labels allowed to receive the request. The app cannot supply an endpoint. |
| `quality` | Balanced uses the chosen model's default. Fast, high and reasoning request low, high and extra-high effort respectively. Unsupported effort is rejected. Latency has no guarantee. |
| `minContext` | Requires a confirmed context capacity. Missing information fails closed. |
| `maxCostUSD` | A route without an enforceable price ceiling refuses a capped metered request. The limit is a constraint, never permission to spend. |
| Streaming and cancellation | Supply `onDelta` for progressive display and `signal` to cancel. Inspect the final response. A timeout or rejected result can still have consumed allowance. |

Per app the intelligence runner allows up to two concurrent calls and twelve starts per minute, with six active across a profile. Further concurrency constraints can apply downstream. Do not retry quota, cancellation or uncertain billing outcomes automatically. Review Activity and explicitly retry after correcting the condition.

### Text, documents and tasks

Use `ai.generate`, `summarize`, `classify`, `structured` or `extract`. Pass data separately from instructions. For documents, first extract authorized text locally using `lab.documents.extract`. Show the selected excerpt and destination to the user before sending. For structured results, include a bounded JSON schema and check the returned fields. The host rejects invalid responses. A schema checks form. Check facts against sources.

`ai.tasks.start` is a managed foreground request with an objective, optional inputs, images, up to six explicitly scoped eligible reads and an optional result schema. The caller must declare the reads. The host obtains independent permission and passes only the selected evidence to a reply-only model. A second pass can review a draft. Two passes mean two requests. On a paid route supply an explicit `maxPaidCalls` covering them. There is no model-selected tool loop, delegated write or autonomous resumption. Use `ai.tasks.history`, `ai.tasks.cancel` or the Activity UI for inspection and cancellation. An interrupted task needs manual review. See the [request types](sdk-v2.d.ts) and [implementation](../src/core/intelligence.ts).

### Media and semantic retrieval

* **Offline**. `ai.audio.synthesize` uses the Windows default speech voice for up to 640 characters and produces WAV. This is separate from the prerecorded Codex narration in Lab Guide. In Personal, `ai.embeddings.create` defaults to the included [local English model](../models/NOTICE.md). Match the returned space when indexing and querying.
* **Selected model**. `ai.vision.analyze` accepts supported small PNG or JPEG data URLs when the current route advertises vision. Check the preview and byte limits before attaching images. Copilot BYOK image input is disabled.
* **Metered media**. Add a dedicated OpenAI key in Connections for [image generation and editing](https://developers.openai.com/api/docs/guides/image-generation), [transcription](https://developers.openai.com/api/docs/guides/speech-to-text) or [external embeddings](https://developers.openai.com/api/docs/guides/embeddings). This credential does not authorize Copilot or replace its key. Choose external embeddings explicitly. The [adapter](../src/core/media.ts) fixes the destination and request format. Images are single outputs. Transcription accepts short WAV, MP3 or WebM inputs. All three interfaces were exercised with controlled responses. Real key, model availability, service quotas and charges remain unverified.

## Usage support

Read `lab.ai.usage.sources()` and inspect `supports`, `origin`, `billing`, `account` and background eligibility. Select the source explicitly. Use `lab.ai.usage.current({source})` for today's available windows and `lab.ai.usage.history({source,period:'30d'})` for a separate historical read. The manifest IDs are `ai.usage.read` and `ai.usage.history` respectively. Each requires its own access decision.

| Source | Supported observations | Limitation |
| --- | --- | --- |
| Codex | [Current windows](https://learn.chatgpt.com/docs/app-server#6-rate-limits-chatgpt), reset instants and plan. Separate [daily token activity](https://learn.chatgpt.com/docs/app-server#7-token-usage-chatgpt), streaks, peaks and resets where supplied. | A weekly-only report is valid. No inference of general ChatGPT caps, subscription price or renewal. |
| GitHub Copilot | [SDK quota snapshots](https://docs.github.com/en/copilot/how-tos/copilot-sdk/features/usage-and-billing) with their own units and reset data. | Cannot establish the remaining balance of an unrelated API key. |
| Antigravity | [CLI quota readings](https://antigravity.google/docs/cli/commands/usage/) by reported model group. | Unknown identity requires a one-off read. No unattended read for an unpinned account. |
| Claude Code | First-party subscription type from account status. | No provider quota window confirmed here. [Client estimates](https://code.claude.com/docs/en/agent-sdk/cost-tracking) are labelled separately. |
| Lab activity | Completed calls through this profile, with tokens and estimates only on days with complete coverage. Keys have independent meters. Media meters are model-specific. | Excludes calls in other clients, may overlap provider history and omits failed calls. Unidentified clients can only be grouped by unconfirmed client in that profile. |

The local meter uses UTC days with roughly one year of retention. Context capacity is not token consumption. A missing day is unknown. A cost estimate is not a provider charge. Keep provider totals and Lab observations separate. Never add quota windows or two tools' readings as if they were independent entitlements. Disconnecting or replacing a key retires its associated access.

See [verification](verification.md) for precise live and fixture coverage, [service connections](services.md) for account setup and [profiles](profiles.md) for restrictions.
