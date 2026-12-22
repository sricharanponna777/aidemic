import { describe, expect, it } from "vitest";
import { STUDY_PAGES, studyNeighbours } from "./nav";

describe("study page chain", () => {
  it("walks the Study section in sidebar order", () => {
    expect(STUDY_PAGES.map((page) => page.label)).toEqual([
      "Notes",
      "Podcasts",
      "Flashcards",
      "Daily Review",
      "Flashcard Revision",
      "Topic Browser",
      "Planner",
      "Smart Practice",
      "Blurting",
      "Exam Coach",
      "Mocks",
    ]);
  });

  it("gives a middle page one previous and one next", () => {
    expect(studyNeighbours("/dashboard/flashcards")).toEqual({
      back: [{ href: "/dashboard/podcasts", label: "Podcasts" }],
      next: [{ href: "/dashboard/daily-review", label: "Daily Review" }],
    });
  });

  it("points Notes back to Subjects and round to Mocks", () => {
    expect(studyNeighbours("/dashboard/notes")?.back).toEqual([
      { href: "/dashboard/subjects", label: "Subjects" },
      { href: "/dashboard/mocks", label: "Mocks", loops: true },
    ]);
  });

  it("points Mocks round to Notes", () => {
    expect(studyNeighbours("/dashboard/mocks")?.next).toEqual([
      { href: "/dashboard/notes", label: "Notes", loops: true },
    ]);
  });

  it("has no neighbours for a page outside the chain", () => {
    expect(studyNeighbours("/dashboard/settings")).toBeNull();
  });
});
