import {
  BarChart3,
  BookOpen,
  Brain,
  CalendarDays,
  ClipboardList,
  Compass,
  Gauge,
  GraduationCap,
  Headphones,
  Layers,
  LayoutDashboard,
  ListChecks,
  PenLine,
  Settings,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  // GAMIFICATION PAUSED: Trophy,
  Users,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
};

export type NavGroup = {
  label: string | null;
  /** Sidebar heading this group sits under. Consecutive groups sharing one
   *  are drawn under a single heading. */
  section?: string;
  items: NavItem[];
};

export const STUDENT_NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    section: "Workspace",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { href: "/dashboard/subjects", label: "Subjects", icon: GraduationCap },
      { href: "/dashboard/assignments", label: "Assignments", icon: ClipboardList },
      // GAMIFICATION PAUSED: { href: "/dashboard/progress", label: "Progress", icon: Trophy },
    ],
  },
  {
    label: "Learn",
    section: "Study",
    items: [
      { href: "/dashboard/notes", label: "Notes", icon: BookOpen },
      { href: "/dashboard/podcasts", label: "Podcasts", icon: Headphones },
      { href: "/dashboard/flashcards", label: "Flashcards", icon: Layers },
    ],
  },
  {
    label: "Review",
    section: "Study",
    items: [
      { href: "/dashboard/daily-review", label: "Daily Review", icon: ListChecks },
      { href: "/dashboard/study-sessions", label: "Flashcard Revision", icon: Brain },
      { href: "/dashboard/confidence", label: "Topic Browser", icon: Gauge },
      { href: "/dashboard/planner", label: "Planner", icon: CalendarDays },
    ],
  },
  {
    label: "Practice",
    section: "Study",
    items: [
      { href: "/dashboard/ai-questions", label: "Smart Practice", icon: Target },
      { href: "/dashboard/blurt", label: "Blurting", icon: PenLine },
    ],
  },
  {
    label: "Improve",
    section: "Study",
    items: [
      { href: "/dashboard/exam-coach", label: "Exam Coach", icon: Compass },
    ],
  },
  {
    label: "Mocks",
    section: "Study",
    items: [
      { href: "/dashboard/mocks", label: "", icon: Timer },
    ],
  },
  {
    label: null,
    section: "Configuration",
    items: [
      { href: "/dashboard/classes", label: "My Classes", icon: Users },
      { href: "/dashboard/family", label: "Link Parent", icon: UserPlus },
      { href: "/dashboard/settings", label: "Settings", icon: Settings },
    ],
  },
];

export type StudyLink = {
  href: string;
  label: string;
  /** Goes round from one end of the chain to the other. */
  loops?: boolean;
};

/** The Study section's pages in sidebar order. Each one's previous and next
 *  buttons (`PageLinks`) walk this list. */
export const STUDY_PAGES: StudyLink[] = STUDENT_NAV_GROUPS.filter((group) => group.section === "Study").flatMap(
  (group) => group.items.map((item) => ({ href: item.href, label: item.label || group.label || "" })),
);

/** Where a study page's previous and next buttons go. The first page also
 *  points back to Subjects, where studying starts, and the two ends of the
 *  chain point round to each other. */
export function studyNeighbours(href: string): { back: StudyLink[]; next: StudyLink[] } | null {
  const index = STUDY_PAGES.findIndex((page) => page.href === href);
  if (index < 0) return null;
  const last = STUDY_PAGES.length - 1;
  return {
    back:
      index === 0
        ? [{ href: "/dashboard/subjects", label: "Subjects" }, { ...STUDY_PAGES[last], loops: true }]
        : [STUDY_PAGES[index - 1]],
    next: index === last ? [{ ...STUDY_PAGES[0], loops: true }] : [STUDY_PAGES[index + 1]],
  };
}

export const GROUP_ICONS: Record<string, LucideIcon> = {
  Learn: BookOpen,
  Review: ListChecks,
  Practice: Target,
  Mocks: Timer,
  Improve: Compass,
};

export const TEACHER_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/teacher", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/teacher/classes", label: "Classes", icon: Users },
  { href: "/dashboard/teacher/assignments", label: "Assignments", icon: ClipboardList },
  { href: "/dashboard/teacher/reports", label: "Reports", icon: BarChart3 },
  { href: "/dashboard/teacher/ai-insights", label: "AI Insights", icon: Sparkles },
  { href: "/dashboard/teacher/question-bank", label: "Question Bank", icon: Layers },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

/** The school admin console. Its own top-level URL and shell (src/app/admin),
 *  outside /dashboard: a school admin account is not a teacher and never sees
 *  the dashboard. */
export const SCHOOL_ADMIN_PREFIX = "/admin";

export const PARENT_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/parent", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/parent/progress", label: "Progress", icon: TrendingUp },
  { href: "/dashboard/parent/subjects", label: "Subjects", icon: BookOpen },
  { href: "/dashboard/parent/activity", label: "Activity", icon: CalendarDays },
  { href: "/dashboard/parent/assignments", label: "Assignments", icon: ClipboardList },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

/** Routes only a student may open. Teachers and parents are redirected away
 *  from these in the proxy; every other `/dashboard/*` route is either shared
 *  or already gated by its own prefix check. */
export const STUDENT_ONLY_PREFIXES = [
  "/dashboard/subjects",
  "/dashboard/assignments",
  "/dashboard/progress",
  "/dashboard/notes",
  "/dashboard/podcasts",
  "/dashboard/flashcards",
  "/dashboard/daily-review",
  "/dashboard/study-sessions",
  "/dashboard/confidence",
  "/dashboard/planner",
  "/dashboard/ai-questions",
  "/dashboard/mocks",
  "/dashboard/blurt",
  "/dashboard/exam-coach",
  "/dashboard/classes",
  "/dashboard/family",
];

export function isActiveRoute(item: { href: string; exact?: boolean }, pathname: string) {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Longest-href match for `pathname` across `groups`. Used by the section
 *  breadcrumb to highlight the active group and by the parent layout to title
 *  the page from its nav entry. */
export function findNavItem(
  pathname: string,
  groups: NavGroup[] = STUDENT_NAV_GROUPS,
): { group: NavGroup; item: NavItem } | null {
  let best: { group: NavGroup; item: NavItem } | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      if (!isActiveRoute(item, pathname)) continue;
      if (!best || item.href.length > best.item.href.length) best = { group, item };
    }
  }
  return best;
}
