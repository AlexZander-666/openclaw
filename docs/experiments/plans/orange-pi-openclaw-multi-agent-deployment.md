---
summary: "Plan for deploying OpenClaw on an Orange Pi class ARM64 host with a multi-agent execution workflow"
read_when:
  - Deploying OpenClaw to an Orange Pi, Armbian, or another ARM64 single-board computer
  - Planning a multi-agent rollout for host audit, install, configuration, and verification
owner: "openclaw"
status: "draft"
last_updated: "2026-03-19"
title: "Orange Pi OpenClaw Multi-Agent Deployment"
---

# Orange Pi OpenClaw Multi-Agent Deployment Plan

## Context

This plan adapts the current OpenClaw Linux and ARM64 guidance to an Orange Pi class host that is
already reachable over SSH.

As of 2026-03-19, the closest existing upstream material is:

- `docs/platforms/raspberry-pi.md` for the ARM single-board baseline
- `docs/install/ansible.md` for the recommended hardened deployment path
- `docs/concepts/multi-agent.md` for isolated agent layout and bindings
- `docs/tools/multi-agent-sandbox-tools.md` for per-agent sandbox and tool policy
- `https://github.com/openclaw/openclaw-ansible` for the external deployment automation repo

### Local repo blocker

The local checkout is not ready for a safe rebase-based pull yet:

- Branch: `main`
- Remote state after `git fetch origin`: local branch is behind `origin/main` by `2829` commits
- `git pull --rebase origin main` is currently blocked by unstaged local changes

Observed local changes:

- `ui/src/ui/controllers/control-ui-bootstrap.test.ts`
- `ui/src/ui/controllers/control-ui-bootstrap.ts`
- `ui/src/ui/storage.node.test.ts`
- `ui/src/ui/storage.ts`
- `.artifacts/`
- `ui/src/ui/controllers/__screenshots__/`

This plan assumes deployment work can continue without rebasing the local repo first, but the pull
blocker should be resolved before any repo-synced code changes are made locally.

## GitHub Scan Summary

### What was searched

- GitHub code search for `SKILL.md "Orange Pi"`
- GitHub code search for `SKILL.md "multi-agent"`
- GitHub repo search for `openclaw ansible`
- GitHub repo search for `orangepi openclaw`
- Repo-local search for ARM, Raspberry Pi, and multi-agent planning material

### Findings

- No directly reusable GitHub `SKILL.md` repository was found for the exact combination of
  `OpenClaw + Orange Pi deployment + multi-agent orchestration`.
- The nearest reusable upstream asset is `openclaw/openclaw-ansible`, which is an external
  deployment repository, not a `SKILL.md` skill pack.
- OpenClaw already contains the core building blocks needed for the plan:
  - ARM host guidance
  - multi-agent routing
  - per-agent sandbox and tool policy
  - onboarding and daemon setup

### Practical conclusion

There is no existing GitHub skill to drop in unchanged. The correct path is to combine the
existing OpenClaw deployment docs with a deployment-specific multi-agent execution plan.

## Goal

Deploy one stable OpenClaw Gateway on the Orange Pi, keep the laptop as the control surface, and
leave room for multiple isolated agents with different tool and sandbox profiles.

## Non-Goals

- Auto-fixing the local git pull blocker
- Publishing a new upstream install method
- Enabling every channel on day one
- Running a large number of concurrent heavy agents on the first boot

## Recommended Architecture

```mermaid
flowchart TD
    A[Laptop or desktop] -->|SSH or Tailscale| B[Orange Pi host]
    B --> C[OpenClaw Gateway]
    C --> D[Agent main]
    C --> E[Agent ops]
    C --> F[Agent public]
    A -->|Browser tunnel| G[Control UI]
    A -->|Optional paired node later| H[Local node tools]
```

### Why this shape

- One gateway is the normal OpenClaw pattern for small always-on hosts.
- Multiple agents are cheaper and simpler than multiple gateways.
- The Orange Pi should host the gateway and the minimum useful agent set first.
- The laptop should remain the operator console and can later become a node if local tools are
  needed.

## Host Assumptions

These are partly inferred from the Raspberry Pi and Ansible docs and should be verified on the
actual device before installation:

- 64-bit Debian, Ubuntu, or Armbian-based Linux
- ARM64 userspace (`aarch64` or `arm64`)
- SSH access with `sudo`
- At least 2 GB RAM, with 4 GB preferred
- Swap configured if RAM is 2 GB or less
- Node.js 22 runtime

If the Orange Pi is running a 32-bit image or a non-Debian family distribution, stop and reassess
before continuing.

## Deployment Path Recommendation

### Option A: Recommended when the OS is Debian or Ubuntu based

Use `openclaw-ansible` if the device is intended to be an always-on host and you want a hardened
baseline quickly.

Use this when:

- you want Tailscale, firewalling, and systemd hardening early
- the device is mostly dedicated to OpenClaw
- the host fits the Ansible support envelope

### Option B: Recommended for first interactive bring-up

Use the standard OpenClaw install flow plus `openclaw onboard --install-daemon`.

Use this when:

- you want to understand each step manually
- you want the smallest first deployment surface
- you are still validating whether the Orange Pi is a good permanent host

### Recommendation

Start with Option B for first boot validation on the Orange Pi. Once the host is proven stable,
either stay there or migrate to Option A if you want the hardened production pattern.

## Multi-Agent Execution Strategy

The plan below is about deployment execution roles, not only final runtime agents. One coordinator
controls sequencing; the other agents own narrow scopes and produce explicit handoff artifacts.

### Agent 0: Coordinator

**Responsibility**

- Own task ordering
- Prevent overlapping remote mutations
- Merge findings into a single deployment log

**Inputs**

- All outputs from the agents below

**Outputs**

- Phase checklist state
- Final go or no-go decision after each gate

### Agent 1: Host Audit

**Responsibility**

- Confirm OS, architecture, RAM, disk, network, and service manager
- Confirm the box is suitable for OpenClaw before installation starts

**Suggested commands**

```bash
uname -a
uname -m
cat /etc/os-release
free -h
df -h
lsblk
systemctl --version
ip -brief addr
```

**Success gate**

- 64-bit ARM Linux confirmed
- Enough RAM and disk confirmed
- `systemd` present

### Agent 2: Base System Bootstrap

**Responsibility**

- Update packages
- Install build and runtime prerequisites
- Configure swap if needed

**Suggested commands**

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl build-essential
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node --version
npm --version
```

If RAM is 2 GB or less:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

**Success gate**

- Node 22 available
- Build tools available
- Swap enabled on low-memory host

### Agent 3: OpenClaw Installer

**Responsibility**

- Install OpenClaw on the Orange Pi
- Choose the correct install path based on host readiness

**Standard path**

```bash
curl -fsSL https://openclaw.ai/install.sh | bash
```

**Hackable path**

```bash
git clone https://github.com/openclaw/openclaw.git
cd openclaw
npm install
npm run build
npm link
```

**Ansible path**

```bash
curl -fsSL https://raw.githubusercontent.com/openclaw/openclaw-ansible/main/install.sh | bash
```

**Success gate**

- `openclaw --version` works
- install path recorded

### Agent 4: Gateway Configurator

**Responsibility**

- Run onboarding
- Configure the gateway for a headless, SSH-first workflow
- Keep the deployment minimal until health is green

**Suggested commands**

```bash
openclaw onboard --install-daemon
openclaw config set gateway.mode local
openclaw status
```

**Configuration guidance**

- Prefer loopback bind plus SSH tunnel or Tailscale first
- Keep token auth enabled
- Add only one channel at first, preferably the simplest one you will actually use
- Do not enable broad inbound access before verification

**Success gate**

- onboarding completes
- daemon is installed
- `openclaw status` is healthy enough to proceed

### Agent 5: Runtime Agent Layout

**Responsibility**

- Create the first runtime agents
- Apply conservative tool and sandbox policy that fits a small ARM host

**Recommended initial runtime agents**

1. `main`
2. `ops`
3. `public` or `chat`

**Why only three**

- Small hosts should start with the minimum stable agent set
- More agents can be added later without changing the core gateway topology

**Suggested agent bootstrap**

```bash
openclaw agents add ops
openclaw agents add public
openclaw agents list --bindings
```

**Suggested config shape**

```json5
{
  tools: { profile: "coding" },
  agents: {
    defaults: {
      subagents: {
        maxConcurrent: 1,
        runTimeoutSeconds: 900,
      },
    },
    list: [
      {
        id: "main",
        default: true,
        workspace: "~/.openclaw/workspace-main",
      },
      {
        id: "ops",
        workspace: "~/.openclaw/workspace-ops",
        tools: {
          allow: ["read", "exec", "sessions_list", "sessions_history", "session_status"],
          deny: ["write", "edit", "apply_patch", "browser"],
        },
      },
      {
        id: "public",
        workspace: "~/.openclaw/workspace-public",
        sandbox: {
          mode: "all",
          scope: "agent",
        },
        tools: {
          profile: "messaging",
          deny: ["exec", "write", "edit", "apply_patch", "browser"],
        },
      },
    ],
  },
}
```

**Success gate**

- agents exist
- default agent is clear
- high-risk tools are restricted on non-admin agents

### Agent 6: Verification and Hardening

**Responsibility**

- Verify service health
- Verify port binding and control access
- Record logs and recovery commands

**Suggested commands**

```bash
openclaw status --deep
openclaw channels status --probe
ss -ltnp | rg 18789
journalctl -u openclaw -n 120 --no-pager
```

If using the repo guidance for direct gateway runs:

```bash
pkill -9 -f openclaw-gateway || true
nohup openclaw gateway run --bind loopback --port 18789 --force > /tmp/openclaw-gateway.log 2>&1 &
tail -n 120 /tmp/openclaw-gateway.log
```

**Success gate**

- gateway is reachable
- expected port is listening
- logs show a stable startup

## Phase Plan

### Phase 0: Clear blockers

- Resolve the local git pull blocker before local source-sync work
- Confirm the Orange Pi OS family and architecture

### Phase 1: Remote audit and bootstrap

- Run Agent 1 and Agent 2 in sequence
- Stop immediately on 32-bit OS, missing `systemd`, or critically low resources

### Phase 2: Install OpenClaw

- Run Agent 3
- Choose standard install first unless the host is already ready for the Ansible path

### Phase 3: Configure gateway

- Run Agent 4
- Keep the first run narrow: one model path, one operator, one channel at most

### Phase 4: Add runtime agents

- Run Agent 5
- Start with `main`, `ops`, and one restricted public-facing agent only

### Phase 5: Verify and harden

- Run Agent 6
- Add Tailscale, extra channels, or laptop node pairing only after the base deployment is stable

## Parallel Work Rules

These tasks may run in parallel once SSH access works:

- host fact gathering
- disk, memory, and swap analysis
- choosing between standard install and Ansible install
- drafting the multi-agent config skeleton

These tasks should stay serialized:

- package installation
- OpenClaw installation
- onboarding
- first daemon enable
- first runtime verification

## Handoff Artifacts

Each agent should leave one short artifact for the coordinator:

- Agent 1: host facts and risk summary
- Agent 2: installed packages and Node version
- Agent 3: install method and OpenClaw version
- Agent 4: gateway config choices and channel choices
- Agent 5: agent list and tool policy summary
- Agent 6: health output, ports, and last 100 lines of logs

## Final Recommendation

For the first deployment on an Orange Pi:

1. keep the gateway local to the device
2. keep the control path simple with SSH tunnel or Tailscale
3. install OpenClaw with the standard flow first
4. create only two or three runtime agents
5. keep `subagents.maxConcurrent` low until the host proves stable

Once the base deployment is healthy, the next iteration can add:

- channel-specific bindings
- a paired laptop node
- hardened Ansible-based reprovisioning
- more specialized runtime agents
