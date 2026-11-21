import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RequestFields, istLocalToIso, isoToIstLocal } from "./request-fields";

describe("IST date-time helpers", () => {
  it("round-trips a local IST time", () => {
    expect(istLocalToIso("2026-11-21T14:05")).toBe("2026-11-21T08:35:00.000Z");
    expect(isoToIstLocal("2026-11-21T08:35:00.000Z")).toBe("2026-11-21T14:05");
  });
});

describe("RequestFields", () => {
  const value = { origin: "late_stakeholder" as const, requestedBy: "Rahul", requestedAt: "2026-11-21T08:35:00.000Z" };

  it("offers the three types", () => {
    render(<RequestFields value={value} onChange={vi.fn()} suggestions={[]} adminName="Team Lead" />);
    expect(screen.getByLabelText("Original (PRD)")).toBeInTheDocument();
    expect(screen.getByLabelText("Late — stakeholder")).toBeInTheDocument();
    expect(screen.getByLabelText("Late — missed by me")).toBeInTheDocument();
  });

  it("reports a typed requester name", async () => {
    const onChange = vi.fn();
    render(<RequestFields value={{ ...value, requestedBy: "" }} onChange={onChange} suggestions={["Rahul", "Priya"]} adminName="Team Lead" />);
    await userEvent.type(screen.getByLabelText("Requested by"), "P");
    expect(onChange).toHaveBeenLastCalledWith({ ...value, requestedBy: "P" });
  });

  it("tags 'missed by me' to yourself", async () => {
    const onChange = vi.fn();
    render(<RequestFields value={value} onChange={onChange} suggestions={[]} adminName="Team Lead" />);
    await userEvent.click(screen.getByLabelText("Late — missed by me"));
    expect(onChange).toHaveBeenLastCalledWith({ ...value, origin: "late_missed", requestedBy: "Team Lead" });
  });

  it("converts the picked IST time and blocks future dates", () => {
    const onChange = vi.fn();
    render(<RequestFields value={value} onChange={onChange} suggestions={[]} adminName="Team Lead" />);
    const input = screen.getByLabelText("Requested on");
    expect(input).toHaveAttribute("max");
    fireEvent.change(input, { target: { value: "2026-11-20T09:00" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...value, requestedAt: "2026-11-20T03:30:00.000Z" });
  });

  it("can hide the type choice (projects)", () => {
    render(<RequestFields value={value} onChange={vi.fn()} suggestions={[]} adminName="Team Lead" showOrigin={false} />);
    expect(screen.queryByLabelText("Original (PRD)")).toBeNull();
  });
});
