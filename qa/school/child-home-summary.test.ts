import test from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {prepareW06ChildHome} from "../fixtures/w06-child-home-summary";

test("W06 linked children have exact nearest scoped homework, approved attendance and payer-only fee",async()=>{
 const school=schoolFixtures();
 try{await school.seed();const admin=await school.bearer("admin","admin");await prepareW06ChildHome(school,admin,await setUpCalendar(school,admin));}
 finally{await school.close();}
});
