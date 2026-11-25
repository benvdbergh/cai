// Inbox classification (FEAT-029).
export {
  type Classification,
  type ClassifyFile,
  DEFAULT_WATCH_FOLDERS,
  type InboxFile,
  type InboxItem,
  type InboxRequest,
  InboxError,
  listInbox,
  type PasteRequest,
  pasteInbox,
  resolveWatchFolders,
  watchFoldersFrom,
} from "./inbox.ts";
