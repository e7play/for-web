/**
 * e7: 组网 settings inside channel settings.
 * - Members: trust toggle for this server (turn the join notice on/off).
 * - ManageChannel: mesh configuration (provider / region / node, or disable).
 */
import { For, Show, createSignal, onMount } from "solid-js";
import { useClient } from "@revolt/client";
import { Button, CategoryButton, Checkbox, Column, FloatingSelect, MenuItem, Symbol } from "@revolt/ui";
import type { Channel } from "@stoat/lib";

import { isTrusted, meshSetTrusted } from "../../../../../src/interface/channels/MeshBridge";

type Http = {
  get: (path: string, query?: Record<string, string>) => Promise<unknown>;
  put: (path: string, body: unknown) => Promise<unknown>;
  delete: (path: string) => Promise<unknown>;
};
type MeshInfo = { status: string; server_id?: string; region: string; provider: string; node: { name: string; health: string } };
type NodeRow = { id: string; name: string; type: string; region: string; community: boolean; health: string };

const errorText = (error: unknown) => {
  if (typeof error === "string") {
    try {
      const p = JSON.parse(error) as { error?: string };
      return p.error ?? error;
    } catch {
      return error.slice(0, 160);
    }
  }
  return String(error).slice(0, 160);
};

export function ChannelMeshSettings(props: { channel: Channel }) {
  const client = useClient();
  const api = () => client().api as unknown as Http;
  const [mesh, setMesh] = createSignal<MeshInfo>();
  const [trusted, setTrusted] = createSignal(false);
  const [nodes, setNodes] = createSignal<NodeRow[]>([]);
  const [provider, setProvider] = createSignal<string>("easytier");
  const [region, setRegion] = createSignal("cn");
  const [nodeId, setNodeId] = createSignal<string>();
  const [msg, setMsg] = createSignal<string>();
  const [busy, setBusy] = createSignal(false);
  const canManage = () => props.channel.orPermission("ManageChannel");

  const loadNodes = async () => {
    try {
      const list = (await api().get("/e7/nodes")) as NodeRow[];
      setNodes(list.filter((n) => n.region === region() && n.type === provider()));
    } catch {
      setNodes([]);
    }
  };

  onMount(async () => {
    try {
      const info = (await api().get("/channels/" + props.channel.id + "/mesh")) as MeshInfo;
      setMesh(info);
      if (info.region) setRegion(info.region);
      if (info.provider) setProvider(info.provider);
      setTrusted(isTrusted(info.server_id));
      await loadNodes();
    } catch {
      // channel has no mesh and the api said so
    }
  });

  const apply = async () => {
    setBusy(true);
    setMsg(undefined);
    try {
      const info = (await api().put("/channels/" + props.channel.id + "/mesh", {
        provider: provider(),
        region: region(),
        node_id: nodeId(),
      })) as MeshInfo;
      setMesh(info);
      setMsg("已保存");
    } catch (error) {
      setMsg(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setMsg(undefined);
    try {
      await api().delete("/channels/" + props.channel.id + "/mesh");
      setMesh(undefined);
      setMsg("已关闭组网");
    } catch (error) {
      setMsg(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const toggleTrust = (value: boolean) => {
    const id = mesh()?.server_id ?? props.channel.serverId;
    if (!id) return;
    meshSetTrusted(value);
    setTrusted(value);
  };

  return (
    <Column gap="lg">
      <Show when={mesh()}>
        <CategoryButton.Group>
          <CategoryButton
            action={
              <Checkbox
                checked={trusted()}
                onChange={(e) => toggleTrust(e.currentTarget.checked)}
              />
            }
            onClick={() => toggleTrust(!trusted())}
            icon={<Symbol size={22}>verified_user</Symbol>}
            description={trusted() ? "加入此服务器的组网时不再弹安全提示" : "每次加入组网都会先显示安全提示"}
          >
            信任此服务器
          </CategoryButton>
        </CategoryButton.Group>
      </Show>

      <Show when={canManage()}>
        <Show
          when={mesh()}
          fallback={
            <Button variant="tonal" isDisabled={busy()} onPress={apply}>
              {busy() ? "处理中…" : "为此频道开启组网"}
            </Button>
          }
        >
          <Column gap="md">
            <FloatingSelect
              label="组网后端"
              value={provider()}
              onChange={(e) => {
                setProvider(e.currentTarget.value ?? "easytier");
                void loadNodes();
              }}
            >
              <MenuItem value="easytier">EasyTier（推荐，自建中继）</MenuItem>
              <MenuItem value="headscale">Headscale / Tailscale（P2，控制面未部署）</MenuItem>
            </FloatingSelect>
            <FloatingSelect
              label="节点区域"
              value={region()}
              onChange={(e) => {
                const v = e.currentTarget.value ?? "cn";
                setRegion(v);
                void loadNodes();
              }}
            >
              <MenuItem value="cn">国内</MenuItem>
              <MenuItem value="intl">海外</MenuItem>
            </FloatingSelect>
            <p style={{ "font-size": "13px", color: "var(--md-sys-color-on-surface-variant)", margin: 0 }}>中继节点</p>
            <Show
              when={nodes().length}
              fallback={<p style={{ "font-size": "13px", color: "var(--md-sys-color-error)" }}>此组合暂无上线节点</p>}
            >
              <CategoryButton.Group>
                <For each={nodes()}>
                  {(n) => (
                    <CategoryButton
                      action={
                        <Checkbox
                          checked={(nodeId() ?? nodes()[0].id) === n.id}
                          onChange={(e) => e.currentTarget.checked && setNodeId(n.id)}
                        />
                      }
                      onClick={() => setNodeId(n.id)}
                      icon={<Symbol size={22}>router</Symbol>}
                      description={n.health + (n.community ? " · 社区节点" : " · 官方节点")}
                    >
                      {n.name}
                    </CategoryButton>
                  )}
                </For>
              </CategoryButton.Group>
            </Show>
            <Show when={msg()}>
              <p style={{ margin: 0, "font-size": "13px" }}>{msg()}</p>
            </Show>
            <Show when={mesh()?.status === "active"}>
              <Button variant="text" isDisabled={busy()} onPress={disable}>
                关闭此频道的组网
              </Button>
            </Show>
          </Column>
        </Show>
      </Show>
    </Column>
  );
}