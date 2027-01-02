import assert from "node:assert/strict";
import {test} from "node:test";
import {invoiceQuery,invoiceState} from "../../packages/contracts/src/finance/invoices";

test("parent history is a read selector, not a financial invoice status",()=>{
 const pupil="00000000-0000-4000-8000-000000000001";
 assert.equal(invoiceQuery.parse({state:"history",studentId:pupil,period:"2027-01",limit:1}).state,"history");
 assert.equal(invoiceQuery.parse({state:"open",limit:25}).state,"open");
 assert.equal(invoiceState.safeParse("history").success,false);
 assert.equal(invoiceQuery.safeParse({state:"adjusted",limit:25}).success,false);
});
