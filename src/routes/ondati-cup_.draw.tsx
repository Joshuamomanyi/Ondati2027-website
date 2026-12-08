import { createFileRoute } from "@tanstack/react-router";
import { UniversalTournamentDraw } from "@/components/campaign/UniversalTournamentDraw";

export const Route = createFileRoute("/ondati-cup_/draw")({
  head: () => ({
    meta: [
      { title: "Official Tournament Draw Room — Ondati Cup" },
      {
        name: "description",
        content:
          "Configure teams, seed pots, zones, and group rules in the Universal Tournament Draw Room.",
      },
    ],
  }),
  component: UniversalTournamentDraw,
});
