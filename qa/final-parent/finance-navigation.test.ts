import assert from "node:assert/strict";
import {test} from "node:test";
import {invoiceListReturn} from "../../apps/web/src/ui/contextual-back";

test("invoice detail returns to the same scoped list without the detail identity",()=>{
  const query=new URLSearchParams("invoice=abc&student=child-a&period=2026-12&state=open&returnChild=child-a&returnTo=https://outside.invalid");
  assert.equal(invoiceListReturn("de",query),"/de/school/more/invoices?student=child-a&period=2026-12&state=open&returnChild=child-a");
});
test("legacy family scope and empty finance list remain usable",()=>{
  assert.equal(invoiceListReturn("ar",new URLSearchParams("invoice=abc&returnFamily=1")),"/ar/school/more/invoices?returnFamily=1");
  assert.equal(invoiceListReturn("de",new URLSearchParams("invoice=abc")),"/de/school/more/invoices");
});

test("preview detail returns to the scoped overview without copying an invoice filter",()=>{
  assert.equal(invoiceListReturn("de",new URLSearchParams("invoice=abc&returnFinanceOverview=1&student=child-a&period=2026-12&state=open&returnChild=child-a")), "/de/school/more/finance-reports?student=child-a&period=2026-12&returnChild=child-a");
});
