import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('W07: Kinder profile enters child-scoped finance independently of return context', () => {
  const profile = read('apps/web/src/features/school/Families.tsx');
  const route = read('apps/web/src/app/[locale]/school/more/finance-reports/page.tsx');
  const filters = read('apps/web/src/features/finance/ParentFinanceFilters.tsx');
  assert.match(profile, /childLink\("more\/finance-reports", "student"\)/);
  assert.match(route, /studentId:z\.uuid\(\)\.safeParse\(query\.student\)\.data/);
  assert.match(filters, /payer-scoped invoice API/);
  assert.match(filters, /onStudent\(value\|\|undefined\)/);
});

test('W07: Android child callback forwards its authorized id; general finance remains unscoped', () => {
  const workspace = read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt');
  const profile = read('apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt');
  const reports = read('apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt');
  const childBranch = workspace.split('SchoolTab.Children -> ChildrenScreen(model,')[1]?.split('SchoolTab.Students ->')[0];
  assert.match(profile, /ChildAction\(R\.string\.parent_finance,[^\n]+openFinance\(id\)/);
  assert.match(childBranch, /openFinance=\{state\.open\(WorkspacePage\.FinanceReport\(student=it\)\)\}/);
  assert.match(workspace, /openFinance=\{state\.open\(WorkspacePage\.FinanceReport\(\)\)\}/);
  assert.match(reports, /ReportFilters\(student=initialStudent,period=/);
});
