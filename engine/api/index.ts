// The API contract (FEAT-016): operations, schemas, error codes and the caid client.
export { ApiError, CLIENT_ERROR_CODES, type ClientErrorCode, ERROR_STATUS, type ErrorBody, type ErrorCode, toApiError } from "./errors.ts";
export { type NodeView, nodeView, type NodeViewOptions } from "./node.ts";
export {
  ACTOR_HEADER,
  API_VERSION,
  fillPath,
  isWrite,
  matchPath,
  type Method,
  NODE,
  type Operation,
  operation,
  OPERATIONS,
  PROFILE_HEADER,
  QUERY_TOOLS,
  type QueryTool,
  toolInputSchema,
  type ToolSpec,
  VERSION_HEADER,
} from "./operations.ts";
export { type JsonSchema, type JsonType, type SchemaIssue, validate } from "./schema.ts";
export { CaidClient, ClientError, type ClientOptions, cliMain, findWorkspace, readSession, type Reply, replyError, type ServeLaunch, type Session, startDetachedCaid } from "./client.ts";
