import { Accessor, createMemo } from "solid-js";

import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import { User } from "@stoat/lib";

import { useClient } from "@revolt/client";
import {
  isRegionalIndicator,
  UNICODE_EMOJI_PACK_PUA,
  unicodeEmojiUrl,
} from "@revolt/markdown/emoji/UnicodeEmoji";
import { UNICODE_ZWNJ } from "@revolt/markdown/emoji/util";
import { useState } from "@revolt/state";
import { EMOJI_KEYS, getEmojiByShorthand } from "@revolt/ui/emojis";

import { AutoCompleteSearchSpace } from "../../utils/autoComplete";

import { isInCodeBlock } from "./codeMirrorCommon";

const MAPPED_EMOJI_KEYS = EMOJI_KEYS.values()
  .toArray()
  .map(
    (id) =>
      ({
        type: "emoji",
        label: `:${id}:`,
        apply: getEmojiByShorthand(id)?.emoji,
        id: id,
      }) as Completion,
  );

const RE_match = /(?<!\p{L}\w)[:@%#/][\p{L}\w\-+]*/u;
const RE_commandValidFor = /(?<!\p{L}\w)\/[\p{L}\w\-+]*/u;
const RE_emojiValidFor = /(?<!\p{L}\w):[\p{L}\w\-+]*/u;
const RE_mentionValidFor = /(?<!\p{L}\w)@[\p{L}\w\-+]*/u;
const RE_roleValidFor = /(?<!\p{L}\w)@[\p{L}\w\-+]*/u;
const RE_channelValidFor = /(?<!\p{L}\w)#[\p{L}\w\-+]*/u;

export function codeMirrorAutoCompleteSource(
  searchSpace: Accessor<AutoCompleteSearchSpace>,
) {
  const state = useState();
  const client = useClient();

  const emoji = createMemo(() => {
    return ([] as Completion[]).concat(
      MAPPED_EMOJI_KEYS.map((emoji) => ({
        ...emoji,
        apply: `${UNICODE_EMOJI_PACK_PUA[state.settings.getValue("appearance:unicode_emoji")!] ?? ""}${isRegionalIndicator(emoji.apply as string) ? UNICODE_ZWNJ : ""}${emoji.apply as string}`,
        url: unicodeEmojiUrl(
          state.settings.getValue("appearance:unicode_emoji"),
          emoji.apply as string,
        ),
      })),
      (searchSpace()?.emojis ?? client().emojis.toList()).map((emoji) => ({
        type: "emoji",
        label: `:${emoji.name}:`,
        apply: `:${emoji.id}: `,
        url: emoji.url,
        id: emoji.id,
      })),
    );
  });

  const users = createMemo(() =>
    (
      searchSpace()?.members ??
      searchSpace()?.users ??
      client().users.toList()
    ).map((entry) => {
      // avoiding using `instanceof`, presumed slow
      const user = ((entry as { user: User })?.user ?? entry) as User;

      // Only hit the store once to reduce watchers.
      // If you need to access anything on the member more than once define a const here.
      const displayName = entry.displayName;
      const userName = user.username;
      const id = entry.id;

      return {
        type: "user",
        label: ("@" + displayName).normalize("NFKC"),
        displayLabel: displayName,
        detail:
          displayName !== userName
            ? `${userName}#${user.discriminator}`
            : undefined,
        apply: `<@${typeof id === "string" ? id : id.user}> `,
        url: entry.animatedAvatarURL,
      };
    }),
  );

  const roles = createMemo(() => {
    return (
      searchSpace()?.roles?.map(
        (entry) =>
          ({
            type: "role",
            label: ("%" + entry.name).normalize("NFKC"),
            displayLabel: entry.name,
            apply: `<%${entry.id}> `,
            colour: entry.colour,
          }) as Completion,
      ) ?? []
    );
  });

  // e7: slash commands offered by bots in this conversation ("/" at message start)
  const commands = createMemo(() =>
    (searchSpace()?.commands ?? []).map(
      (entry) =>
        ({
          type: "command",
          label: "/" + entry.name,
          displayLabel: "/" + entry.name,
          detail: entry.description,
          apply: "/" + entry.name + " ",
        }) as Completion,
    ),
  );
  const channels = createMemo(() =>
    (searchSpace()?.channels ?? client().channels.toList()).map(
      (entry) =>
        ({
          type: "channel",
          label: ("#" + entry.name).normalize("NFKC"),
          displayLabel: "#" + entry.name,
          apply: `<#${entry.id}> `,
        }) as Completion,
    ),
  );

  // eslint-disable-next-line solid/reactivity
  return (context: CompletionContext) => {
    if (isInCodeBlock(context.state, context.pos, context.pos)) {
      return null;
    }

    // e7: after a command, complete its choice arguments: "/node st" -> "status".
    const before = context.state.sliceDoc(0, context.pos);
    if (before.startsWith("/")) {
      const parts = before.slice(1).split(/\s+/);
      const command = (searchSpace()?.commands ?? []).find(
        (entry) => entry.name === parts[0],
      );
      if (command && parts.length >= 2) {
        const current = parts[parts.length - 1];
        const option = command.options?.[parts.length - 2];
        if (option?.choices?.length) {
          return {
            from: context.pos - current.length,
            options: option.choices.map(
              (choice) =>
                ({
                  type: "command-arg",
                  label: choice,
                  detail: option.description,
                  apply: choice,
                }) as Completion,
            ),
            validFor: /\S*/u,
          } as CompletionResult;
        }
        return null;
      }
    }

    const token = context.matchBefore(RE_match);
    if (!token) return null;
    const normalizedText = token.text.normalize("NFKC");

    // e7: "/" completes slash commands, but only at the very start of a message.
    if (normalizedText[0] === "/") {
      const options = commands();
      if (token.from !== 0 || options.length === 0) return null;
      return {
        from: token.from,
        options,
        validFor: RE_commandValidFor,
      } as CompletionResult;
    }

    if (token.text.length <= 2) return null;
    switch (normalizedText[0]) {
      case ":":
        return {
          from: token.from,
          options: emoji(),
          validFor: RE_emojiValidFor,
        } as CompletionResult;
      case "@":
        return {
          from: token.from,
          options: users(),
          validFor: RE_mentionValidFor,
        } as CompletionResult;
      case "%":
        return {
          from: token.from,
          options: roles(),
          validFor: RE_roleValidFor,
        } as CompletionResult;
      case "#":
        return {
          from: token.from,
          options: channels(),
          validFor: RE_channelValidFor,
        } as CompletionResult;
      default:
        return null;
    }
  };
}
