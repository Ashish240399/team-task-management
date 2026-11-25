import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ItemRow } from "@/server/queries";
import { buildTree } from "./tree";
import { ProjectTimeline } from "./project-timeline";

vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem: vi.fn() }) }));

it("keeps pending root proposals out of committed bars and the timeline range", () => {
  const approved = { id: "approved", parentId: null, title: "Approved task", status: "todo", isProposed: false, estimateHours: 4, loggedMin: 0, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" } as ItemRow;
  const pending = { ...approved, id: "pending", title: "Pending task", isProposed: true, plannedStartDate: "2027-03-01", plannedFinishDate: "2027-03-02" };
  const props = { plan: {}, today: "2026-11-30", startDate: "2026-11-30", deadline: "2026-12-04", memberName: () => "Developer" };
  const { container, rerender } = render(<ProjectTimeline {...props} tree={buildTree([approved])} />);
  const committedWidth = container.querySelector(".overflow-x-auto > div")!.getAttribute("style");

  rerender(<ProjectTimeline {...props} tree={buildTree([approved, pending])} />);

  expect(screen.getByRole("button", { name: /Approved task/ })).toBeInTheDocument();
  expect(screen.queryByText("Pending task")).not.toBeInTheDocument();
  expect(container.querySelectorAll('[title^="Planned development:"]')).toHaveLength(1);
  expect(container.querySelector(".overflow-x-auto > div")).toHaveAttribute("style", committedWidth!);
});
