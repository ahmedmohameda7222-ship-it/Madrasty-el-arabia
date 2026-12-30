import type { Locale, Persona } from '@madrasty/contracts';

// Only the four confirmed guardian Home entry routes opt in. Existing detail
// back chains retain their ownership; a route parameter is never authorization.
export function guardianHomeReturn(locale:Locale,pathname:string,persona:Persona,query:Pick<URLSearchParams,'get'|'has'>):string|undefined {
  const child=query.get('returnChild');
  if(persona!=='guardian'||query.get('from')!=='home'||!child||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(child))return undefined;
  if(['work','exam','invoice','receipt','item','evaluation','row','request'].some(key=>query.has(key)))return undefined;
  const root=`/${locale}/school`;
  if(![`${root}/children/${child}/excuse`,`${root}/more/homework`,`${root}/more/exams`,`${root}/more/finance-reports`].includes(pathname))return undefined;
  return `${root}/home`;
}
