import { Show, createSignal } from "solid-js";
import { createFormControl, createFormGroup } from "solid-forms";

import { useClient } from "@revolt/client";

import { Trans, useLingui } from "@lingui/solid/macro";

import { useNavigate } from "@revolt/routing";
import { Column, Dialog, DialogProps, Form2, Radio2 } from "@revolt/ui";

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
  const [region, setRegion] = createSignal("cn");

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
            { region: region() },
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
          <label style={{ display: "flex", "align-items": "center", gap: "8px", "font-size": "14px" }}>
            <input
              type="checkbox"
              checked={mesh()}
              onChange={(e) => setMesh(e.currentTarget.checked)}
            />
            组网房间（进入此频道的成员自动连接组网）
          </label>
          <Show when={mesh()}>
            <label style={{ display: "flex", "align-items": "center", gap: "8px", "font-size": "14px" }}>
              节点区域
              <select
                value={region()}
                onChange={(e) => setRegion(e.currentTarget.value)}
                style={{ padding: "4px 8px", "border-radius": "6px", background: "var(--md-sys-color-surface-container-high)", color: "inherit" }}
              >
                <option value="cn">国内</option>
                <option value="intl">海外</option>
              </select>
            </label>
          </Show>
        </Column>
      </form>
    </Dialog>
  );
}
