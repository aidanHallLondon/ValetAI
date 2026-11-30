import {
  deleteFeedbackItem,
  formatFeedbackPageContext,
  formatTaggedElement,
  getFeedbackCounts,
  getFeedbackItem,
  importLegacyMarkdownFeedback,
  listFeedbackItems,
  reopenFeedbackItem,
  resolveFeedbackItem,
  type FeedbackItem,
} from "../utils/feedbackStore";
import { syncFeedbackSystemSource } from "../utils/systemSources";

function printHelp(): void {
  console.log(`Valet Feedback CLI (SQLite-backed)

Usage:
  npm run feedback                          List open feedback items (oldest first)
  npm run feedback list [open|resolved|all] [--limit N] [--json]
  npm run feedback show <id> [--json]       Show full details and screenshot paths
  npm run feedback resolve <id> <summary>   Mark item resolved and sync Feed source
  npm run feedback reopen <id>              Reopen a resolved item
  npm run feedback delete <id>              Delete item and its saved screenshots
  npm run feedback count [--json]           Show open, resolved, and total counts
  npm run feedback import-markdown          Import legacy docs/feedback.md entries
  npm run feedback help                     Show this help message
`);
}

function formatItemBlock(item: FeedbackItem): string {
  const lines: string[] = [
    `[${item.status.toUpperCase()}] ${item.id} · ${item.category} · ${item.createdAt}`,
  ];
  const ctx = formatFeedbackPageContext(item.pageContext);
  if (ctx) {
    lines.push(`  Context: ${ctx}`);
  }
  if (item.comment) {
    lines.push(`  Comment:`);
    for (const line of item.comment.split(/\r?\n/)) {
      lines.push(`    ${line}`);
    }
  }
  if (item.taggedElements.length > 0) {
    lines.push(`  Tagged Elements:`);
    for (const el of item.taggedElements) {
      lines.push(`    - ${formatTaggedElement(el)}`);
    }
  }
  if (item.images.length > 0) {
    lines.push(`  Screenshots:`);
    for (const img of item.images) {
      lines.push(`    - ${img.localPath} (API: ${img.apiPath})`);
    }
  }
  if (item.resolution) {
    lines.push(`  Resolution: ${item.resolution}`);
  }
  return lines.join("\n");
}

function parseListOptions(restArgs: string[]): {
  status: "open" | "resolved" | "all";
  limit?: number;
  json: boolean;
} {
  let status: "open" | "resolved" | "all" = "open";
  let limit: number | undefined;
  let json = false;

  for (let i = 0; i < restArgs.length; i += 1) {
    const arg = restArgs[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--open" || arg === "open") {
      status = "open";
    } else if (arg === "--resolved" || arg === "resolved") {
      status = "resolved";
    } else if (arg === "--all" || arg === "all") {
      status = "all";
    } else if (arg === "--limit" && restArgs[i + 1]) {
      const parsed = Number.parseInt(restArgs[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = parsed;
      }
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      const parsed = Number.parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = parsed;
      }
    }
  }

  return { status, limit, json };
}

function syncSystemFeedQuietly(): void {
  try {
    syncFeedbackSystemSource({ force: true });
  } catch {
    // Non-fatal if Valet Feedback system source is absent or disabled
  }
}

function main(): void {
  const argv = process.argv.slice(2);
  const firstArg = argv[0];
  const command =
    !firstArg || firstArg.startsWith("--") ? "list" : firstArg.toLowerCase();
  const restArgs = !firstArg || firstArg.startsWith("--") ? argv : argv.slice(1);
  const jsonFlag = argv.includes("--json");

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  if (command === "count") {
    const counts = getFeedbackCounts();
    if (jsonFlag) {
      console.log(JSON.stringify(counts, null, 2));
    } else {
      console.log(
        `open: ${counts.openCount}, resolved: ${counts.resolvedCount}, total: ${counts.totalCount}`
      );
    }
    return;
  }

  if (command === "list" || command === "ls") {
    const opts = parseListOptions(restArgs);
    const items = listFeedbackItems({
      status: opts.status,
      limit: opts.limit,
      order: "asc",
    });
    const counts = getFeedbackCounts();
    if (opts.json) {
      console.log(JSON.stringify({ ...counts, items }, null, 2));
      return;
    }
    console.log(
      `Feedback items (${opts.status}): ${items.length} shown · open: ${counts.openCount}, resolved: ${counts.resolvedCount}`
    );
    if (items.length === 0) {
      return;
    }
    console.log("");
    console.log(items.map(formatItemBlock).join("\n\n"));
    return;
  }

  if (command === "show") {
    const id = restArgs.find((arg) => !arg.startsWith("--"));
    if (!id) {
      console.error("Usage: npm run feedback show <id>");
      process.exitCode = 1;
      return;
    }
    const item = getFeedbackItem(id);
    if (!item) {
      console.error(`Feedback item ${id} not found.`);
      process.exitCode = 1;
      return;
    }
    if (jsonFlag) {
      console.log(JSON.stringify(item, null, 2));
    } else {
      console.log(formatItemBlock(item));
    }
    return;
  }

  if (command === "resolve") {
    const positional: string[] = [];
    let flagResolution = "";
    for (let i = 0; i < restArgs.length; i += 1) {
      const arg = restArgs[i];
      if (arg === "--json") continue;
      if (arg === "--resolution" && restArgs[i + 1]) {
        flagResolution = restArgs[i + 1];
        i += 1;
      } else if (arg.startsWith("--resolution=")) {
        flagResolution = arg.slice("--resolution=".length);
      } else {
        positional.push(arg);
      }
    }

    const id = positional[0];
    const resolution = (flagResolution || positional.slice(1).join(" ")).trim();
    if (!id || !resolution) {
      console.error('Usage: npm run feedback resolve <id> "<resolution summary>"');
      process.exitCode = 1;
      return;
    }

    const updated = resolveFeedbackItem(id, resolution);
    if (!updated) {
      console.error(`Feedback item ${id} not found.`);
      process.exitCode = 1;
      return;
    }
    syncSystemFeedQuietly();
    const counts = getFeedbackCounts();

    if (jsonFlag) {
      console.log(JSON.stringify({ success: true, item: updated, ...counts }, null, 2));
    } else {
      console.log(`Resolved ${updated.id}. Open remaining: ${counts.openCount}`);
    }
    return;
  }

  if (command === "reopen") {
    const id = restArgs.find((arg) => !arg.startsWith("--"));
    if (!id) {
      console.error("Usage: npm run feedback reopen <id>");
      process.exitCode = 1;
      return;
    }
    const updated = reopenFeedbackItem(id);
    if (!updated) {
      console.error(`Feedback item ${id} not found.`);
      process.exitCode = 1;
      return;
    }
    syncSystemFeedQuietly();
    const counts = getFeedbackCounts();

    if (jsonFlag) {
      console.log(JSON.stringify({ success: true, item: updated, ...counts }, null, 2));
    } else {
      console.log(`Reopened ${updated.id}. Open total: ${counts.openCount}`);
    }
    return;
  }

  if (command === "delete" || command === "rm") {
    const id = restArgs.find((arg) => !arg.startsWith("--"));
    if (!id) {
      console.error("Usage: npm run feedback delete <id>");
      process.exitCode = 1;
      return;
    }
    const deleted = deleteFeedbackItem(id);
    if (!deleted) {
      console.error(`Feedback item ${id} not found.`);
      process.exitCode = 1;
      return;
    }
    syncSystemFeedQuietly();
    const counts = getFeedbackCounts();

    if (jsonFlag) {
      console.log(JSON.stringify({ success: true, id, ...counts }, null, 2));
    } else {
      console.log(`Deleted ${id}. Open remaining: ${counts.openCount}`);
    }
    return;
  }

  if (command === "import-markdown") {
    const result = importLegacyMarkdownFeedback();
    syncSystemFeedQuietly();
    const counts = getFeedbackCounts();
    if (jsonFlag) {
      console.log(JSON.stringify({ ...result, ...counts }, null, 2));
    } else {
      console.log(
        `Imported ${result.imported} items (${result.skipped} already existed), copied ${result.copiedImages} screenshots. Totals: open=${counts.openCount}, resolved=${counts.resolvedCount}, total=${counts.totalCount}`
      );
    }
    return;
  }

  console.error(`Unknown feedback command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main();
