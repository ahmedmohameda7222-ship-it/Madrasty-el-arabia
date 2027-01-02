import assert from "node:assert/strict";
import {test} from "node:test";
import {documentNamespace,privateDocumentInput,privateDocumentChunk,privateDocumentChunkSize,privateDocumentLimit} from "../../packages/contracts/src/privateDocuments";
test("private documents: exact types, size and bounded chunk offset",()=>{
  for(const mime of ["application/pdf","image/jpeg","image/png"]){
    assert.equal(privateDocumentInput.safeParse({mime,bytes:privateDocumentLimit}).success,true);
    assert.equal(privateDocumentInput.safeParse({mime,bytes:privateDocumentLimit+1}).success,false);
  }
  for(const mime of ["text/html","image/svg+xml","application/zip","audio/wav"])
    assert.equal(privateDocumentInput.safeParse({mime,bytes:10}).success,false);
  const x={id:"00000000-0000-4000-8000-000000000001",mime:"application/pdf",bytes:privateDocumentChunkSize+1,offset:privateDocumentChunkSize,data:"YQ=="};
  assert.equal(privateDocumentChunk.safeParse(x).success,true);
  assert.equal(privateDocumentChunk.safeParse({...x,offset:1}).success,false);
  assert.equal(privateDocumentChunk.safeParse({...x,offset:x.bytes}).success,false);
  assert.equal(privateDocumentChunk.safeParse({...x,data:"<script>"}).success,false);
});

test("private documents: distinct scoped lesson excuse namespace",()=>{
  for(const ns of ["attendance","homework","publication","lesson-attendance"])assert.equal(documentNamespace.parse(ns),ns);
  for(const ns of ["lesson_attendance","lesson-attendance-documents","../attendance","chat",""])assert.equal(documentNamespace.safeParse(ns).success,false);
});
