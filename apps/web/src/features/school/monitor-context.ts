export function monitorNavigation(current:URLSearchParams,year:string,schoolClass='',student='') {
  const params=new URLSearchParams();
  if(year)params.set('year',year);
  if(schoolClass)params.set('class',schoolClass);
  if(student)params.set('student',student);
  const date=current.get('date');
  if(date)params.set('date',date);
  return params;
}

export function monitorAttendanceRows<T extends {date:string}>(rows:readonly T[],date?:string){
  return date?rows.filter(row=>row.date===date):rows;
}

export function monitorDefaultYear<T extends {id:string;state:string;startsOn:string;endsExclusive:string}>(years:readonly T[],date?:string){
  return (date?years.find(year=>year.startsOn<=date&&date<year.endsExclusive):undefined)
    ??years.find(year=>year.state==='active')??years[0];
}
