import type { database } from "./db";
// Change one dated occurrence and all of its scheduled employee times atomically.
// Weekly templates, recurring assignments, and actual worked times are untouched.
export function updateShiftTime(sql: ReturnType<typeof database>, shiftId: string, startsAt: string, endsAt: string) {
  return sql`WITH updated AS (
    UPDATE shifts SET starts_at=${startsAt}::time, ends_at=${endsAt}::time
    WHERE id=${shiftId}::uuid RETURNING id
  ), employees AS (
    UPDATE shift_assignments a SET scheduled_starts_at=${startsAt}::time, scheduled_ends_at=${endsAt}::time
    FROM updated WHERE a.shift_id=updated.id RETURNING a.id
  ) SELECT id FROM updated`;
}
