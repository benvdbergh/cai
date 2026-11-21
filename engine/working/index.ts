// The working layer (FEAT-012): remember, resolution, promotion candidates, promotion and merge.
export {
  type Classify,
  type MapRelation,
  mergeWorking,
  parseRememberRequest,
  promote,
  type PromoteRequest,
  type PromoteResult,
  type PromotionCandidate,
  promotionCandidates,
  rejectPromotion,
  remember,
  type RememberOptions,
  type RememberRelation,
  type RememberRequest,
  type RememberResult,
  WorkingError,
} from "./memory.ts";
