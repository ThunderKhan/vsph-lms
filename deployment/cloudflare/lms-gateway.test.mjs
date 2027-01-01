// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from './lms-gateway.mjs';
import { readFile } from 'node:fs/promises';

const site='https://app.vsph.in';
const api='https://vsph-lms-api.onrender.com';
const path='/lms/api/auth/portal/';
const attempt='lms_portal_attempt';
const complete='lms_portal_complete';
const key='A'.repeat(43);
const second='B'.repeat(43);
const edgeToken='E'.repeat(40);
const env={LMS_EDGE_TOKEN:edgeToken,ASSETS:{fetch:async request=>new Response(new URL(request.url).pathname)}};
const browserCookies=`portal_session=private; csrftoken=private; sessionid=private; ${attempt}=${key}; ${complete}=${second}; crm_session=private`;
const originHeaders={'CF-Connecting-IP':'203.0.113.17',Origin:site};
const make=(url,method='GET',headers={})=>new Request(site+url,{method,headers:{...originHeaders,...headers}});
const realCookie=(name,val,age)=>`${name}=${val}; expires=Mon, 04 Jan 2027 10:05:00 GMT; HttpOnly; Max-Age=${age}; Path=${path}; SameSite=Lax; Secure`;
// Python's SimpleCookie (Django delete_cookie) emits a quoted empty value.
const clearCookie=name=>`${name}=""; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Path=${path}; SameSite=Lax`;
function upstream(status=200,location=null,cookies=[]) {
  const headers=new Headers({'Cache-Control':'public, max-age=900','Content-Type':'application/json'});
  if(location) headers.set('Location',location);
  for(const cookie of cookies) headers.append('Set-Cookie',cookie);
  return new Response(status===302?null:'{}',{status,headers});
}
function noCache(response) {
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
}
const authorize=site+'/portal-api/sso/authorize?'+new URLSearchParams({
  response_type:'code',client_id:'vsph-lms',redirect_uri:site+path+'callback/',
  state:key,code_challenge:second,code_challenge_method:'S256',organization_id:'1',
});
const unexpectedCookie='portal_session=forged; Path=/; HttpOnly; Secure';

test('start sends no browser cookies, preserves the approved authorize redirect and two scoped cookies',async()=>{
  const response=await handle(make(path+'start/?organization_id=1','GET',{Cookie:browserCookies,Authorization:'Bearer ignored'}),env,async(url,opts)=>{
    assert.equal(url,api+path+'start/?organization_id=1');
    assert.equal(opts.headers.get('Cookie'),null);
    assert.equal(opts.headers.get('Authorization'),null);
    assert.equal(opts.headers.get('X-LMS-Edge-Token'),edgeToken);
    assert.equal(opts.headers.get('X-LMS-Client-IP'),'203.0.113.17');
    assert.equal(opts.redirect,'manual');
    assert.equal(opts.cache,'no-store');
    assert.equal(opts.cf.cacheEverything,false);
    return upstream(302,authorize,[realCookie(attempt,key,300),clearCookie(complete),unexpectedCookie]);
  });
  assert.equal(response.status,302);
  assert.equal(response.headers.get('Location'),authorize);
  assert.deepEqual(response.headers.getSetCookie(),[
    `${attempt}=${key}; Max-Age=300; Path=${path}; Secure; HttpOnly; SameSite=Lax`,
    `${complete}=; Max-Age=0; Path=${path}; Secure; HttpOnly; SameSite=Lax`,
  ]);
  noCache(response);
});

test('callback forwards only attempt cookie and returns a clean finish redirect',async()=>{
  const suffix='?code='+second+'&state='+key;
  const response=await handle(make(path+'callback/'+suffix,'GET',{Cookie:browserCookies}),env,async(url,opts)=>{
    assert.equal(url,api+path+'callback/'+suffix);
    assert.equal(opts.headers.get('Cookie'),attempt+'='+key);
    return upstream(302,site+'/lms/portal-login',[clearCookie(attempt),realCookie(complete,second,60)]);
  });
  assert.equal(response.status,302);
  assert.equal(response.headers.get('Location'),site+'/lms/portal-login');
  assert.equal(response.headers.getSetCookie().length,2);
  assert.ok(response.headers.getSetCookie()[1].includes('Max-Age=60'));
  noCache(response);
});

test('completion sends only one scoped cookie with exact Origin and returns the clear cookie',async()=>{
  const response=await handle(make(path+'complete/','POST',{Cookie:browserCookies}),env,async(url,opts)=>{
    assert.equal(url,api+path+'complete/');
    assert.equal(opts.headers.get('Cookie'),complete+'='+second);
    assert.equal(opts.headers.get('Origin'),site);
    assert.equal(opts.headers.get('Authorization'),null);
    return upstream(200,null,[clearCookie(complete),unexpectedCookie]);
  });
  assert.equal(response.status,200);
  assert.deepEqual(response.headers.getSetCookie(),[`${complete}=; Max-Age=0; Path=${path}; Secure; HttpOnly; SameSite=Lax`]);
  noCache(response);
});

test('disabled LMS SSO remains a no-store denial without issuing tokens',async()=>{
  const r=await handle(make(path+'start/?organization_id=1'),env,()=>upstream(403));
  assert.equal(r.status,403);
  assert.equal(r.headers.get('Location'),null);
  assert.deepEqual(r.headers.getSetCookie(),[]);
  noCache(r);
});

test('native APIs remain bearer-only; upstream cookies are stripped',async()=>{
  const r=await handle(make('/lms/api/users/me/','GET',{Cookie:browserCookies,Authorization:'Bearer native-jwt'}),env,async(url,opts)=>{
    assert.equal(url,api+'/lms/api/users/me/');
    assert.equal(opts.headers.get('Cookie'),null);
    assert.equal(opts.headers.get('Authorization'),'Bearer native-jwt');
    return upstream(401,null,[realCookie(attempt,key,300),unexpectedCookie]);
  });
  assert.equal(r.status,401);
  assert.deepEqual(r.headers.getSetCookie(),[]);
  assert.equal(r.headers.get('Cache-Control'),'private, no-store');
});

test('non-exact paths cannot gain the portal cookie or redirect exceptions',async()=>{
  for(const p of [path+'callback',path+'callback/extra/',path+'other/']) {
    const r=await handle(make(p,'GET',{Cookie:browserCookies}),env,async(url,opts)=>{
      assert.equal(opts.headers.get('Cookie'),null);
      return upstream(302,site+'/lms/portal-login',[realCookie(complete,second,60)]);
    });
    assert.equal(r.status,502,p);
    assert.equal(r.headers.get('Location'),null);
    assert.deepEqual(r.headers.getSetCookie(),[]);
  }
});

test('native API retains existing same-prefix redirect rewriting and rejects external redirects',async()=>{
  for(const [location,status] of [[api+'/lms/api/users/me/',302],['https://evil.example/lms/api/users/me/',502],[site+'/portal-api/session',502]]) {
    const r=await handle(make('/lms/api/users/'),env,()=>upstream(302,location));
    assert.equal(r.status,status);
    if(status===302) assert.equal(r.headers.get('Location'),site+'/lms/api/users/me/');
  }
});

test('completion requires exact Origin, correct method, no Authorization and no duplicate binding',async()=>{
  const forbidden=()=>assert.fail('must not contact origin');
  const cases=[
    [new Request(site+path+'complete/',{method:'POST',headers:{'CF-Connecting-IP':'203.0.113.17'}}),403],
    [make(path+'complete/','POST',{Origin:'https://evil.example'}),403],
    [make(path+'complete/','POST',{Authorization:'nominally invalid'}),403],
    [make(path+'complete/','GET'),405],
    [make(path+'callback/','POST'),405],
    [make(path+'callback/','GET',{Cookie:attempt+'='+key+'; '+attempt+'='+second}),400],
    [make(path+'complete/','POST',{Cookie:complete+'=malformed'}),400],
    [new Request(site+path+'callback/'),503],
  ];
  for(const [req,expected] of cases) {
    const r=await handle(req,env,forbidden);
    assert.equal(r.status,expected);
    noCache(r);
  }
});

test('start redirect allowlist rejects other origins, fragments, paths, duplicate and mismatched parameters',async()=>{
  for(const location of [
    authorize.replace(site,'https://evil.example'),authorize+'#code',
    authorize.replace('/portal-api/sso/authorize','/portal-api/session'),
    authorize+'&organization_id=1',authorize.replace('organization_id=1','organization_id=2'),
    authorize.replace('client_id=vsph-lms','client_id=vsph-crm'),
    authorize.replace('code_challenge_method=S256','code_challenge_method=plain'),
    authorize.replace('state='+key,'state=invalid'),
  ]) {
    const r=await handle(make(path+'start/?organization_id=1'),env,()=>upstream(302,location,[realCookie(attempt,key,300),clearCookie(complete)]));
    assert.equal(r.status,502,location);
    assert.deepEqual(r.headers.getSetCookie(),[]);
    noCache(r);
  }
});

test('callback and complete reject all other redirect destinations',async()=>{
  for(const location of [site+'/lms/portal-login?code=secret',site+'/lms/portal-login#state',site+'/lms/login',api+'/lms/portal-login','https://evil.example/lms/portal-login']) {
    const r=await handle(make(path+'callback/','GET',{Cookie:browserCookies}),env,()=>upstream(302,location,[clearCookie(attempt),realCookie(complete,second,60)]));
    assert.equal(r.status,502,location);
    noCache(r);
  }
  assert.equal((await handle(make(path+'complete/','POST'),env,()=>upstream(302,site+'/lms/api/users/me/'))).status,502);
});

test('reject malformed, broad, duplicate, missing and overlong handoff cookies',async()=>{
  const valid=realCookie(attempt,key,300);
  for(const cookies of [
    [valid.replace('Path='+path,'Path=/'),clearCookie(complete)],
    [valid+'; Domain=vsph.in',clearCookie(complete)],
    [valid.replace('HttpOnly; ',''),clearCookie(complete)],
    [valid.replace('; Secure',''),clearCookie(complete)],
    [valid.replace('Max-Age=300','Max-Age=301'),clearCookie(complete)],
    [valid.replace(key,'bad'),clearCookie(complete)],
    [valid,valid,clearCookie(complete)],
    [valid], [clearCookie(attempt),clearCookie(complete)],
  ]) {
    const r=await handle(make(path+'start/?organization_id=1'),env,()=>upstream(302,authorize,cookies));
    assert.equal(r.status,502);
    assert.deepEqual(r.headers.getSetCookie(),[]);
    noCache(r);
  }
});

test('finish SPA stays private, uncached and no-referrer; ordinary static assets retain routing',async()=>{
  const r=await handle(make('/lms/portal-login'),env);
  assert.equal(r.status,200);
  assert.equal(await r.text(),'/index.html');
  noCache(r);
  const asset=await handle(make('/lms/assets/index.js'),env);
  assert.equal(await asset.text(),'/assets/index.js');
  assert.equal(asset.headers.get('Cache-Control'),'public, max-age=31536000, immutable');
  assert.equal((await handle(make('/lms/media/private.jpg'),env)).status,404);
});


test('LMS email logo resolves only through its own anonymous branding asset',async()=>{
  const logo=await readFile(new URL('../../frontend/public/branding/vsph-logo-email.png',import.meta.url));
  const assetEnv={ASSETS:{fetch:async request=>{
    assert.equal(request.url,site+'/branding/vsph-logo-email.png');
    assert.equal(request.headers.get('Cookie'),null);
    assert.equal(request.headers.get('Authorization'),null);
    return new Response(request.method==='HEAD'?null:logo,{headers:{'Content-Type':'image/png'}});
  }}};
  for(const method of ['GET','HEAD']){
    const response=await handle(make('/lms/branding/vsph-logo-email.png',method,{Cookie:browserCookies,Authorization:'Bearer private'}),assetEnv,()=>assert.fail('must not contact CRM or LMS API'));
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Content-Type'),'image/png');
    assert.equal(response.headers.get('Cache-Control'),'no-cache');
    assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),method==='GET'?logo:Buffer.alloc(0));
  }
  assert.equal((await handle(make('/vsph-logo-email.png'),assetEnv,()=>assert.fail('must not contact origin'))).status,404);
});
