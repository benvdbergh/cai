// Status item for caid reachability and the hosted-provider indicator (FEAT-046, FEAT-048).
import * as vscode from "vscode";
import { bindHost, registerDiagnostics, type HostReport } from "./diagnostics.ts";
import { SERVICE_COMMAND } from "./lifecycle-core.ts";

const bars = new WeakSet<import("vscode").ExtensionContext>();

/** Register the CAI status item and the Problems panel diagnostics. */
export function registerStatusBar(context: import("vscode").ExtensionContext): void {
  if (bars.has(context)) return;
  bars.add(context);
  const item = vscode.window.createStatusBarItem("cai.status", vscode.StatusBarAlignment.Left, 100);
  item.name = "CAI";
  item.command = SERVICE_COMMAND;
  context.subscriptions.push(item);
  item.show();
  registerDiagnostics(context);
  bindHost(context, (report) => applyStatus(item, report));
}

function applyStatus(item: vscode.StatusBarItem, report: HostReport): void {
  item.text = report.text;
  item.tooltip = report.tooltip;
  item.accessibilityInformation = { label: report.text };
}
