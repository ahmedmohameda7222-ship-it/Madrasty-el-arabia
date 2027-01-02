import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as selection from '../../apps/web/src/features/school/parent-home-kinder-destination.ts';
const root='/de/school',A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
test('parent Home locks Kinder destination to the freshly selected B, never the parked A',()=>{
 assert.equal(typeof selection.parentHomeKinderDestination,'function');
 const parked=`${root}/children?child=${A}`;
 const navigate=(currentChild,ready=true)=>selection.parentHomeKinderDestination(root,'guardian',`${root}/home`,'children',ready,currentChild)??parked;
 assert.equal(navigate(A),parked);
 assert.equal(navigate(B),`${root}/children?child=${B}`);
 // Back Home uses the same remembered selection; selecting A again intentionally changes the target.
 assert.equal(navigate(B),`${root}/children?child=${B}`);
 assert.equal(navigate(A),parked);
 assert.equal(navigate(undefined,false),`${root}/children`);
 assert.equal(navigate('not-a-uuid'),`${root}/children`);
});
test('other tabs, roles and non-Home route browsing retain the existing parked-route owner',()=>{
 for(const [persona,path,tab] of [['guardian',`${root}/home`,'calendar'],['guardian',`${root}/children`,'children'],['teacher',`${root}/home`,'children'],['admin',`${root}/home`,'children']])assert.equal(selection.parentHomeKinderDestination(root,persona,path,tab,true,B),undefined);
});
