/**
 * e7: 组网 settings inside channel settings.
 * - Members: trust toggle for this channel (trusted channels join automatically on entry).
 * - ManageChannel: mesh configuration (provider / region / node, or disable).
 */
import { For, Show, createSignal, onMount } from "solid-js";

import { Trans, useLingui } from "@lingui/solid/macro";
import { useClient } from "@revolt/client";
import {
  Button,
  CategoryButton,
  Checkbox,
  Column,
  FloatingSelect,
  MenuItem,
  Symbol,
} from "@revolt/ui";
import type { Channel } from "@stoat/lib";

import {
  headscaleLabel,
  headscaleNotice,
  isTrusted,
  loadMeshInfo,
  setChannelTrusted,
} from "../../../../../src/interface/channels/MeshBridge";

type Http = {
  get: (path: string, query?: Record<string, string>) => Promise<unknown>;
  put: (path: string, body: unknown) => Promise<unknown>;
  delete: (path: string) => Promise<unknown>;
};
type MeshInfo = {
  status: string;
  server_id?: string;
  region: string;
  provider: string;
  node: { id: string; name: string; health: string };
};
type NodeRow = {
  id: string;
  name: string;
  type: string;
  region: string;
  community: boolean;
  health: string;
};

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
  const { t } = useLingui();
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
  // GET /mesh answers 200 with status "disabled" for channels without a network (so old channels
  // get an enable button): only "active" means a network exists.
  const active = () => mesh()?.status === "active";
  // Whether the form differs from what the channel uses now; saving then recreates the network.
  const dirty = () =>
    active() &&
    (provider() !== mesh()?.provider ||
      region() !== mesh()?.region ||
      (nodeId() ?? nodes()[0]?.id) !== mesh()?.node.id);

  const loadNodes = async () => {
    try {
      const list = (await api().get("/e7/nodes")) as NodeRow[];
      const filtered = list.filter(
        (n) => n.region === region() && n.type === provider(),
      );
      setNodes(filtered);
      // A previously picked node may belong to the other provider / region: fall back to the
      // first node of the list, otherwise saving fails with "node does not match the provider".
      if (nodeId() && !filtered.some((n) => n.id === nodeId()))
        setNodeId(undefined);
    } catch {
      setNodes([]);
    }
  };

  onMount(async () => {
    try {
      const info = (await api().get(
        "/channels/" + props.channel.id + "/mesh",
      )) as MeshInfo;
      setMesh(info);
      if (info.region) setRegion(info.region);
      if (info.provider) setProvider(info.provider);
      if (info.status === "active" && info.node?.id) setNodeId(info.node.id); // radio shows the node in use, not the first of the list
      setTrusted(isTrusted(props.channel.id));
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
        // send the node the user sees selected (first of the provider/region list by default): the backend otherwise
        // takes the first node of the region, which may belong to another provider
        node_id: nodeId() ?? nodes()[0]?.id,
      })) as MeshInfo;
      setMesh(info);
      setMsg(t`Saved`);
      setNodeId(info.node?.id); // the backend may have picked another node (retired / mismatched)
      void loadMeshInfo(props.channel.id, api()); // header button / list badge pick it up immediately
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
      setMsg(t`Mesh network turned off`);
      void loadMeshInfo(props.channel.id, api());
    } catch (error) {
      setMsg(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const toggleTrust = (value: boolean) => {
    setChannelTrusted(props.channel.id, value);
    setTrusted(value);
  };

  return (
    <Column gap="lg">
      <Show when={active()}>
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
            description={
              trusted()
                ? t`Joins automatically when you enter this channel in the desktop app; asks before switching if another channel's network is active`
                : t`Never joins automatically — join manually from the channel header each time`
            }
          >
            {t`Trust this channel`}
          </CategoryButton>
        </CategoryButton.Group>
      </Show>

      <Show when={canManage()}>
        <Show
          when={active()}
          fallback={
            <Button variant="tonal" isDisabled={busy()} onPress={apply}>
              {busy()
                ? t`Working…`
                : t`Enable the mesh network for this channel`}
            </Button>
          }
        >
          <Column gap="md">
            <FloatingSelect
              label={t`Mesh provider`}
              value={provider()}
              onChange={(e) => {
                setProvider(e.currentTarget.value ?? "easytier");
                setNodeId(undefined); // nodes differ per provider: re-pick from the new list
                void loadNodes();
              }}
            >
              <MenuItem value="easytier">EasyTier</MenuItem>
              <MenuItem value="headscale">{headscaleLabel()}</MenuItem>
            </FloatingSelect>
            <Show when={provider() === "headscale"}>
              <p
                style={{
                  color: "var(--md-sys-color-on-surface-variant)",
                  "font-size": "13px",
                  margin: 0,
                }}
              >
                {headscaleNotice()}
              </p>
            </Show>
            <FloatingSelect
              label={t`Node region`}
              value={region()}
              onChange={(e) => {
                const v = e.currentTarget.value ?? "cn";
                setRegion(v);
                setNodeId(undefined);
                void loadNodes();
              }}
            >
              <MenuItem value="cn">
                <Trans>China</Trans>
              </MenuItem>
              <MenuItem value="intl">
                <Trans>Overseas</Trans>
              </MenuItem>
            </FloatingSelect>
            <p
              style={{
                "font-size": "13px",
                color: "var(--md-sys-color-on-surface-variant)",
                margin: 0,
              }}
            >{t`Relay node`}</p>
            <Show
              when={nodes().length}
              fallback={
                <p
                  style={{
                    "font-size": "13px",
                    color: "var(--md-sys-color-error)",
                  }}
                >{t`No node is online for this combination`}</p>
              }
            >
              <CategoryButton.Group>
                <For each={nodes()}>
                  {(n) => (
                    <CategoryButton
                      action={
                        <Checkbox
                          checked={(nodeId() ?? nodes()[0].id) === n.id}
                          onChange={(e) =>
                            e.currentTarget.checked && setNodeId(n.id)
                          }
                        />
                      }
                      onClick={() => setNodeId(n.id)}
                      icon={<Symbol size={22}>router</Symbol>}
                      description={
                        n.health +
                        (n.community
                          ? " · " + t`Community node`
                          : " · " + t`Official node`)
                      }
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
            {/* Changing provider / region / node on a live channel means a new network: the backend
                retires the old one, so only offer it once something actually differs. */}
            <Show when={dirty()}>
              <Column gap="sm">
                <Button variant="tonal" isDisabled={busy()} onPress={apply}>
                  {busy() ? t`Working…` : t`Save and recreate the network`}
                </Button>
                <p
                  style={{
                    margin: 0,
                    "font-size": "13px",
                    color: "var(--md-sys-color-on-surface-variant)",
                  }}
                >
                  {t`Members have to re-join after the network is recreated.`}
                </p>
              </Column>
            </Show>
            <Button variant="text" isDisabled={busy()} onPress={disable}>
              {t`Turn off the mesh network for this channel`}
            </Button>
          </Column>
        </Show>
      </Show>
    </Column>
  );
}
