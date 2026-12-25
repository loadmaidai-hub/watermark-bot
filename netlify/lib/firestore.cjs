'use strict';
const { secret }=require('./config.cjs');
let db;
function firestore(env=process.env){
  if(db)return db;
  const {initializeApp,cert,getApps,getApp}=require('firebase-admin/app');
  const {getFirestore}=require('firebase-admin/firestore');
  const projectId=secret(env,'FIREBASE_PROJECT_ID');
  if(projectId!=='watermark-bot-a13a7')throw Error('Use the dedicated Watermark Bot Firebase project only');
  const serviceAccount=JSON.parse(secret(env,'FIREBASE_SERVICE_ACCOUNT_JSON'));
  if(serviceAccount.project_id!==projectId||!serviceAccount.client_email||!serviceAccount.private_key)throw Error('Firebase credential project mismatch');
  const app=getApps().some(a=>a.name==='netlify-watermark')?getApp('netlify-watermark'):initializeApp({projectId,credential:cert(serviceAccount)},'netlify-watermark');
  db=getFirestore(app);
  return db;
}
module.exports={firestore};
