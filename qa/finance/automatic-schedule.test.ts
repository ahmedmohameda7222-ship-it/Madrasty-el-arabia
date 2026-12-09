import assert from "node:assert/strict";
import { test } from "node:test";
import postgres from "postgres";
import { performanceProduction, requireFixtureTarget } from "../support/target";

test("school-local invoice schedule clamps month ends, handles DST and rolls payment due date", async () => {
  const target=requireFixtureTarget(process.env);
  const ca=process.env.DATABASE_TLS_CA_PEM;
  if(performanceProduction&&!ca)throw Error("Production QA requires a verified database CA");
  const sql=postgres(target.dbUrl,{max:1,prepare:false,connect_timeout:5,ssl:performanceProduction?{ca,rejectUnauthorized:true}:undefined});
  try {
    const [row]=await sql`select qa.automatic_invoice_schedule_probe() as evidence`;
    assert.deepEqual(row.evidence,{
      commonFebruary:"2027-02-28 08:00",leapFebruary:"2028-02-29 08:00",april:"2027-04-30 07:00",
      springDST:"2027-03-28 01:30",autumnDST:"2027-10-31 01:30",
      dueRollover:"2027-02-10",dueClamp:"2027-02-28",before:false,at:true,runtimeWorkerExecute:false,workerExecute:true,
    });
  } finally { await sql.end(); }
});
