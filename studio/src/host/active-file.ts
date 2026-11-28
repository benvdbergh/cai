import * as vscode from "vscode";

/** The active file, or undefined when the editor has no file path. */
export function activeEditorPath(): string | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.uri.scheme !== "file") return undefined;
  return editor.document.uri.fsPath;
}
