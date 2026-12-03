import { canUseArea, docCategoryArea, type OpsArea, type Permission } from "./rbac";

/**
 * Pages that show several operations areas at once (dashboard, document studio) load everything for the
 * company and then drop what the viewer's role may not see. Server-side, before anything reaches the browser.
 */
export function areaFilter(perms: ReadonlySet<Permission>) {
  const can = (area: OpsArea) => canUseArea(perms, area, "read");
  return {
    can,
    /** The list when the area is open to this role, otherwise an empty list. */
    only<T>(area: OpsArea, rows: T[]): T[] {
      return can(area) ? rows : [];
    },
    documents<T extends { category: string }>(rows: T[]): T[] {
      return rows.filter((d) => can(docCategoryArea(d.category)));
    },
  };
}
