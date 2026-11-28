import { calendarTools, gmailTools } from "./google";
import { documentTools, memoryTools } from "./memory";
import { githubTools, notionTools, vercelTools } from "./external";
import { ToolRegistry } from "./registry";

export const registry = new ToolRegistry().register(
  ...memoryTools,
  ...documentTools,
  ...gmailTools,
  ...calendarTools,
  ...notionTools,
  ...githubTools,
  ...vercelTools
);

export const TOOL_GROUPS = ["memory", "documents", "gmail", "calendar", "notion", "github", "vercel"] as const;
