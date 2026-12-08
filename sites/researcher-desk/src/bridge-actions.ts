import { deskStore } from "./data";

interface ActionRegistry {
  register(def: Record<string, unknown>): void;
}

export function registerActions(actions: ActionRegistry): void {
  actions.register({
    name: "get_workspace_state",
    description:
      "Read LabCommons Researcher Desk's public federation metadata, experiment presets, and linked peer origins. Excludes all browser-local sly_data. Public read-only bridge action.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => deskStore.getPublicWorkspaceState(),
  });
}
