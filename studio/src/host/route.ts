/** Panel key and command arguments for one Studio view. */

/** Two domain ids are two tabs. The same domain id reuses its tab. */
export function studioPanelKey(viewId: string, domainId?: string): string {
  if (viewId === "domains" && domainId !== undefined && domainId !== "") return `domains:${domainId}`;
  return viewId;
}

/** Domain entries pass the domain id and the tab title. Other entries pass the view id only. */
export function openViewArguments(viewId: string, entryId?: string, label?: string): string[] {
  if (viewId === "domains" && entryId !== undefined && entryId !== "") {
    if (label !== undefined && label !== "") return [viewId, entryId, label];
    return [viewId, entryId];
  }
  return [viewId];
}
