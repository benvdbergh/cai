// The built-in health checks (01 · Keep quality visible: health checks), one file each, in the
// order the Studio lists them: coverage and placement, validity, model quality, freshness and
// duplicates. The runner is engine/health/ (FEAT-050).
import type { HealthCheckDef } from "../engine/health/types.ts";
import { cardinalityConflicts } from "./cardinality-conflicts.ts";
import { danglingReferences } from "./dangling-references.ts";
import { domainPlacement } from "./domain-placement.ts";
import { duplicateDetection } from "./duplicate-detection.ts";
import { edgesMissingEvidence } from "./edges-missing-evidence.ts";
import { expectations } from "./expectations.ts";
import { frontMatterValidity } from "./front-matter-validity.ts";
import { hierarchyDrift } from "./hierarchy-drift.ts";
import { inboxAge } from "./inbox-age.ts";
import { lowConfidenceEdges } from "./low-confidence-edges.ts";
import { noteCoverage } from "./note-coverage.ts";
import { orphanNodes } from "./orphan-nodes.ts";
import { projectionInSync } from "./projection-in-sync.ts";
import { promotionBacklog } from "./promotion-backlog.ts";
import { questionReadiness } from "./question-readiness.ts";
import { sourceFreshness } from "./source-freshness.ts";
import { sourceLinkIntegrity } from "./source-link-integrity.ts";
import { staleness } from "./staleness.ts";
import { unmappedRelations } from "./unmapped-relations.ts";
import { viewpointValidity } from "./viewpoint-validity.ts";
import { workingDuplicates } from "./working-duplicates.ts";

export const BUILTIN_CHECKS: readonly HealthCheckDef[] = [
  // Coverage and placement
  noteCoverage,
  domainPlacement,
  hierarchyDrift,
  inboxAge,
  // Validity
  frontMatterValidity,
  danglingReferences,
  cardinalityConflicts,
  viewpointValidity,
  projectionInSync,
  // Model quality
  expectations,
  questionReadiness,
  orphanNodes,
  edgesMissingEvidence,
  unmappedRelations,
  lowConfidenceEdges,
  // Freshness and duplicates
  staleness,
  sourceFreshness,
  sourceLinkIntegrity,
  duplicateDetection,
  workingDuplicates,
  promotionBacklog,
];
