import assert from "node:assert/strict";
import { test } from "node:test";
import { automaticBillingInput, automaticBillingSettings } from "../../packages/contracts/src/finance/invoices";

test("automatic billing input is backward compatible and validates optional schedule fields", () => {
  const old={enabled:true,startMonth:"2027-02",revision:1};
  assert.deepEqual(automaticBillingInput.parse(old),old);
  assert.deepEqual(automaticBillingInput.parse({...old,issueDay:31,issueTime:"09:00"}),{...old,issueDay:31,issueTime:"09:00"});
  for(const input of [{issueDay:0},{issueDay:32},{issueDay:2.5},{issueTime:"24:00"},{issueTime:"09:60"},{issueTime:"9:00"},{issueTime:"09:00:01"},{timezone:"UTC"}]){
    assert.equal(automaticBillingInput.safeParse({...old,...input}).success,false);
  }
  assert.equal(automaticBillingSettings.safeParse({...old,schoolMonth:"2027-02",missingPayers:0,payerIssues:[],issueDay:31,issueTime:"09:00",timezone:"Europe/Berlin",nextIssueAt:"2027-02-28T08:00:00Z",currentIssueAt:null,dueDay:10}).success,true);
});
