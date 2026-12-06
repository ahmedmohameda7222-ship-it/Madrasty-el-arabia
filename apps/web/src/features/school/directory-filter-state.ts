export type DirectoryMode = "students" | "guardians";

function filterKey(mode: DirectoryMode) {
  return mode === "students" ? "studentQuery" : "guardianQuery";
}

export function readDirectorySearch(params: Pick<URLSearchParams, "get">, mode: DirectoryMode): string {
  return params.get(filterKey(mode)) ?? "";
}

export function writeDirectorySearch(params: URLSearchParams, mode: DirectoryMode, value: string): URLSearchParams {
  const next = new URLSearchParams(params);
  const query = value.trim();
  if (query) next.set(filterKey(mode), query);
  else next.delete(filterKey(mode));
  return next;
}

// Directory filters are independent of record and return-route context.
const directoryRouteKeys = ["guardian","student","family","link","add","view","forStudent","fromFamily","familyAction","returnStudent"] as const;
type DirectoryTarget = Partial<Record<(typeof directoryRouteKeys)[number], string | undefined>>;

export function directoryDestination(params: URLSearchParams, patch: DirectoryTarget): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of directoryRouteKeys) next.delete(key);
  for (const [key,value] of Object.entries(patch)) if(value) next.set(key,value);
  return next;
}

export function guardianRelationshipDestination(params: URLSearchParams, student: string, guardian: string, link: string, fromFamily?: string) {
  return directoryDestination(params,{view:"guardians",guardian,link,returnStudent:student,fromFamily});
}

// The caller validates resource IDs before passing them here. The destination
// still performs the normal authenticated read and authorization checks.
export function directoryBackTarget(context: {mode:DirectoryMode;legacy:boolean;guardian?:string;group?:string;fromFamily?:string;returnStudent?:string}): DirectoryTarget {
  const {mode,legacy,guardian,group,fromFamily,returnStudent}=context;
  if(mode==="guardians"&&guardian&&returnStudent)return {view:"students",student:returnStudent,fromFamily};
  if(fromFamily)return {view:"guardians",family:fromFamily};
  return {view:mode==="students"?"students":legacy||Boolean(guardian&&!group)?"legacy":"guardians"};
}
