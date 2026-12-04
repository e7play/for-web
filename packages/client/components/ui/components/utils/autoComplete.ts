import {
  Channel,
  Client,
  Emoji,
  Message,
  Server,
  ServerMember,
  ServerRole,
  User,
} from "@stoat/lib";
import { Accessor, createMemo } from "solid-js";

/**
 * e7: a slash command offered by a bot in this conversation.
 */
export interface SlashCommand {
  id: string;
  name: string;
  description: string;
  options?: {
    name: string;
    description?: string;
    type: string;
    required?: boolean;
    choices?: string[];
  }[];
}

export interface AutoCompleteSearchSpace {
  users?: User[];
  members?: ServerMember[];
  channels?: Channel[];
  roles?: ServerRole[];
  emojis?: Emoji[];
  commands?: SlashCommand[];
}

function generateSearchSpaceFrom(
  object: Client | Server | Channel | Message,
  client: Client,
): AutoCompleteSearchSpace {
  if (object instanceof Message) {
    if (object.channel) return generateSearchSpaceFrom(object.channel, client);
  } else if (object instanceof Channel) {
    if (object.server) {
      return {
        ...generateSearchSpaceFrom(object.server, client),
        // without the permission only this server's emoji can be used
        emojis: object.havePermission("UseExternalEmojis")
          ? undefined
          : object.server.emojis,
      };
    }
    if (object.type === "Group" || object.type === "DirectMessage") {
      return {
        users: object.recipients,
      };
    }
  } else if (object instanceof Server) {
    return {
      members: client.serverMembers.filter(
        (member) => member.id.server === object.id,
      ),
      channels: object.channels,
      roles: [...object.roles.values()],
    };
  }

  return {};
}

export function useSearchSpace(
  object: Accessor<Client | Server | Channel | Message>,
  client: Accessor<Client>,
): Accessor<AutoCompleteSearchSpace> {
  const memoised = createMemo(() =>
    generateSearchSpaceFrom(object(), client()),
  );

  return memoised;
}
