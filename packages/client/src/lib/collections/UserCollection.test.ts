import { describe, expect, test } from "vitest";

import type { Client } from "../Client.js";
import { UserCollection } from "./UserCollection.js";

const SYSTEM_ID = "0".repeat(26);

describe("UserCollection system account", () => {
  test("pre-seeded system placeholder is partial and gets replaced by server data", () => {
    const users = new UserCollection({ options: { partials: false } } as unknown as Client);
    const placeholder = users.get(SYSTEM_ID);

    expect(placeholder).toBeDefined();
    expect(users.isPartial(SYSTEM_ID)).toBe(true);
    expect(placeholder!.username).not.toBe("Revolt");

    const hydrated = users.getOrCreate(SYSTEM_ID, {
      _id: SYSTEM_ID,
      username: "systembot",
      discriminator: "0001",
      display_name: "e7 管家",
      badges: 2048,
      bot: { owner: SYSTEM_ID },
      online: true,
      relationship: "Friend",
    });

    expect(hydrated).toBe(placeholder);
    expect(users.isPartial(SYSTEM_ID)).toBe(false);
    expect(hydrated.username).toBe("systembot");
    expect(hydrated.displayName).toBe("e7 管家");
    expect(hydrated.bot?.owner).toBe(SYSTEM_ID);
    expect(hydrated.relationship).toBe("Friend");
  });
});
