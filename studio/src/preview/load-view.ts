import type { ComponentType } from "react";
import { isViewId } from "../catalog.ts";

export interface ViewModule {
  default?: ComponentType;
  View?: ComponentType;
}

export function viewComponent(mod: ViewModule): ComponentType | undefined {
  return mod.default ?? mod.View;
}

export function loadView(viewId: string): Promise<ViewModule> {
  if (!isViewId(viewId)) {
    return Promise.reject(new Error("Unknown view."));
  }
  return import(/* @vite-ignore */ `../views/${viewId}/View.tsx`);
}
