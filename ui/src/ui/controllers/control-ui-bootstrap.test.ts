/* @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import { CONTROL_UI_BOOTSTRAP_CONFIG_PATH } from "../../../../src/gateway/control-ui-contract.js";
import { loadControlUiBootstrapConfig } from "./control-ui-bootstrap.ts";

type DevWindow = Window & { __OPENCLAW_CONTROL_UI_DEV__?: boolean };

describe("loadControlUiBootstrapConfig", () => {
  function setViteDevClientScript(enabled: boolean) {
    document.querySelector('script[src="/@vite/client"]')?.remove();
    if (!enabled) {
      return;
    }
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/@vite/client";
    document.head.appendChild(script);
  }

  function setDevOverride(value: boolean | undefined) {
    (window as DevWindow).__OPENCLAW_CONTROL_UI_DEV__ = value;
  }

  it("loads assistant identity from the bootstrap endpoint", async () => {
    setDevOverride(false);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        basePath: "/openclaw",
        assistantName: "Ops",
        assistantAvatar: "O",
      }),
    });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const state = {
      basePath: "/openclaw",
      assistantName: "Assistant",
      assistantAvatar: null,
      assistantAgentId: null,
      serverVersion: null,
    };

    await loadControlUiBootstrapConfig(state);

    expect(fetchMock).toHaveBeenCalledWith(
      `/openclaw${CONTROL_UI_BOOTSTRAP_CONFIG_PATH}`,
      expect.objectContaining({ method: "GET" }),
    );
    expect(state.assistantName).toBe("Ops");
    expect(state.assistantAvatar).toBe("O");
    expect(state.assistantAgentId).toBeNull();
    expect(state.serverVersion).toBeNull();

    vi.unstubAllGlobals();
  });

  it("ignores failures", async () => {
    setDevOverride(false);
    const fetchMock = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const state = {
      basePath: "",
      assistantName: "Assistant",
      assistantAvatar: null,
      assistantAgentId: null,
      serverVersion: null,
    };

    await loadControlUiBootstrapConfig(state);

    expect(fetchMock).toHaveBeenCalledWith(
      CONTROL_UI_BOOTSTRAP_CONFIG_PATH,
      expect.objectContaining({ method: "GET" }),
    );
    expect(state.assistantName).toBe("Assistant");
    expect(state.assistantAgentId).toBeNull();
    expect(state.serverVersion).toBeNull();

    vi.unstubAllGlobals();
  });

  it("normalizes trailing slash basePath for bootstrap fetch path", async () => {
    setDevOverride(false);
    const fetchMock = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const state = {
      basePath: "/openclaw/",
      assistantName: "Assistant",
      assistantAvatar: null,
      assistantAgentId: null,
      serverVersion: null,
    };

    await loadControlUiBootstrapConfig(state);

    expect(fetchMock).toHaveBeenCalledWith(
      `/openclaw${CONTROL_UI_BOOTSTRAP_CONFIG_PATH}`,
      expect.objectContaining({ method: "GET" }),
    );
    expect(state.assistantAgentId).toBeNull();
    expect(state.serverVersion).toBeNull();

    vi.unstubAllGlobals();
  });

  it("skips bootstrap fetch when running on the Vite dev server", async () => {
    setDevOverride(undefined);
    setViteDevClientScript(true);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const state = {
      basePath: "",
      assistantName: "Assistant",
      assistantAvatar: null,
      assistantAgentId: null,
      serverVersion: null,
    };

    await loadControlUiBootstrapConfig(state);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.assistantName).toBe("Assistant");

    vi.unstubAllGlobals();
    setDevOverride(undefined);
    setViteDevClientScript(false);
  });
});
