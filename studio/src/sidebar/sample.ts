/** Sample side panel state for the browser preview and the tests. The extension starts from model.ts. */
import { fixtureBundle as domainFixtureBundle } from "../views/domains/fixture.ts";
import { fixtureReport as frontMatterFixture } from "../views/front-matter/fixture.ts";
import { healthFixture } from "../views/health/fixture.ts";
import { overallScore } from "../views/health/score.ts";
import { FIXTURE_FILES } from "../views/ingest/fixture.ts";
import { FIXTURE_NOTIFICATIONS } from "../views/notifications/fixture.ts";
import { FIXTURE_ITEMS as FIXTURE_REVIEW_ITEMS } from "../views/review/fixture.ts";
import { fixtureBundle as viewpointFixtureBundle } from "../views/viewpoints/fixture.ts";
import { FIXTURE_ITEMS as FIXTURE_WORKING_ITEMS } from "../views/working-memory/fixture.ts";
import type { SidebarBadges, SidebarDomain, SidebarState, SidebarViewpoint, SidebarWorkspace } from "./types.ts";

export function sampleWorkspace(): SidebarWorkspace {
  return {
    name: "payments-platform",
    path: "~/work/payments-platform",
    branch: "main",
  };
}

export function sampleDomains(): SidebarDomain[] {
  return domainFixtureBundle().domains.map((domain) => ({
    id: domain.id,
    title: domain.title,
  }));
}

export function sampleViewpoints(): SidebarViewpoint[] {
  return viewpointFixtureBundle.viewpoints
    .filter((vp) => vp.origin === "user" || vp.origin === "agent")
    .map((vp) => {
      const tag: SidebarViewpoint["tag"] = vp.draft
        ? "draft"
        : vp.origin === "agent"
          ? "agent"
          : vp.state === "target"
            ? "target"
            : undefined;
      return tag ? { id: vp.id, title: vp.title, tag } : { id: vp.id, title: vp.title };
    });
}

export function sampleBadges(): SidebarBadges {
  return {
    ingest: FIXTURE_FILES.length,
    review: FIXTURE_REVIEW_ITEMS.length,
    notifications: FIXTURE_NOTIFICATIONS.filter((row) => !row.seen).length,
    workingMemory: FIXTURE_WORKING_ITEMS.length,
    frontMatter: frontMatterFixture.problems.length,
    health: overallScore(healthFixture.checks),
  };
}

export function sampleSidebarState(): SidebarState {
  return {
    workspace: sampleWorkspace(),
    domains: sampleDomains(),
    viewpoints: sampleViewpoints(),
    badges: sampleBadges(),
  };
}
