import { COMMANDS, type ViewId } from "../catalog.ts";

export function commandView(command: string): ViewId | undefined {
  if (command === COMMANDS.runCheck) {
    return "health";
  }
  if (command === COMMANDS.switchWorkspace) {
    return "workspace";
  }
  if (command === COMMANDS.openDomain) {
    return "domains";
  }
  return undefined;
}
