import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const migrationPath = "supabase/migrations/20261209000100_automatic_invoice_schedule.sql";
test("automatic invoice schedule is additive and worker checks school-local timestamp before issuance", () => {
  const sql = readFileSync(migrationPath, "utf8");
  assert.match(sql, /add column issue_day integer not null default 1/i);
  assert.match(sql, /add column issue_time time without time zone not null default '00:00'/i);
  assert.match(sql, /app\.automatic_invoice_issue_at\(period_key,cfg.issue_day,cfg.issue_time,school_zone\)/);
  assert.match(sql, /app\.automatic_invoice_due_date\(period_key,cfg.issue_day,tariff.due_day\)/);
  assert.match(sql, /app\.set_automatic_billing\(active,starts,expected,null::integer,null::time\)/);
  assert.match(sql, /grant execute on function app\.issue_automatic_monthly_fees\(integer\) to app_delivery_worker/);
  assert.doesNotMatch(sql, /grant execute on function app\.issue_automatic_monthly_fees\(integer\) to app_runtime/);
});

test("schedule editing offers native time selection and direct invoice-list entry",()=>{
 const native=readFileSync("apps/android/app/src/main/java/de/madrasty/app/finance/FinanceExtras.kt","utf8");
 const invoices=readFileSync("apps/android/app/src/main/java/de/madrasty/app/finance/InvoiceDetails.kt","utf8");
 const web=readFileSync("apps/web/src/features/finance/InvoiceDetails.tsx","utf8");
 assert.match(native,/rememberTimePickerState/);
 assert.match(native,/TimePicker\(state/);
 assert.match(invoices,/if\(!guardian&&automaticBilling!=null\)SchoolButton\(stringResource\(R\.string\.finance_auto\),onClick=\{closeFilters\(\);retainCaller\(\);automaticBilling\(\)\}\)/);
 assert.match(web,/fee-settings#automatic-invoices/);
});
