export function authorizedChild<T extends {id:string}>(items:readonly T[]|undefined,requested?:string,remembered?:string):T|undefined {
  if(!items)return undefined;
  return items.find(item=>item.id===requested)??items.find(item=>item.id===remembered)??items[0];
}

/** Keep an explicitly switched authorized child in the current scoped route on refresh.
 * Only rewrite known child-scoped routes; do not carry a previous child's detail ID. */
export function guardianSelectionLocation(current:string,child:string):string|undefined {
  const url=new URL(current,"https://school.invalid");
  if(url.origin!=="https://school.invalid")return undefined;
  const academic=/^\/(ar|de)\/school\/more\/(homework|exams|evaluations|curriculum|academics|timetable|reports)$/.exec(url.pathname);
  const attendance=/^\/(ar|de)\/school\/children\/[^/]+\/attendance$/.exec(url.pathname);
  const children=/^\/(ar|de)\/school\/children$/.test(url.pathname);
  if(!academic&&!attendance&&!children)return undefined;
  if(attendance)url.pathname="/"+attendance[1]+"/school/children/"+encodeURIComponent(child)+"/attendance";
  else url.searchParams.set("child",child);
  for(const key of ["work","exam","evaluation","lesson","activity","row"])url.searchParams.delete(key);
  if(url.searchParams.has("returnChild"))url.searchParams.set("returnChild",child);
  return url.pathname+url.search+url.hash;
}
