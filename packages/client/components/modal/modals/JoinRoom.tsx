import { createFormControl, createFormGroup } from "solid-forms";

import { Dialog, Form2 } from "@revolt/ui";
import { useModals } from "..";
import { Modals } from "../types";

/**
 * e7: join a room with an invite code (or a pasted /rooms/join/<code> link).
 */
export function JoinRoomModal(
  props: { show: boolean; onClose: () => void } & Modals & { type: "join_room" },
) {
  const { showError } = useModals();
  const group = createFormGroup({
    code: createFormControl("", { required: true }),
  });
  async function onSubmit() {
    const raw = group.controls.code.value.trim();
    const code = raw.match(/\/rooms\/join\/([A-Za-z0-9_-]+)/)?.[1] ?? raw;
    if (!code) return;
    try {
      const room = (await props.client.api.put(
        `/rooms/join/${encodeURIComponent(code)}` as never,
        {} as never,
      )) as unknown as { id?: string };
      props.onClose();
      props.onJoined?.(room.id!);
    } catch (error) {
      showError(error);
    }
  }
  return (
    <Dialog
      show={props.show}
      onClose={props.onClose}
      title="通过邀请码加入"
      actions={[
        { text: "取消" },
        {
          text: "加入",
          onClick: () => {
            onSubmit();
            return false;
          },
          isDisabled: !Form2.canSubmit(group),
        },
      ]}
    >
      <form onSubmit={(e) => e.preventDefault()}>
        <Form2.TextField
          name="code"
          control={group.controls.code}
          label="邀请码或邀请链接"
          placeholder="DCgYDdZd9E"
        />
      </form>
    </Dialog>
  );
}

