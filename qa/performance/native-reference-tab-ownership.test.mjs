import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveSchoolTab} from "../../apps/web/src/ui/tab-ownership.ts";

for (const locale of ["de","ar"]) {
  const root = `/${locale}/school`;
  const destinations = ["home","children","messages","calendar","more"];
  const tab = (path, extras={}) => resolveSchoolTab({persona:"guardian",pathname:root+"/"+path,root,destinations,...extras});
  test(`${locale}: child-owned destinations always select Kinder`, () => {
    for (const route of ["academics","reports","homework","curriculum","exams","evaluations","timetable","attendance","attendance/history","enrollment-stops","invoices","finance-reports","receipts"]) {
      assert.equal(tab("more/"+route),"children",route);
      assert.equal(tab("more/"+route,{returnChild:"child-id"}),"children",route);
    }
    assert.equal(tab("children/child-id/attendance"),"children");
    assert.equal(tab("children/child-id/excuse"),"children");
  });
  test(`${locale}: shared routes retain explicit child context and root switches remain independent`, () => {
    assert.equal(tab("calendar",{returnChild:"child-id"}),"children");
    assert.equal(tab("more/news",{commSection:"feed",returnChild:"child-id"}),"children");
    assert.equal(tab("calendar"),"calendar");
    assert.equal(tab("more/news",{commSection:"feed"}),"home");
    assert.equal(tab("more"),"more");
    assert.equal(tab("home"),"home");
    assert.equal(tab("messages"),"messages");
  });
  test(`${locale}: global overlays inherit the caller without changing child route ownership`,()=>{
    for(const path of ["account/profile","school/more/notifications"]){
      for(const [caller,owner] of [["children","children"],["more/finance-reports","children"],["calendar","calendar"],["messages","messages"],["more","more"],["home","home"]]){
        assert.equal(resolveSchoolTab({persona:"guardian",pathname:"/"+locale+"/"+path,root,destinations,overlayCaller:root+"/"+caller}),owner);
      }
    }
  });
  test(`${locale}: staff More ownership is unchanged`, () => {
    assert.equal(tab("more/homework",{persona:"teacher"}),"more");
    assert.equal(tab("more/invoices",{persona:"admin"}),"more");
  });
}
