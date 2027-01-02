import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
const root='apps/android/app/src/main/java/de/madrasty/app/';
test('Native Admin Home pause badge requires verified role, current authoritative month and integer count',()=>{
 const home=read(root+'school/SchoolHomeScreen.kt'), workspace=read(root+'identity/SchoolWorkspace.kt');
 assert.match(workspace,/openStopNotices=if\(rights\.stopManager\)\(\{[\s\S]*?val route=WorkspacePage\.Stops\(\)[\s\S]*?if\(browse\.pausePeriod!="next"\)\{browse\.upcomingNotices=true;[\s\S]*?state\.open\(route\)[\s\S]*?\}\)else null/);
 assert.match(home,/"\/enrollment-stops\/options"\.takeIf\{openStopNotices!=null&&actor\?\.persona==Persona\.Admin\}/);
 assert.match(home,/model\.attendanceNetworkRevision/);
 assert.match(home,/pauseRead\.current/);assert.match(home,/options\.getBoolean\("mayDecide"\)/);
 assert.match(home,/parseNativeUpcomingPause\(options\.getString\("schoolMonth"\),options\.opt\("upcomingPauseCount"\)\)/);
 assert.match(home,/currentPause\.count/);assert.match(home,/currentPause\.month/);
 assert.match(home,/YearMonth.parse\(pause.getString\("month"\)\)==YearMonth.from\(LocalDate.parse\(summary.getString\("today"\)\)\).plusMonths\(1\)/);
 assert.match(home,/enabled=ready&&\(pauseReady\|\|projected!=null\)/);assert.match(home,/onClick=\{ifCurrent\{openStopNotices\(\)\}\}/);
 assert.match(home,/if\(allowed&&model.session\?\.actor==actor\)action\(\)/);
 assert.match(home,/summarySettled&&feedSettled&&pauseSettled/);
});
