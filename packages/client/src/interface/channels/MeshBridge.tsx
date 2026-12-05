/**
 * e7: channel mesh bridge. Mesh channels never connect automatically: the bar
 * shows the server's safety notice (plus live port detection from the desktop
 * sidecar) and joins only after an explicit click. Servers can be trusted.
 */
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { useClient } from "@revolt/client";
import { Button, Symbol } from "@revolt/ui";
import { styled } from "styled-system/jsx";

type Http = {
  get: (path: string) => Promise<unknown>;
  put: (path: string, body: unknown) => Promise<unknown>;
};

type MeshInfo = {
  status: string;
  server_id?: string;
  region: string;
  provider: string;
  node: { name: string; health: string };
  my_ip?: string;
  notice?: { title: string; body: string[] };
};

type PortCheck = { ssh: boolean; rdp: boolean };

type Sidecar =
  | {
      state: "idle" | "preparing" | "connecting" | "online" | "offline" | "error";
      version?: string;
      detail?: string;
      virtualIp?: string;
    }
  | undefined;

const nativeRooms = () => window.native?.rooms;

const Bar = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "4px 14px",
    fontSize: "12px",
    color: "var(--md-sys-color-on-surface-variant)",
    background: "var(--md-sys-color-surface-container)",
    borderBottom: "1px solid var(--md-sys-color-outline-variant)",
    flexShrink: 0,
    flexWrap: "wrap",
  },
});
const Dot = styled("span", {
  base: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    background: "var(--md-sys-color-outline)",
  },
  variants: {
    state: {
      online: { background: "var(--md-sys-color-primary)" },
      connecting: { background: "#f9a825" },
      offline: { background: "var(--md-sys-color-error)" },
      idle: { background: "var(--md-sys-color-outline)" },
    },
  },
});
const Warn = styled("div", {
  base: {
    margin: "6px 0",
    padding: "10px 12px",
    borderRadius: "10px",
    fontSize: "12px",
    lineHeight: 1.5,
    background: "var(--md-sys-color-error-container)",
    color: "var(--md-sys-color-on-error-container)",
    flexBasis: "100%",
  },
});

const stateLabel = (st: string) =>
  ({ idle: "未连接", preparing: "准备中", connecting: "连接中", online: "在线", offline: "已断开", error: "错误" })[st] ?? st;

const labelFor = (region: string) => (region === "cn" ? "国内" : region === "intl" ? "海外" : region);

// Per-server trust: remembered in localStorage so the notice can be skipped next time.
const TRUST_KEY = "e7:mesh:trustedServers";
function readTrusted(): string[] {
  try {
    return JSON.parse(localStorage.getItem(TRUST_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}
function isTrusted(serverId?: string): boolean {
  return !!serverId && readTrusted().includes(serverId);
}
function rememberTrusted(serverId: string, value: boolean) {
  const list = readTrusted().filter((id) => id !== serverId);
  if (value) list.push(serverId);
  localStorage.setItem(TRUST_KEY, JSON.stringify(list));
}

export function MeshBridge(props: { channelId: string }) {
  const client = useClient();
  const api = () => client().api as unknown as Http;
  const [mesh, setMesh] = createSignal<MeshInfo>();
  const [st, setSt] = createSignal<Sidecar>();
  const [busy, setBusy] = createSignal(false);
  const [noticeOpen, setNoticeOpen] = createSignal(false);
  const [ports, setPorts] = createSignal<PortCheck>();
  const [trusted, setTrusted] = createSignal(false);
  let heartbeat: number | undefined;

  const sendHeartbeat = (state: string, ip?: string) =>
    api()
      .put("/channels/" + props.channelId + "/mesh/heartbeat", { state, virtual_ip: ip })
      .catch(() => {});

  const startSidecar = async () => {
    if (!nativeRooms()) return;
    nativeRooms()!.onStatus((s) => {
      const sc: Sidecar = s as Sidecar;
      if (!sc) return;
      setSt(sc);
      const label =
        sc.state === "online" ? "online" : sc.state === "connecting" || sc.state === "preparing" ? "connecting" : "offline";
      void sendHeartbeat(label, sc.virtualIp);
    });
    try {
      const bundle = (await api().get("/channels/" + props.channelId + "/mesh/bundle?confirm=true")) as {
        easytier?: { ipv4?: string };
      };
      await nativeRooms()!.join(bundle);
      heartbeat = window.setInterval(() => {
        const sc = st();
        if (!sc) return;
        const label =
          sc.state === "online" ? "online" : sc.state === "connecting" || sc.state === "preparing" ? "connecting" : "offline";
        void sendHeartbeat(label, sc.virtualIp);
      }, 30000);
    } catch (error) {
      setSt({ state: "error", detail: String(error).slice(0, 200) });
    }
  };

  onMount(async () => {
    try {
      const info = (await api().get("/channels/" + props.channelId + "/mesh")) as MeshInfo;
      setMesh(info);
      setTrusted(isTrusted(info.server_id));
    } catch {
      // no permission or channel gone
    }
  });

  onCleanup(() => {
    if (heartbeat) window.clearInterval(heartbeat);
    if (nativeRooms()) {
      void nativeRooms()!.leave();
      void sendHeartbeat("offline");
    }
  });

  /** Show the notice and probe 22/3389 on this machine via the sidecar. */
  const openNotice = async () => {
    setPorts(undefined);
    setNoticeOpen(true);
    if (nativeRooms()?.portCheck) {
      try {
        setPorts(await nativeRooms()!.portCheck());
      } catch {
        // detection unavailable: the generic warnings are still shown
      }
    }
  };

  const confirmJoin = async () => {
    setBusy(true);
    try {
      await startSidecar();
    } finally {
      setBusy(false);
      setNoticeOpen(false);
    }
  };

  /** Trusted servers join directly; everything else goes through the notice. */
  const requestJoin = () => {
    if (trusted()) void confirmJoin();
    else void openNotice();
  };

  const toggleTrust = (value: boolean) => {
    const id = mesh()?.server_id;
    if (id) rememberTrusted(id, value);
    setTrusted(value);
  };

  const leave = async () => {
    if (heartbeat) window.clearInterval(heartbeat);
    await nativeRooms()?.leave();
    setSt({ state: "idle" });
    void sendHeartbeat("offline");
  };

  const enable = async () => {
    setBusy(true);
    try {
      setMesh((await api().put("/channels/" + props.channelId + "/mesh", { provider: "easytier", region: "cn" })) as MeshInfo);
    } catch (error) {
      setSt({ state: "error", detail: String(error).slice(0, 200) });
    } finally {
      setBusy(false);
    }
  };

  const connected = () => {
    const s = st()?.state;
    return s === "online" || s === "connecting" || s === "preparing";
  };
  const dotState = () =>
    st()?.state === "online"
      ? "online"
      : st()?.state === "connecting" || st()?.state === "preparing"
        ? "connecting"
        : st()?.state === "error"
          ? "offline"
          : "idle";

  return (
    <Show when={mesh()}>
      <Bar>
        <Symbol size={16}>lan</Symbol>
        <Show
          when={mesh()!.status === "active"}
          fallback={
            <>
              <span>组网频道（未开启）</span>
              <Show when={nativeRooms()}>
                <Button variant="text" isDisabled={busy()} onPress={enable}>
                  开启组网
                </Button>
              </Show>
            </>
          }
        >
          <span>
            组网频道 · {labelFor(mesh()!.region)} · {mesh()!.node.name}
          </span>
          <Show when={nativeRooms()}>
            <Show
              when={connected()}
              fallback={
                <>
                  <Button variant="tonal" isDisabled={busy()} onPress={requestJoin}>
                    {busy() ? "连接中…" : "加入组网"}
                  </Button>
                  <Show when={noticeOpen()}>
                    <Warn>
                      <div style={{ "font-weight": 700, "margin-bottom": "4px" }}>
                        <Symbol size={14}>warning</Symbol> {mesh()!.notice?.title ?? "加入组网前请确认"}
                      </div>
                      <Show when={ports()?.ssh}>
                        <div style={{ "font-weight": 700, margin: "4px 0" }}>
                          ⚠ 检测到你的电脑正在监听 22 端口（SSH）——组网内成员可能尝试连接它
                        </div>
                      </Show>
                      <Show when={ports()?.rdp}>
                        <div style={{ "font-weight": 700, margin: "4px 0" }}>
                          ⚠ 检测到你的电脑正在监听 3389 端口（远程桌面）——组网内成员可能尝试连接它
                        </div>
                      </Show>
                      <For each={mesh()!.notice?.body ?? []}>{(line) => <div>{line}</div>}</For>
                      <div style={{ display: "flex", gap: "8px", "margin-top": "8px", "flex-wrap": "wrap", "align-items": "center" }}>
                        <Button variant="filled" isDisabled={busy()} onPress={confirmJoin}>
                          我已了解风险，加入组网
                        </Button>
                        <Button variant="text" onPress={() => setNoticeOpen(false)}>
                          取消
                        </Button>
                        <label style={{ display: "inline-flex", "align-items": "center", gap: "4px", "margin-left": "auto", cursor: "pointer" }}>
                          <input type="checkbox" checked={trusted()} onChange={(e) => toggleTrust(e.currentTarget.checked)} />
                          信任此服务器，以后不再提示
                        </label>
                      </div>
                    </Warn>
                  </Show>
                </>
              }
            >
              <Dot state={dotState() as "online" | "connecting" | "offline" | "idle"} />
              <span>
                {stateLabel(st()?.state ?? "idle")}
                <Show when={st()?.virtualIp}>{" · " + st()!.virtualIp}</Show>
                <Show when={!st()?.virtualIp && mesh()?.my_ip}>{" · " + mesh()!.my_ip}</Show>
              </span>
              <Show when={st()?.detail}>
                <span style={{ color: "var(--md-sys-color-error)" }}>{st()!.detail}</span>
              </Show>
              <Button variant="text" onPress={leave}>
                断开
              </Button>
            </Show>
          </Show>
          <Show when={!nativeRooms()}>
            <span>· 浏览器无法组网，请使用桌面端</span>
          </Show>
        </Show>
      </Bar>
    </Show>
  );
}
