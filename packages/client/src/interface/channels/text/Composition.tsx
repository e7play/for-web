import {
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  onCleanup,
  Show,
} from "solid-js";

import { useLingui } from "@lingui/solid/macro";
import { Channel } from "@stoat/lib";

import { useClient } from "@revolt/client";
import { debounce, useDevice } from "@revolt/common";
import { createIsTimedOut } from "@revolt/common/lib/createIsTimedOut";
import { useInstance } from "@revolt/instance";
import { createKeybind, Keybind, KeybindAction } from "@revolt/keybinds";
import { useModals } from "@revolt/modal";
import { useState } from "@revolt/state";
import {
  CompositionMediaPicker,
  FileCarousel,
  FileDropAnywhereCollector,
  FilePasteCollector,
  humanFileSize,
  IconButton,
  MessageBox,
  MessageReplyPreview,
  useSnackbar,
} from "@revolt/ui";
import { Symbol } from "@revolt/ui/components/utils/Symbol";
import {
  type SlashCommand,
  useSearchSpace,
} from "@revolt/ui/components/utils/autoComplete";

import { styled } from "styled-system/jsx";

/**
 * e7: argument hint above the composer while a slash command is being typed.
 * Mirrors the reply preview bar so it reads as part of the composer.
 */
const CommandHintBar = styled("div", {
  base: {
    display: "flex",
    alignItems: "center",
    gap: "var(--gap-sm)",
    fontSize: "0.8em",
    userSelect: "none",
    marginBlockEnd: "var(--gap-md)",
    padding: "var(--gap-md) var(--gap-lg)",
    borderRadius: "var(--borderRadius-lg)",
    background: "var(--md-sys-color-surface-container-high)",
    color: "var(--md-sys-color-on-surface-variant)",
  },
});


/**
 * e7: slash commands (interaction framework, see crates/services/e7).
 */
/** Commands per bot id; refreshed at most every 10 minutes (admin status can change at runtime). */
const SLASH_COMMANDS_TTL = 10 * 60 * 1000;
const [slashCommandCache, setSlashCommandCache] = createSignal<
  Record<string, { commands: SlashCommand[]; at: number }>
>({});

async function fetchSlashCommands(cli: ReturnType<typeof useClient>, botId: string) {
  const cached = slashCommandCache()[botId];
  if (cached && Date.now() - cached.at < SLASH_COMMANDS_TTL) return;
  try {
    const commands = (await cli().api.get(
      `/bots/${botId}/commands` as never,
    )) as SlashCommand[];
    setSlashCommandCache((all) => ({
      ...all,
      [botId]: { commands: commands ?? [], at: Date.now() },
    }));
  } catch {
    setSlashCommandCache((all) => ({
      ...all,
      [botId]: { commands: [], at: Date.now() },
    }));
  }
}

/**
 * Parse "/name arg1 arg2" against a command list; options are positional for now.
 * Returns the interaction payload, or a string describing why it is invalid.
 */
function parseSlashCommand(
  text: string,
  commands: SlashCommand[],
): { type: 2; data: { id: string; name: string; options: { name: string; value: string }[] } } | string | undefined {
  const [name, ...args] = text.slice(1).trim().split(/\s+/);
  if (!name) return undefined;
  const command = commands.find((c) => c.name === name || c.id === name);
  if (!command) return `没有命令 /${name}`;

  const options: { name: string; value: string }[] = [];
  (command.options ?? []).forEach((option, index) => {
    // A trailing free-text option (our "args") takes the rest of the line.
    const isRest = option.name === "args" && index === (command.options?.length ?? 0) - 1;
    const value = isRest ? (args.slice(index).join(" ") || undefined) : args[index];
    if (value === undefined) {
      if (option.required) throw new Error(`/${command.name} 缺少参数 ${option.name}`);
      return;
    }
    if (option.choices && !option.choices.includes(value)) {
      throw new Error(`/${command.name} 的 ${option.name} 只能是 ${option.choices.join(" / ")}`);
    }
    options.push({ name: option.name, value });
  });

  return { type: 2, data: { id: command.id, name: command.name, options } };
}

interface Props {
  /**
   * Channel to compose for
   */
  channel: Channel;

  /**
   * Notify parent component when a message is sent
   */
  onMessageSend?: () => void;
}

/**
 * Message composition engine
 */
export function MessageComposition(props: Props) {
  const state = useState();
  const { t } = useLingui();
  const client = useClient();
  const { limits } = useInstance();
  const { layout } = useDevice();
  const { showError } = useModals();

  const isTimedOut = createIsTimedOut(
    () => props.channel.server?.member?.timeout,
  );

  createKeybind(KeybindAction.CHAT_JUMP_END, () =>
    setNodeReplacement(["_focus"]),
  );

  createKeybind(KeybindAction.CHAT_FOCUS_COMPOSITION, () =>
    setNodeReplacement(["_focus"]),
  );

  /**
   * Get the draft for the current channel
   * @returns Draft
   */
  function draft() {
    return state.draft.getDraft(props.channel.id);
  }

  const messageLength = () => draft().content?.length ?? 0;
  const maxMessageLength = () => limits().message_length;
  const isAlmostTooLong = () => messageLength() > maxMessageLength() - 200;
  const wayTooLong = () => messageLength() > maxMessageLength() + 9999;

  // Sending is blocked while previewing the server as a role
  const readOnly = () => !!props.channel.server?.readOnly;
  const forceEnableSendButton = () => layout() === "phone";

  const sendButtonEnabled = () =>
    forceEnableSendButton() ||
    (state.settings.getValue("accessibility:show_send_button") ?? false);

  // Can the user upload files here?
  const canUploadFiles = createMemo(() => {
    return (
      props.channel.havePermission("SendMessage") &&
      props.channel.havePermission("UploadFiles") &&
      !readOnly()
    );
  });

  // Whether the send button should be active/clickable
  const canSend = createMemo(() => {
    const draftContent = draft()?.content ?? "";
    const draftFiles = draft()?.files ?? [];

    const tooLong = messageLength() > maxMessageLength();

    const isSlowmode = props.channel.userSlowmode();

    return (
      !tooLong &&
      (draftContent.trim().length > 0 || draftFiles.length > 0) &&
      !isSlowmode &&
      !isTimedOut()
    );
  });

  // TEMP
  function currentValue() {
    return draft()?.content ?? "";
  }

  const [initialValue, setInitialValue] = createSignal([
    currentValue(),
  ] as const);

  const [nodeReplacement, setNodeReplacement] =
    createSignal<readonly [string | "_focus"]>();

  // bind this composition instance to the global node replacement signal
  state.draft._setNodeReplacement = setNodeReplacement;
  onCleanup(() => (state.draft._setNodeReplacement = undefined));

  createEffect(
    on(
      () => props.channel,
      () => setInitialValue([currentValue()]),
      { defer: true },
    ),
  );

  // The editor is recreated when a preview or timeout ends, so start it from the draft
  createEffect(
    on([readOnly, isTimedOut], () => setInitialValue([currentValue()]), {
      defer: true,
    }),
  );

  createEffect(
    on(
      () => currentValue(),
      (value) => {
        if (value === "") {
          setInitialValue([""]);
        }
      },
      { defer: true },
    ),
  );
  // END TEMP

  /**
   * Keep track of last time we sent a typing packet
   */
  let isTyping: number | undefined = undefined;

  /**
   * Send typing packet
   */
  function startTyping() {
    if (typeof isTyping === "number" && +new Date() < isTyping) return;

    const ws = client()!.events;
    if (ws.state() === 2) {
      isTyping = +new Date() + 2500;
      ws.send({
        type: "BeginTyping",
        channel: props.channel.id,
      });
    }
  }

  /**
   * Send stop typing packet
   */
  function stopTyping() {
    if (isTyping) {
      const ws = client()!.events;
      if (ws.state() === 2) {
        isTyping = undefined;
        ws.send({
          type: "EndTyping",
          channel: props.channel.id,
        });
      }
    }
  }

  /**
   * Stop typing after some time
   */
  const delayedStopTyping = debounce(stopTyping, 1000); // eslint-disable-line solid/reactivity

  /**
   * Send a message using the current draft
   * @param useContent Content to send
   */
  async function sendMessage(useContent?: unknown) {
    // e7: "/" in a bot DM runs a slash command instead of sending a message.
    // (the send button passes the press event as useContent, so only bail out on real string overrides)
    if (dmBot() && typeof useContent !== "string" && (draft()?.content ?? "").trim().startsWith("/")) {
      await sendSlashCommand((draft()?.content ?? "").trim());
      return;
    }
    if (!canSend() && typeof useContent !== "string") {
      return;
    } else if (props.channel.userSlowmode()) {
      return;
    }
    stopTyping();
    props.onMessageSend?.();

    if (typeof useContent === "string") {
      const currentDraft = draft();
      if (
        currentDraft?.replies?.length &&
        !currentDraft.content &&
        !currentDraft.files?.length
      ) {
        state.draft.setDraft(props.channel.id, {
          ...currentDraft,
          content: useContent,
        });
        return state.draft.sendDraft(client(), props.channel);
      }
      return props.channel.sendMessage(useContent);
    }

    state.draft.sendDraft(client(), props.channel);
  }

  /**
   * Shorthand for updating the draft
   */
  function setContent(content: string) {
    state.draft.setDraft(props.channel.id, { content });
    startTyping();
  }

  /**
   * Handle files being added to the draft.
   * @param files List of files
   */
  function onFiles(files: File[]) {
    if (!canUploadFiles()) return;
    const rejectedFiles: File[] = [];
    const validFiles: File[] = [];
    const maxSize = limits().file_upload_size_limits.attachments;

    for (const file of files) {
      if (file.size > maxSize) {
        console.log("File too large:", file);
        rejectedFiles.push(file);
      } else {
        validFiles.push(file);
      }
    }

    if (rejectedFiles.length > 0) {
      const maxSizeFormatted = humanFileSize(maxSize);
      let error;
      if (rejectedFiles.length === 1) {
        const file = rejectedFiles[0];
        const fileSize = humanFileSize(file.size);
        error = new Error(
          t`The file "${file.name}" (${fileSize}) exceeds the maximum size limit of ${maxSizeFormatted}.`,
        );
        error.name = "File too large";
      } else {
        error = new Error(
          t`${rejectedFiles.length} files exceed the maximum size limit of ${maxSizeFormatted} and were not uploaded.`,
        );
        error.name = "Files too large";
      }
      showError(error);
    }

    for (const file of validFiles) {
      state.draft.addFile(props.channel.id, file);
    }
  }

  /**
   * Add a file to the message
   */
  function addFile() {
    if (!canUploadFiles()) return;

    const input = document.createElement("input");
    input.accept = "*";
    input.type = "file";
    input.multiple = true;
    input.style.display = "none";

    input.addEventListener("change", async (e) => {
      // Get all attached files
      const files = (e.currentTarget as HTMLInputElement)?.files;

      // Remove element from DOM
      input.remove();

      // Skip execution if no files specified
      if (!files) return;
      onFiles([...files]);
    });

    // iOS requires us to append the file input
    // to DOM to allow us to add any images
    document.body.appendChild(input);
    input.click();
  }

  /**
   * Remove a file by its ID
   * @param fileId File ID
   */
  function removeFile(fileId: string) {
    state.draft.removeFile(props.channel.id, fileId);
  }

  /**
   * Check if a file is marked as a spoiler
   * @param fileId File ID
   */
  function isSpoiler(fileId: string) {
    return state.draft.isFileSpoiler(fileId);
  }

  /**
   * Toggle spoiler state for a file
   * @param fileId File ID
   */
  function toggleSpoiler(fileId: string) {
    state.draft.toggleFileSpoiler(fileId);
  }

  const searchSpace = useSearchSpace(() => props.channel, client);

  // e7: slash commands are available in DMs with bots (the system bot).
  const snackbar = useSnackbar();
  const dmBot = createMemo(() =>
    props.channel.type === "DirectMessage" && props.channel.recipient?.bot
      ? props.channel.recipient
      : undefined,
  );
  createEffect(() => {
    const bot = dmBot();
    if (bot) void fetchSlashCommands(client, bot.id);
  });
NaN
  const searchSpaceWithCommands = createMemo(() => {
    const bot = dmBot();
    return {
      ...searchSpace(),
      commands: bot ? slashCommandCache()[bot.id]?.commands ?? [] : [],
    };
  });

  /** The command currently being typed, e.g. "/node" in "/node status". */
  const activeCommand = createMemo(() => {
    const bot = dmBot();
    const text = draft()?.content ?? "";
    const match = /^\/([^\s/]+)(?:\s|$)/.exec(text);
    if (!bot || !match) return undefined;
    return (slashCommandCache()[bot.id]?.commands ?? []).find(
      (command) => command.name === match[1],
    );
  });
  /** Arguments already typed after the command, used to highlight the next one. */
  const typedArgs = createMemo(() =>
    (draft()?.content ?? "").trim().split(/\s+/).slice(1),
  );

  /** Run a slash command as an interaction instead of sending a message. */
  async function sendSlashCommand(text: string) {
    const bot = dmBot();
    if (!bot) return false;
    const commands = slashCommandCache()[bot.id]?.commands ?? [];
    let payload;
    try {
      payload = parseSlashCommand(text, commands);
    } catch (error) {
      snackbar.show({ message: (error as Error).message });
      return true;
    }
    if (typeof payload === "string") {
      snackbar.show({ message: payload });
      return true;
    }
    if (!payload) return true;
    setContent("");
    stopTyping();
    props.onMessageSend?.();
    try {
      await client().api.post(
        `/channels/${props.channel.id}/interactions` as never,
        payload as never,
      );
    } catch (error) {
      snackbar.show({ message: "命令执行失败，请稍后再试" });
      console.error(error);
    }
    return true;
  }

  return (
    <>
      <Show when={state.draft.hasAdditionalElements(props.channel.id)}>
        <Keybind
          keybind={KeybindAction.CHAT_REMOVE_COMPOSITION_ELEMENT}
          onPressed={() => state.draft.popFromDraft(props.channel.id)}
        />
      </Show>
      <FileCarousel
        files={draft().files ?? []}
        getFile={state.draft.getFile}
        addFile={addFile}
        removeFile={removeFile}
        isSpoiler={isSpoiler}
        toggleSpoiler={toggleSpoiler}
      />
      <For each={draft().replies ?? []}>
        {(reply) => {
          const message = client()!.messages.get(reply.id);

          /**
           * Toggle mention on reply
           */
          function toggle() {
            state.draft.toggleReplyMention(props.channel.id, reply.id);
          }

          /**
           * Dismiss a reply
           */
          function dismiss() {
            state.draft.removeReply(props.channel.id, reply.id);
          }

          return (
            <MessageReplyPreview
              message={message}
              mention={reply.mention}
              toggle={toggle}
              dismiss={dismiss}
              self={message?.authorId === client()!.user!.id}
            />
          );
        }}
      </For>
      <Show when={activeCommand()}>
        {(command) => (
          <CommandHintBar>
            <Symbol size={18}>terminal</Symbol>
            <span>{"/" + command().name}</span>
            <For each={command().options ?? []}>
              {(option, index) => (
                <span
                  style={{
                    "font-weight": typedArgs()[index()] === undefined ? 700 : 400,
                    opacity: typedArgs()[index()] === undefined ? 1 : 0.6,
                  }}
                >
                  {"<" +
                    option.name +
                    (option.choices ? ": " + option.choices.join(" / ") : "") +
                    (option.required ? "" : "?") +
                    ">"}
                </span>
              )}
            </For>
          </CommandHintBar>
        )}
      </Show>
      <MessageBox
        initialValue={initialValue()}
        nodeReplacement={nodeReplacement()}
        onSendMessage={() => sendMessage()}
        onTyping={delayedStopTyping}
        onEditLastMessage={() => state.draft.setEditingMessage(true)}
        content={draft()?.content ?? ""}
        setContent={setContent}
        actionsStart={
          <Show
            when={props.channel.havePermission("UploadFiles")}
            fallback={<MessageBox.InlineIcon size="short" />}
          >
            <MessageBox.InlineIcon>
              <IconButton onPress={addFile}>
                <Symbol>add</Symbol>
              </IconButton>
            </MessageBox.InlineIcon>
          </Show>
        }
        actionsEnd={
          <MessageBox.ActionContainer column>
            <Show when={isAlmostTooLong()}>
              <MessageBox.FloatingAction
                size="normal"
                error={messageLength() > maxMessageLength()}
              >
                {wayTooLong()
                  ? "Too Long"
                  : maxMessageLength() - messageLength()}
              </MessageBox.FloatingAction>
            </Show>
            <MessageBox.ActionContainer>
              <CompositionMediaPicker
                onMessage={sendMessage}
                onTextReplacement={(text) => setNodeReplacement([text])}
                channel={props.channel}
              >
                {(triggerProps) => (
                  <>
                    <Show
                      when={
                        !canSend() && props.channel.havePermission("SendEmbeds")
                      }
                    >
                      <MessageBox.InlineIcon>
                        <IconButton onPress={triggerProps.onClickGif}>
                          <Symbol>gif</Symbol>
                        </IconButton>
                      </MessageBox.InlineIcon>
                    </Show>
                    <MessageBox.InlineIcon>
                      <IconButton onPress={triggerProps.onClickEmoji}>
                        <Symbol>mood</Symbol>
                      </IconButton>
                    </MessageBox.InlineIcon>
                    <div ref={triggerProps.ref} />
                  </>
                )}
              </CompositionMediaPicker>
            </MessageBox.ActionContainer>
          </MessageBox.ActionContainer>
        }
        placeholder={
          props.channel.type === "SavedMessages"
            ? t`Save to your notes`
            : props.channel.type === "DirectMessage"
              ? t`Message ${props.channel.recipient?.username}`
              : t`Message ${props.channel.name}`
        }
        sendingAllowed={
          props.channel.havePermission("SendMessage") &&
          !isTimedOut() &&
          !readOnly()
        }
        timeoutActive={isTimedOut()}
        previewActive={
          readOnly() && props.channel.havePermission("SendMessage")
        }
        autoCompleteSearchSpace={searchSpaceWithCommands}
        updateDraftSelection={(start, end) =>
          state.draft.setSelection(props.channel.id, start, end)
        }
        hasActionsAppend={sendButtonEnabled()}
        actionsAppend={
          <Show when={sendButtonEnabled()}>
            <IconButton
              _compositionSendMessage
              size="sm"
              variant="filled"
              selected={canSend()}
              shape="square"
              isDisabled={!canSend()}
              onPress={sendMessage}
            >
              <Symbol fill={true}>send</Symbol>
            </IconButton>
          </Show>
        }
      />
      <Show when={canUploadFiles()}>
        <FilePasteCollector onFiles={onFiles} />
        <FileDropAnywhereCollector onFiles={onFiles} />
      </Show>
    </>
  );
}
