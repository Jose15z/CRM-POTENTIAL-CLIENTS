import { describe, expect, it } from "vitest";
import { scoreCompany, tierOf } from "@/lib/scoring/score";

const base = { websiteStatus: "unknown", contacts: [], signals: [] };

describe("scoreCompany", () => {
  it("gives zero for missing data instead of a high default", () => {
    const s = scoreCompany(base);
    expect(s.total).toBe(0);
    expect(s.confidence).toBe(0);
  });

  it("rewards verified absence of a website more than an unverified one", () => {
    const a = scoreCompany({ ...base, websiteStatus: "none", websiteAbsenceChecked: true });
    const b = scoreCompany({ ...base, websiteStatus: "none" });
    expect(a.need).toBe(30);
    expect(b.need).toBeLessThan(30);
  });

  it("caps every criterion at its weight and totals 100 max", () => {
    const s = scoreCompany({
      websiteStatus: "none",
      websiteAbsenceChecked: true,
      country: "Estados Unidos",
      industryKey: "clinic",
      rating: 4.9,
      reviewsCount: 900,
      employees: 120,
      contacts: [{ name: "Jane Doe", email: "jane@example.com", emailStatus: "verified", phone: "+1555", linkedin: "https://linkedin.com/in/x" }],
      signals: ["FUNDING_ROUND", "HIRING", "EXPANSION", "RUNS_ADS", "RECENT_REVIEWS"].map((code) => ({ code, kind: "growth" })),
    });
    expect(s.need).toBe(30);
    expect(s.capacity).toBeLessThanOrEqual(25);
    expect(s.sector).toBe(15);
    expect(s.reachability).toBeLessThanOrEqual(15);
    expect(s.timing).toBe(15);
    expect(s.total).toBeLessThanOrEqual(100);
    expect(tierOf(s.total).key).toBe("max");
  });

  it("explains every criterion", () => {
    const s = scoreCompany({ ...base, websiteStatus: "poor", auditIssues: [{ severity: "high" }, { severity: "medium" }], country: "Colombia" });
    expect(s.reasons).toHaveLength(5);
    expect(s.need).toBe(18 + 4 + 2);
    expect(s.reasons[1].why).toMatch(/Colombia/);
  });

  it("does not count an invalid email as reachable", () => {
    const s = scoreCompany({ ...base, contacts: [{ email: "x@example.com", emailStatus: "invalid" }] });
    expect(s.reachability).toBe(0);
  });

  it("tiers match the spec thresholds", () => {
    expect(tierOf(85).key).toBe("max");
    expect(tierOf(84).key).toBe("high");
    expect(tierOf(70).key).toBe("high");
    expect(tierOf(69).key).toBe("potential");
    expect(tierOf(49).key).toBe("low");
  });
});
