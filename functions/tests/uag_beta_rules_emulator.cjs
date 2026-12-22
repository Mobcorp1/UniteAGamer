'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,deleteDoc,collection,getDocs}=require('firebase/firestore');
const COLLECTIONS={...require('../uag_beta_registration').COLLECTIONS,...require('../uag_participation').tables};

(async()=>{
  assert(process.env.FIRESTORE_EMULATOR_HOST,'This test must use a Firestore emulator.');
  const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env=await initializeTestEnvironment({projectId:'demo-uag-beta',firestore:{host,port:Number(port),rules:fs.readFileSync(process.env.UAG_BETA_RULES_FILE || 'firestore.rules','utf8')}});
  try {
    await env.withSecurityRulesDisabled(async context=>{
      for(const name of Object.values(COLLECTIONS))await setDoc(doc(context.firestore(),name,'test'),{email:'private@example.com'});
    });
    for(const db of [env.unauthenticatedContext().firestore(),env.authenticatedContext('random-user').firestore(),env.authenticatedContext('admin-user',{admin:true}).firestore()]){
      for(const name of Object.values(COLLECTIONS)){
        await assertFails(getDoc(doc(db,name,'test')));
        await assertFails(getDocs(collection(db,name)));
        await assertFails(setDoc(doc(db,name,'created'),{email:'other@example.com'}));
        await assertFails(setDoc(doc(db,name,'test'),{email:'other@example.com'}));
        await assertFails(deleteDoc(doc(db,name,'test')));
      }
    }
    console.log('PASS: all website collections are inaccessible to anonymous, signed-in and custom-claim admin SDK clients.');
  }finally{await env.clearFirestore();await env.cleanup();}
})().catch(error=>{console.error(error);process.exitCode=1;});
