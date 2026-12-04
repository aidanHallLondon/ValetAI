export type SettingsTab =
  | "status"
  | "about-me"
  | "gatherer"
  | "classifier"
  | "algorithm"
  | "tags"
  | "db"
  | "queue"
  | "ai-server"
  | "ai-models"
  | "ai-usage"
  | "ai-connection"
  | "ai-status"
  | "ai-prompts"
  | "ai-agent-scout"
  | "ai-agent-analyst"
  | "ai-agent-clusterer"
  | "ai-agent-curator"
  | "ai-agent-assistant"
  | "ai-agent-auditor"
  | "ai-agent-librarian"
  | "ai-rag"
  | "storybook";

export interface SettingsBreadcrumb {
  section: string;
  title: string;
}

export function getSettingsBreadcrumb(tab: SettingsTab): SettingsBreadcrumb {
  switch (tab) {
    case "status":
      return { section: "System", title: "Status" };
    case "about-me":
    case "algorithm":
    case "tags":
      return { section: "Curation", title: "My Algorithm" };
    case "gatherer":
      return { section: "Curation", title: "Subscriptions" };
    case "classifier":
      return { section: "Curation", title: "Classifier" };
    case "db":
      return { section: "Library", title: "Items" };
    case "queue":
      return { section: "Library", title: "Queue" };
    case "ai-server":
    case "ai-connection":
    case "ai-models":
      return { section: "Thinking", title: "Models & Server" };
    case "ai-rag":
      return { section: "Thinking", title: "Tools" };
    case "ai-agent-scout":
      return { section: "Thinking › Agents", title: "Scout" };
    case "ai-agent-analyst":
    case "ai-prompts":
      return { section: "Thinking › Agents", title: "Reader" };
    case "ai-agent-clusterer":
      return { section: "Thinking › Agents", title: "Organiser" };
    case "ai-agent-curator":
      return { section: "Thinking › Agents", title: "Curator" };
    case "ai-agent-assistant":
      return { section: "Thinking › Agents", title: "Assistant" };
    case "ai-agent-auditor":
      return { section: "Thinking › Agents", title: "Supervisor" };
    case "ai-agent-librarian":
      return { section: "Thinking › Agents", title: "Librarian" };
    case "ai-status":
      return { section: "Thinking", title: "Activity" };
    case "ai-usage":
      return { section: "Thinking", title: "Usage" };
    case "storybook":
      return { section: "System", title: "Design System" };
    default:
      return { section: "Settings", title: "Configuration" };
  }
}

