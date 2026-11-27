import type { ReactElement, ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState } from "../states.tsx";

/** Show a loading, error, or empty state. Otherwise show the children. */
export function ViewFrame(props: {
  status: "loading" | "ready" | "error";
  loading: string;
  errorTitle?: string;
  errorDetail?: string;
  onRetry?: () => void;
  empty?: boolean;
  emptyTitle?: string;
  emptyDetail?: string;
  children?: ReactNode;
}): ReactElement {
  if (props.status === "loading") return <LoadingState label={props.loading} />;
  if (props.status === "error") {
    return (
      <ErrorState
        title={props.errorTitle ?? ""}
        detail={props.errorDetail ?? ""}
        onRetry={props.onRetry}
      />
    );
  }
  if (props.empty) return <EmptyState title={props.emptyTitle ?? ""} detail={props.emptyDetail ?? ""} />;
  return <>{props.children}</>;
}
