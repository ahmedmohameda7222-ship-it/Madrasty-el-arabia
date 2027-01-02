import {unterrichtDayQuery} from '@madrasty/contracts';
import {readUnterrichtDay} from '@/server/academics/unterricht';
import {academicQuery} from '@/server/academics/route-params';
import {api,data} from '@/server/http';
import {requireActor} from '@/server/identity/actor';
export const GET=api(async(request,context)=>data(await readUnterrichtDay(await requireActor(request,context),academicQuery(request,unterrichtDayQuery).date)));
