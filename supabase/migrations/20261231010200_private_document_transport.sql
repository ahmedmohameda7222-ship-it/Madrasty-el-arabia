-- No public reads, no direct user grants, and no reuse of chat ACL objects.
-- A namespace's entity-specific security-definer functions and trusted
-- server transfer path own every signed PUT and authenticated chunk read.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
select bucket,bucket,false,10485760,array['application/pdf','image/jpeg','image/png']
from (values
 ('madrasty-attendance-document-staging'),('madrasty-attendance-documents'),
 ('madrasty-homework-document-staging'),('madrasty-homework-documents'),
 ('madrasty-publication-document-staging'),('madrasty-publication-documents')
) as buckets(bucket)
on conflict(id) do nothing;
do $$
begin
  if exists(select 1 from (values
    ('madrasty-attendance-document-staging'),('madrasty-attendance-documents'),
    ('madrasty-homework-document-staging'),('madrasty-homework-documents'),
    ('madrasty-publication-document-staging'),('madrasty-publication-documents')
  ) wanted(id) left join storage.buckets b on b.id=wanted.id
  where b.id is null or b.public or b.file_size_limit is distinct from 10485760::bigint
    or b.allowed_mime_types is distinct from array['application/pdf','image/jpeg','image/png'])
  then raise exception 'Madrasty private document buckets have incompatible limits or visibility';end if;
end
$$;
