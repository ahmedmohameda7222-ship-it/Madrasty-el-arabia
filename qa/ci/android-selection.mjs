import {pathToFileURL} from 'node:url';
import {nativeJourneys} from '../native/native-shards.mjs';

const ordinary=Object.freeze({
  'attendance-back':'uiT0405SystemBackDoesNotLeaveAnActiveAttendanceTask',
  'attendance-confirmation':'uiT0405SystemBackDoesNotDismissBusyAttendanceConfirmation',
  'calendar-busy':'uiT0501CalendarSubmitRetainsLabelAndGeometryWhilePending',
  'bank-pending':'uiT0405SystemBackDoesNotLeaveBankChangeWhileSaveIsPending',
});
export function getOrdinaryJourney(id){
  if(!Object.hasOwn(ordinary,id))throw new Error(`Unknown V3 ordinary Android journey: ${JSON.stringify(id)}`);
  return `de.madrasty.app.school.NativePolishShellTest#${ordinary[id]}`;
}
export function androidMatrix(kind){
  if(kind==='ordinary')return {include:Object.keys(ordinary).map(id=>({id}))};
  if(kind==='authenticated')return {include:[320,390].flatMap(width=>nativeJourneys.map(journey=>({width,journey})))};
  throw new Error(`Unknown Android V3 matrix: ${JSON.stringify(kind)}`);
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  const [action,value,...extra]=process.argv.slice(2);
  if(extra.length||!value||!['matrix','ordinary-method'].includes(action))throw new Error('Usage: android-selection.mjs matrix <kind> | ordinary-method <id>');
  console.log(action==='matrix'?JSON.stringify(androidMatrix(value)):getOrdinaryJourney(value));
}
