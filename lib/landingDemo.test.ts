// lib/landingDemo.test.ts – Tests deterministic interactive landing simulation

import { describe, expect, it } from "vitest";
import { runLandingSimulation } from "./landingDemo";

describe("runLandingSimulation", () => {
  it("keeps low-impact task as Schedule Later when week has spare capacity", () => {
    const sim = runLandingSimulation(20, false);
    expect(sim.totalHours).toBe(16);
    expect(sim.overloaded).toBe(false);
    expect(sim.skipCount).toBe(0);
    const club = sim.items.find((i) => i.task.id === "landing-club");
    expect(club?.result.category).toBe("later");
  });

  it("flips low-impact task to Safe to Skip when weekly capacity drops below total load", () => {
    const sim = runLandingSimulation(14, false);
    expect(sim.overloaded).toBe(true);
    expect(sim.skipCount).toBe(1);
    const club = sim.items.find((i) => i.task.id === "landing-club");
    expect(club?.result.category).toBe("skip");
  });

  it("adds sudden deadline load and triggers overload at 18h", () => {
    const sim = runLandingSimulation(18, true);
    expect(sim.totalHours).toBe(20);
    expect(sim.overloaded).toBe(true);
    const urgentLab = sim.items.find((i) => i.task.id === "landing-surprise");
    expect(urgentLab?.result.category).toBe("must");
  });
});
