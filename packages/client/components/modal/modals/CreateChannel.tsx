import { For, Show, createSignal } from "solid-js";
import { createFormControl, createFormGroup } from "solid-forms";

import { useClient } from "@revolt/client";

import { Trans, useLingui } from "@lingui/solid/macro";

import { useNavigate } from "@revolt/routing";
import { Checkbox2, Column, Dialog, DialogProps, FloatingSelect, Form2, MenuItem, Radio2 } from "@revolt/ui";

import { useModals } from "..";
import { Modals } from "../types";

/**
 * Modal to create a new server channel
 */
export function CreateChannelModal(
  props: DialogProps & Modals & { type: "create_channel" },
) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { showError } = useModals();
  const client = useClient();
  const [mesh, setMesh] = createSignal(false);
  const [provider, setProvider] = createSignal<"easytier" | "headscale">("easytier");
  const [region, setRegion] = createSignal("cn");
  const [nodeId, setNodeId] = createSignal<string>();
  const [nodes, setNodes] = createSignal<{ id: string; name: string; kind: string; region: string; community: boolean; health: string }[]>([]);
  const [nodeDisplay, setNodeDisplay] = createSignal<{ id: string; name: string; kind: string; region: string; community: boolean; health: string }[]>([]);
  async function loadNodes() {
    try {
      const raw = (await (client().api as unknown as { get: (p: string) => Promise<unknown> }).get("/e7/nodes")) as
        | { id: string; name: string; type: string; region: string; community: boolean; health: string }[]
        | { id: string; name: string; type: string; region: string; community: boolean; health: string };
      // defensive: accept a single object or an array
      const list = Array.isArray(raw) ? raw : [raw];
      const usable = list.map((n) => ({ ...n, kind: n.type })).filter((n) => n.region === region() && n.kind === provider());
      setNodes(usable);
      // the select iterates this list; one placeholder row when the combination has no nodes
      setNodeDisplay(usable.length ? usable : [{ id: "", name: "", kind: "", region: "", community: false, health: "" }]);
      if (usable.length) setNodeId(nodeId() && usable.some((n) => n.id === nodeId()) ? nodeId() : usable[0].id);
    } catch {
      setNodes([]);
      setNodeDisplay([{ id: "", name: "", kind: "", region: "", community: false, health: "" }]);
    }
  }

  const group = createFormGroup({
    name: createFormControl("", { required: true }),
    type: createFormControl("Text"),
  });

  async function onSubmit() {
    try {
      const channel = await props.server.createChannel({
        type: group.controls.type.value as "Text" | "Voice",
        name: group.controls.name.value,
      });
      // e7: enable networking when the checkbox was set
      if (mesh()) {
        try {
          await (client().api as unknown as { put: (p: string, b: unknown) => Promise<unknown> }).put(
            "/channels/" + channel.id + "/mesh",
            { provider: provider(), region: region(), node_id: nodeId() },
          );
        } catch (meshError) {
          showError(meshError);
        }
      }

      //Reorder categories
      const newChId = channel.id,
        catId = props.categoryId;
      if (catId && catId !== "default") {
        let ch, chIds;
        props.server.edit({
          categories: props.server.orderedChannels.map((cat) => {
            chIds = [];
            for (ch of cat.channels) if (ch.id !== newChId) chIds.push(ch.id);
            if (cat.id === catId) chIds.push(newChId);
            return { ...cat, channels: chIds };
          }),
        });
      }

      if (props.cb) {
        props.cb(channel);
      } else {
        navigate(`/server/${props.server.id}/channel/${newChId}`);
      }

      props.onClose();
    } catch (error) {
      showError(error);
    }
  }

  const submit = Form2.useSubmitHandler(group, onSubmit);

  return (
    <Dialog
      show={props.show}
      onClose={props.onClose}
      title={<Trans>Create channel</Trans>}
      actions={[
        { text: <Trans>Close</Trans> },
        {
          text: <Trans>Create</Trans>,
          onClick: () => {
            onSubmit();
            return false;
          },
          isDisabled: !Form2.canSubmit(group),
        },
      ]}
      isDisabled={group.isPending}
    >
      <form onSubmit={submit}>
        <Column>
          <Form2.TextField
            minlength={1}
            maxlength={32}
            counter
            name="name"
            control={group.controls.name}
            label={t`Channel Name`}
          />

          <Form2.Radio control={group.controls.type}>
            <Radio2.Option value="Text">
              <Trans>Text Channel</Trans>
            </Radio2.Option>
            <Radio2.Option value="Voice">
              <Trans>Voice Channel</Trans>
            </Radio2.Option>
          </Form2.Radio>

          {/* e7: mesh channel */}
          <Checkbox2
            name="mesh"
            value={mesh()}
            onChange={(state) => {
              setMesh(state);
              if (state) void loadNodes();
            }}
          >
            组网房间（进入此频道的成员自动连接组网）
          </Checkbox2>
          <Show when={mesh()}>
            <FloatingSelect
              label="组网后端"
              value={provider()}
              onChange={(e) => {
                setProvider(e.currentTarget.value as "easytier" | "headscale");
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
                setRegion(e.currentTarget.value ?? "cn");
                void loadNodes();
              }}
            >
              <MenuItem value="cn">国内</MenuItem>
              <MenuItem value="intl">海外</MenuItem>
            </FloatingSelect>
            <FloatingSelect
              label={nodeDisplay().length && nodeDisplay()[0].id ? "中继节点" : "中继节点（该区域/后端暂无上线节点）"}
              value={nodeId() ?? ""}
              onChange={(e) => setNodeId(e.currentTarget.value === "" ? undefined : e.currentTarget.value)}
            >
              <For each={nodeDisplay()}>
                {(n) => (
                  <MenuItem value={n.id}>
                    {n.id ? n.name + " · " + n.health + (n.community ? "（社区）" : "（官方）") : "此组合暂无节点（换区域或后端）"}
                  </MenuItem>
                )}
              </For>
            </FloatingSelect>
            <Show when={provider() === "headscale"}>
              <p style={{ color: "var(--md-sys-color-error)", "font-size": "13px" }}>
                Headscale / Tailscale 控制面尚未部署（P2），现在启用会失败。
              </p>
            </Show>
            <Show when={mesh() && !nodes().length}>
              <p style={{ color: "var(--md-sys-color-on-surface-variant)", "font-size": "13px" }}>
                「{provider() === "easytier" ? "EasyTier" : "Headscale"} · {region() === "cn" ? "国内" : "海外"}」组合下还没有上线的节点。管理员可用 /node add 添加，或换到 EasyTier · 国内。
              </p>
            </Show>
          </Show>
        </Column>
      </form>
    </Dialog>
  );
}