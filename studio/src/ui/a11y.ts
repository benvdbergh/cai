/** Build the accessible name of a state button. The name joins the action and the title. */
export function buttonName(actionLabel: string, title: string): string {
  return `${actionLabel.trim()}: ${title.trim()}`;
}

/** Return the live-region role for a loading state. */
export function statusRole(): "status" {
  return "status";
}
