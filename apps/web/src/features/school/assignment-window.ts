export type AssignmentYear = { startsOn: string; endsExclusive: string };
export type StaffWindow = { activeFrom: string; activeUntil: string | null };

export function assignmentWindow(year: AssignmentYear, staff: StaffWindow, today: string) {
  const from = [year.startsOn, today, staff.activeFrom].sort().at(-1)!;
  const untilExclusive = staff.activeUntil && staff.activeUntil < year.endsExclusive ? staff.activeUntil : year.endsExclusive;
  return from < untilExclusive ? {from,untilExclusive} : null;
}
