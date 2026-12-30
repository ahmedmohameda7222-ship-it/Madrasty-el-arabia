/** A confirmed single-class catalogue is an unambiguous default, not authority to replace a chosen scope. */
export function soleAttendanceClass({ready,selected,explicit,manual,dirty,pending,classes}:{
  ready:boolean;selected:string;explicit:boolean;manual:boolean;dirty:boolean;pending:boolean;
  classes:readonly {id:string}[];
}):string|undefined {
  return ready&&!selected&&!explicit&&!manual&&!dirty&&!pending&&classes.length===1?classes[0]?.id:undefined;
}
