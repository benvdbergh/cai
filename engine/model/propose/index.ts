export { applyProposal, type ApplyResult, migrateTypedSchema, type SchemaPlanBody } from "./apply.ts";
export {
  type AffectedNodes,
  type ExplicitRelation,
  type HeldChange,
  type ModelProposal,
  parseProposalRequest,
  PROPOSAL_ORDER,
  proposeFromContent,
  ProposalError,
  type ProposalRequest,
  type ProposedDomain,
  type ProposedExpectation,
  type ProposedRelation,
  type ProposedType,
  readModelVersion,
  type RetypeRequest,
  SEVERAL,
} from "./propose.ts";
