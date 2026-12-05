/**
 * e7: mesh channel control. The mesh session is GLOBAL (module-level signals):
 * once joined it survives channel switches; only an explicit disconnect (or
 * quitting the app) tears it down. Joining another mesh channel warns that the
 * current session will be disconnected. sessionChannel tracks ownership so
 * other channels never mistake the session as theirs.
 */
import { For, Show, createSignal, onMount } from "solid-js";
import { useClient } from "@revolt/client";
import { Button, Checkbox, IconButton, Symbol } from "@revolt/ui";
import { useModals } from "@revolt/modal";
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

const Warn = styled("div", {
  base: {
    margin: "6px 0",
    padding: "10px 12px",
    borderRadius: "10px",
    fontSize: "12px",
    lineHeight: 1.5,
    background: "var(--md-sys-color-error-container)",
    color: "var(--md-sys-color-on-error-container)",
  },
});
const Row = styled("div", {
  base: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" },
});

const stateLabel = (st: string) =>
  ({ idle: "未连接", preparing: "准备中", connecting: "连接中", online: "在线", offline: "已断开", error: "错误" })[st] ?? st;
const labelFor = (region: string) => (region === "cn" ? "国内" : region === "intl" ? "海外" : region);

const errorText = (error: unknown) => {
  if (typeof error === "string") {
    try {
      const parsed = JSON.parse(error) as { error?: string; type?: string };
      return String(parsed.error ?? parsed.type ?? error).slice(0, 200);
    } catch {
      return error.slice(0, 160);
    }
  }
  const e = (error ?? {}) as { error?: string; type?: string };
  return String(e.error ?? e.type ?? error).slice(0, 200);
};

const TRUST_KEY = "e7:mesh:trustedServers";
function readTrusted(): string[] {
  try {
    return JSON.parse(localStorage.getItem(TRUST_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}
export function isTrusted(serverId?: string): boolean {
  return !!serverId && readTrusted().includes(serverId);
}
export function setServerTrusted(serverId: string, value: boolean) {
  const list = readTrusted().filter((id) => id !== serverId);
  if (value) list.push(serverId);
  localStorage.setItem(TRUST_KEY, JSON.stringify(list));
}

// Global session signals: shared by every channel header button + dialog.
const [mesh, setMesh] = createSignal<MeshInfo>();
const [st, setSt] = createSignal<Sidecar>();
const [sessionChannel, setSessionChannel] = createSignal<string>();
const [trusted, setTrusted] = createSignal(false);
let heartbeat: number | undefined;
let activeChannelId: string | undefined;

export async function loadMeshInfo(channelId: string, api: Http) {
  // clear first: never show the previous channel's state on this channel
  setMesh(undefined);
  try {
    const info = (await api.get("/channels/" + channelId + "/mesh")) as MeshInfo;
    setMesh(info);
    setTrusted(isTrusted(info.server_id));
  } catch {
    setMesh(undefined);
  }
}

const connected = (sc: Sidecar) => sc?.state === "online" || sc?.state === "connecting" || sc?.state === "preparing";
const sessionFor = (channelId?: string) => (sessionChannel() === channelId ? st() : undefined);
const sessionConnectedHere = (channelId: string) => {
  const sc = sessionFor(channelId);
  return !!sc && connected(sc);
};
const sessionElsewhere = (channelId: string) => {
  const id = sessionChannel();
  return !!id && id !== channelId && connected(st());
};

export async function joinMesh(channelId: string, api: Http) {
  if (!nativeRooms()) return;
  if (activeChannelId && activeChannelId !== channelId) {
    // one mesh at a time: leaving the old channel's network
    await leaveMesh(api);
  }
  activeChannelId = channelId;
  setSessionChannel(channelId);
  nativeRooms()!.onStatus((s) => {
    const sc: Sidecar = s as Sidecar;
    if (!sc) return;
    setSt(sc);
  });
  try {
    // confirm travels in a PUT body: the wrapper drops query params on custom GET routes
    const bundle = (await api.put("/channels/" + channelId + "/mesh/bundle", { confirm: true })) as {
      easytier?: { ipv4?: string };
    };
    setSt({ state: "preparing", detail: "启动中" });
    await nativeRooms()!.join(bundle);
    if (heartbeat) window.clearInterval(heartbeat);
    heartbeat = window.setInterval(() => {
      const sc = st();
      if (!sc) return;
      const label =
        sc.state === "online" ? "online" : sc.state === "connecting" || sc.state === "preparing" ? "connecting" : "offline";
      void api
        .put("/channels/" + channelId + "/mesh/heartbeat", { state: label, virtual_ip: sc.virtualIp })
        .catch(() => {});
    }, 30000);
  } catch (error) {
    setSt({ state: "error", detail: errorText(error) });
    throw error;
  }
}

export async function leaveMesh(api: Http) {
  if (heartbeat) window.clearInterval(heartbeat);
  heartbeat = undefined;
  await nativeRooms()?.leave();
  const channelId = activeChannelId;
  activeChannelId = undefined;
  setSessionChannel(undefined);
  setSt({ state: "idle" });
  if (channelId) void api.put("/channels/" + channelId + "/mesh/heartbeat", { state: "offline" }).catch(() => {});
}

export function meshTrusted(): boolean {
  return trusted();
}
export function meshSetTrusted(value: boolean) {
  const id = mesh()?.server_id;
  if (id) setServerTrusted(id, value);
  setTrusted(value);
}

/** Header icon button: tooltip = mesh + node + state; opens the dialog. */
export function MeshHeaderButton(props: { channelId: string }) {
  const client = useClient();
  const { openModal } = useModals();
  onMount(() => void loadMeshInfo(props.channelId, client().api as unknown as Http));

  const tooltip = () => {
    const info = mesh();
    if (!info || info.status !== "active") return "组网";
    const base = "组网 · " + labelFor(info.region) + " · " + info.node.name;
    const sc = sessionFor(props.channelId);
    return sc && connected(sc) ? base + " · " + stateLabel(sc.state) + (sc.virtualIp ? " " + sc.virtualIp : "") : base;
  };

  return (
    <Show when={mesh()?.status === "active"}>
      <IconButton
        onPress={() =>
          openModal({
            type: "mesh",
            channelId: props.channelId,
          })
        }
        use:floating={{
          tooltip: {
            placement: "bottom",
            content: tooltip(),
          },
        }}
      >
        <Symbol>lan</Symbol>
      </IconButton>
    </Show>
  );
}

/** The dialog: notice, port detection, trust toggle, join / leave, current state. */
export function MeshDialog(props: { show: boolean; onClose: () => void; channelId: string }) {
  const client = useClient();
  const [busy, setBusy] = createSignal(false);
  const [ports, setPorts] = createSignal<PortCheck>();
  const info = () => mesh();
  const sc = () => sessionFor(props.channelId);

  onMount(async () => {
    await loadMeshInfo(props.channelId, client().api as unknown as Http);
    setPorts(await (nativeRooms()?.portCheck?.() ?? Promise.resolve(undefined)));
  });

  const joinNow = async () => {
    setBusy(true);
    try {
      await joinMesh(props.channelId, client().api as unknown as Http);
    } catch (error) {
      // error already rendered from the signal
    } finally {
      setBusy(false);
    }
  };

  const isTrustedServer = () => {
    const id = info()?.server_id;
    return !!id && readTrusted().includes(id);
  };
  const toggleTrust = (value: boolean) => {
    const id = info()?.server_id;
    if (id) rememberTrustedLocal(id, value);
    setTrusted(value);
  };
  function rememberTrustedLocal(serverId: string, value: boolean) {
    const list = readTrusted().filter((id) => id !== serverId);
    if (value) list.push(serverId);
    localStorage.setItem(TRUST_KEY, JSON.stringify(list));
    setTrusted(value);
  }

  return (
    <Show when={info()?.status === "active"}>
      <div style={{ display: "flex", "flex-direction": "column", gap: "10px", "font-size": "13px" }}>
        <Row>
          <Symbol size={16}>lan</Symbol>
          <span>
            组网频道 · {labelFor(info()!.region)} · {info()!.node.name}（{info()!.node.health}）
          </span>
        </Row>

        <Show
          when={sessionConnectedHere(props.channelId)}
          fallback={
            <>
              <Show when={sessionElsewhere(props.channelId)}>
                <Warn>
                  <div style={{ "font-weight": 700, "margin-bottom": "4px" }}>
                    ⚠ 当前已连接另一个组网频道的网络
                  </div>
                  <div>加入本频道的组网会先断开之前的连接。</div>
                </Warn>
              </Show>
              <Warn>
                <div style={{ "font-weight": 700, "margin-bottom": "4px" }}>
                  <Symbol size={14}>warning</Symbol> {info()!.notice?.title ?? "加入组网前请确认"}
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
                <For each={info()!.notice?.body ?? []}>{(line) => <div>{line}</div>}</For>
              </Warn>
              <Show when={!nativeRooms()}>
                <p style={{ color: "var(--md-sys-color-on-surface-variant)", margin: 0 }}>
                  浏览器无法直接组网，请使用桌面端。
                </p>
              </Show>
              <Show when={sc()?.state === "error" && sc()?.detail}>
                <div style={{ color: "var(--md-sys-color-error)" }}>{sc()!.detail}</div>
              </Show>
              <Row>
                <Button variant="filled" isDisabled={busy() || !nativeRooms()} onPress={joinNow}>
                  {busy() ? "连接中…" : "我已了解风险，加入组网"}
                </Button>
                <Checkbox checked={isTrustedServer()} onChange={(e) => toggleTrust(e.currentTarget.checked)}>
                  信任此服务器，加入时不再提示
                </Checkbox>
              </Row>
            </>
          }
        >
          <Row>
            <span>
              状态：{stateLabel(sc()!.state)}
              <Show when={sc()?.virtualIp}>{" · " + sc()!.virtualIp}</Show>
              <Show when={!sc()?.virtualIp && info()?.my_ip}>{" · " + info()!.my_ip}</Show>
            </span>
            <Button variant="text" isDisabled={busy()} onPress={() => void leaveMesh(client().api as unknown as Http)}>
              断开组网
            </Button>
          </Row>
          <Show when={sc()?.detail}>
            <div style={{ color: "var(--md-sys-color-on-surface-variant)" }}>{sc()!.detail}</div>
          </Show>
        </Show>
      </div>
    </Show>
  );
}
