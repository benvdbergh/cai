/** Default fixture state for the Studio sidebar when caid is offline or routes are absent. */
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

export function defaultWorkspace(): SidebarWorkspace {
  return {
    name: "payments-platform",
    path: "~/work/payments-platform",
    branch: "main",
  };
}

export function defaultDomains(): SidebarDomain[] {
  return domainFixtureBundle().domains.map((domain) => ({
    id: domain.id,
    title: domain.title,
  }));
}

export function defaultViewpoints(): SidebarViewpoint[] {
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

export function defaultBadges(): SidebarBadges {
  return {
    ingest: FIXTURE_FILES.length,
    review: FIXTURE_REVIEW_ITEMS.length,
    notifications: FIXTURE_NOTIFICATIONS.length,
    workingMemory: FIXTURE_WORKING_ITEMS.length,
    frontMatter: frontMatterFixture.problems.length,
    health: overallScore(healthFixture.checks),
  };
}

export function defaultSidebarState(): SidebarState {
  return {
    workspace: defaultWorkspace(),
    domains: defaultDomains(),
    viewpoints: defaultViewpoints(),
    badges: defaultBadges(),
  };
}
