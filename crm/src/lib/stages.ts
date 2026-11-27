/** Kanban stages, in order (pure module: safe to import from client components). */
export const STAGES = [
  "new_lead",
  "researched",
  "qualified",
  "contact_identified",
  "proposal_ready",
  "contacted",
  "follow_up",
  "meeting_scheduled",
  "negotiation",
  "won",
  "lost",
] as const;
export type Stage = (typeof STAGES)[number];
