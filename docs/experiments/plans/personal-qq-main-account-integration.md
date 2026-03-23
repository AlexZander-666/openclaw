---
summary: "Detailed execution plan for integrating OpenClaw with a personal QQ main account using a low-intrusion sidecar architecture"
read_when:
  - Planning a personal QQ main-account integration for OpenClaw
  - Evaluating NapCat plus OneBot plugin options for QQ
  - Rolling out a conservative QQ sidecar with limited blast radius
owner: "openclaw"
status: "draft"
last_updated: "2026-03-23"
title: "Personal QQ Main Account Integration Plan"
---

# Personal QQ Main Account Integration Plan

## Status and Scope

This document describes a conservative execution plan for connecting an existing local OpenClaw
Gateway to a **personal QQ main account**.

This is **not** an official OpenClaw channel. It depends on third-party QQ bridge software and
should be treated as an experimental, operator-managed integration.

The target outcome is:

- inbound private messages
- inbound messages from a small allowlisted set of groups
- outbound text, images, files, and operator-triggered proactive messages

The required constraint is:

- **low intrusion first**, even if that means a narrower initial rollout

## Decision Summary

### Recommended path

Use:

- `NapCatQQ` as the QQ-side OneBot bridge
- `xucheng/openclaw-onebot` as the OpenClaw channel plugin

### Why this is the recommended path

As reviewed on **2026-03-23**:

- `openclaw-onebot` is a native OpenClaw channel plugin with channel id `onebot`
- it explicitly supports `NapCat` and other OneBot 11 backends
- it keeps the QQ integration out of OpenClaw core
- it supports text, images, files, voice, reactions, and block streaming
- it fits OpenClaw's existing plugin and channel model better than a standalone bridge script

### Secondary path

`constansino/openclaw_qq` is a viable fallback if the primary plugin blocks on a specific QQ-only
behavior you need. It looks more like a dedicated community QQ extension with stronger QQ-specific
operational features, but it is less aligned with the stock OpenClaw plugin shape.

### Not recommended for a new rollout

- `go-cqhttp`
  - its README now states the project can no longer keep up with QQ protocol changes and recommends
    migration toward headless NTQQ projects
- `Lagrange.Core`
  - current upstream materials show service-side instability and a terminated central SignServer
  - that makes it a weaker default choice for a low-intrusion rollout on a personal main account

## Goals

- Keep the OpenClaw core checkout unchanged.
- Keep QQ bridge risk isolated to a sidecar process.
- Restrict inbound access to explicit senders and explicit groups.
- Preserve outbound capabilities for text, images, files, and proactive sends.
- Make rollback fast: stop the sidecar, disable one plugin, remove one channel config block.

## Non-Goals

- Publishing QQ support as an official OpenClaw channel
- Fully eliminating QQ account risk
- Opening the QQ bridge to the public internet
- Turning the personal main account into an unrestricted group bot on day one

## Architecture

```mermaid
flowchart LR
    A[Trusted QQ contacts and test groups] --> B[QQ main account]
    B --> C[NapCatQQ sidecar]
    C -->|OneBot 11 WS and HTTP on loopback| D[OpenClaw onebot plugin]
    D --> E[OpenClaw Gateway]
    E --> F[Agents and tools]
    E --> G[CLI send and automation]
```

### Boundary decisions

- OpenClaw stays where it is already running.
- QQ-side integration is a separate sidecar.
- OneBot endpoints should bind to `127.0.0.1` only whenever possible.
- The first rollout should use a strict `allowFrom` list.
- Group use should start with one low-noise test group only.

## Risk Model

You are connecting a **real personal QQ main account** to third-party automation software. That
means the correct goal is **risk reduction**, not risk elimination.

### Main risks

- QQ account risk, including temporary restrictions, forced re-login, or permanent action
- Message leakage if the OneBot bridge is exposed beyond the local machine
- Over-triggering in groups if allowlists and mention rules are too open
- Surprise outbound behavior if proactive sends are enabled before controls are tested

### Conservative controls

Start with all of these:

- loopback-only OneBot listener
- one trusted test contact for private-message verification
- one trusted low-traffic group for group verification
- explicit `allowFrom` entries only
- no wildcard `*`
- no auto-accept friend requests
- no auto-accept group invites
- `groupAutoReact: false`
- no broad proactive-send automation until manual send tests pass

## Prerequisites

Before starting, confirm:

- OpenClaw is already installed and the local Gateway can start normally.
- You can edit your OpenClaw config safely.
- You can install one community plugin locally. See [Plugins](/tools/plugin).
- You have one QQ contact or secondary account for DM testing.
- You control or trust one low-risk QQ group for the first group rollout.
- You are willing to keep this integration private and operator-managed.

## Recommended Rollout Phases

### Phase 0: Snapshot current state

Record the current local state before adding QQ:

1. Save a copy of the current OpenClaw config.
2. Record the current OpenClaw version.
3. Record where the local Gateway logs are written.
4. Decide the exact QQ targets for the first rollout:
   - one DM test sender
   - one group id
5. Decide whether proactive sends will be limited to:
   - DMs only for day one
   - DMs plus one test group

### Phase 1: Install and isolate the QQ bridge

Install `NapCatQQ` using its current upstream release flow.

Recommended operating model:

- keep it on the same Windows host as OpenClaw for the first rollout
- do not expose its HTTP or WebSocket endpoints to the network
- if NapCat offers a bind-address option, use `127.0.0.1`
- if NapCat exposes a WebUI, keep the UI local-only and protect it with a strong password

Recommended initial OneBot endpoint layout:

- WebSocket URL: `ws://127.0.0.1:3001`
- HTTP URL: `http://127.0.0.1:3001`
- WebUI: local-only if enabled
- access token: required

If you later want more isolation, move NapCat to a dedicated Windows VM or a separate Windows user
profile. Do not start there; get the local sidecar stable first.

### Phase 2: Sign in the QQ main account

Use the NapCat-supported login flow for your real QQ main account.

During the first login:

- avoid joining or leaving groups
- avoid mass messaging
- do not enable extra automation features inside NapCat that you do not need
- wait for the account to stabilize before connecting OpenClaw

Exit criteria for this phase:

- NapCat stays online without a reconnect storm
- you can see inbound messages in the NapCat event view or logs
- the OneBot 11 endpoints are up and token-protected

### Phase 3: Install the OpenClaw plugin

Recommended plugin source:

- `https://github.com/xucheng/openclaw-onebot`

Preferred install path:

```bash
git clone https://github.com/xucheng/openclaw-onebot.git .tmp/openclaw-onebot
openclaw plugins install ./.tmp/openclaw-onebot
```

If the local directory install path does not work in your environment, use the plugin's fallback
manual install procedure from its README and keep the plugin in a dedicated local plugin directory.

After installation:

```bash
openclaw plugins list
```

Expected result:

- `openclaw-onebot` is discoverable by OpenClaw

### Phase 4: Add a conservative OpenClaw config

Start with a minimal and restrictive config.

```json5
{
  plugins: {
    allow: ["openclaw-onebot"],
    entries: {
      "openclaw-onebot": {
        enabled: true,
      },
    },
  },
  channels: {
    onebot: {
      enabled: true,
      wsUrl: "ws://127.0.0.1:3001",
      httpUrl: "http://127.0.0.1:3001",
      accessToken: "REPLACE_WITH_LONG_RANDOM_TOKEN",
      allowFrom: ["private:SECONDARY_QQ_OR_TRUSTED_CONTACT_ID", "group:TEST_GROUP_ID"],
      groupAutoReact: false,
    },
  },
  agents: {
    defaults: {
      blockStreamingDefault: "off",
    },
  },
}
```

### Why this initial config is conservative

- `allowFrom` is explicit and narrow
- `groupAutoReact` is off to reduce visible automation on day one
- block streaming is off to avoid fragmented multi-message output until the base path is stable
- the plugin is enabled, but only one controlled channel surface is exposed

### Phase 5: Restart and probe the Gateway

Restart the Gateway after the plugin install and config change.

Then run:

```bash
openclaw channels status --probe
```

Expected result:

- the OneBot channel is listed
- the plugin is loaded
- the QQ bridge looks reachable

If status probing is noisy or incomplete, also inspect:

- the Gateway logs
- the NapCat logs
- the plugin discovery list

### Phase 6: Verify inbound DM behavior

Use one secondary QQ account or one trusted contact for the first DM test.

Test sequence:

1. Send a plain text message to the QQ main account from the test sender.
2. Confirm the message reaches OpenClaw.
3. Confirm the reply comes back to QQ.
4. Send a second message with a direct instruction and verify continuity.

What you are checking:

- WebSocket ingest works
- OpenClaw session routing works
- outbound text send works
- `allowFrom` is correctly scoped

If you want pairing-like operator approval semantics for DM access, keep your inbound surface narrow
and treat `allowFrom` as the explicit gate. For the general pairing model, see [Pairing](/channels/pairing).

### Phase 7: Verify one group only

Do not enable broad group usage yet.

Use one controlled test group and verify:

1. a normal message that should be ignored
2. a message that should trigger the bot under your chosen trigger style
3. a short follow-up to verify session continuity

If group triggering is too noisy:

- shrink `allowFrom`
- require more explicit operator prompts
- keep the rollout DM-only until you have a better trigger policy

### Phase 8: Verify outbound text, image, and file delivery

After inbound DM and group tests pass, verify manual outbound sends using OpenClaw's normal message
command path. See [message](/cli/message).

Suggested order:

1. text to DM target
2. text to test group
3. image to DM target
4. image to test group
5. file to DM target
6. file to test group

Also use [directory](/cli/directory) if you need to confirm ids and target formatting.

The important policy here is:

- do not enable scheduled or automatic proactive sends until manual outbound sends are stable

### Phase 9: Enable proactive sends in a narrow scope

Once manual sends are stable, enable proactive sends only for:

- your own test group, or
- one trusted DM target

Examples of safe early proactive use:

- deployment-complete notification
- morning summary to your own test destination
- error alert to one operator DM

Do not start with:

- multi-group broadcast
- automatic replies into every group where the QQ account is present
- message forwarding from external systems without an explicit allowlist

### Phase 10: Optional feature ramp

Only after the base path is stable should you consider enabling:

- block streaming for long replies
- reactions
- voice input and voice output
- broader group coverage

Recommended ramp order:

1. block streaming
2. reactions
3. image-heavy flows
4. file-heavy flows
5. voice

## Recommended Operator Configuration by Stage

### Stage A: Bring-up

- one DM test sender
- one group
- text only
- no proactive sends
- no streaming

### Stage B: Controlled use

- one DM sender plus one or two trusted senders
- one or two groups
- text plus images
- manual proactive sends only
- streaming still off unless needed

### Stage C: Mature private rollout

- stable allowlist
- selected proactive sends
- files enabled
- streaming optional
- voice optional

## Suggested Verification Checklist

Use this checklist after each change:

- NapCat process is running and stable
- OneBot token is configured
- OneBot endpoints are local-only
- `openclaw-onebot` appears in the plugin list
- Gateway restart succeeds
- `openclaw channels status --probe` does not show a persistent OneBot failure
- DM inbound works from the test sender
- group inbound works from the test group
- text outbound works
- image outbound works
- file outbound works
- proactive send works to one controlled target

## Troubleshooting Guide

### Symptom: plugin does not load

Check:

- the plugin install path
- `openclaw.plugin.json` presence
- plugin id in `plugins.allow`
- plugin enabled state in `plugins.entries`

### Symptom: OneBot channel is present but disconnected

Check:

- `wsUrl`
- `httpUrl`
- access token mismatch
- whether NapCat is bound to the address you configured
- whether a local firewall is blocking loopback traffic

### Symptom: inbound events arrive but replies do not land in QQ

Check:

- HTTP API connectivity
- access token for outbound API calls
- whether NapCat can send messages manually
- whether the target id format is correct

### Symptom: group messages trigger too often

Check:

- `allowFrom`
- trigger wording
- whether the QQ account is in too many groups for this stage
- whether you enabled proactive behavior before locking down the inbound set

### Symptom: account behavior looks risky

Immediately:

1. stop NapCat
2. disable `channels.onebot`
3. disable the plugin entry
4. do not continue testing until you understand the cause

## Rollback Plan

Rollback should be fast and reversible.

### Fast rollback

1. Stop the NapCat sidecar.
2. Set `plugins.entries["openclaw-onebot"].enabled = false`.
3. Set `channels.onebot.enabled = false`.
4. Restart the Gateway.

### Full rollback

1. Stop NapCat.
2. Disable the plugin and remove the `channels.onebot` block.
3. Remove the local plugin install if you no longer need it.
4. Confirm OpenClaw still works without the QQ channel.

## Recommended Final State

For a personal main-account rollout, the safest durable state is:

- one local-only NapCat sidecar
- one OpenClaw OneBot plugin
- no QQ bridge exposure to the public internet
- explicit `allowFrom`
- controlled proactive sends
- feature ramp only after text, images, and files are stable

## Source Review Notes

This plan was based on the local OpenClaw plugin model and an external-source review performed on
**2026-03-23**:

- `xucheng/openclaw-onebot`
  - native plugin id `openclaw-onebot`
  - channel id `onebot`
  - README documents NapCat compatibility and `channels.onebot` configuration
- `constansino/openclaw_qq`
  - community QQ plugin with a stronger QQ-specific operational layer
- `NapNeko/NapCatQQ`
  - active NTQQ-based bridge with current documentation and releases
- `Mrs4s/go-cqhttp`
  - upstream README now advises migration away from the project for new development
- `LagrangeDev/Lagrange.Core`
  - current upstream materials show service-side warning signals that make it a weaker default

## Related OpenClaw Docs

- [Plugins](/tools/plugin)
- [Pairing](/channels/pairing)
- [message](/cli/message)
- [directory](/cli/directory)
- [Testing](/help/testing)
