// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

// Match the live Worker's date/flags. Synthetic upstream and credentials, no
// network request to Render, no real cookies and no Cloudflare deployment.
test('actual Workers runtime preserves separate scoped cookies and redirect boundaries',async()=>{
  const source=await readFile(new URL('./lms-gateway.mjs',import.meta.url),'utf8');
  const fixture=`
    import { handle } from './lms-gateway.mjs';
    const site='https://app.vsph.in';
    const api='https://vsph-lms-api.onrender.com';
    const path='/lms/api/auth/portal/';
    const attempt='lms_portal_attempt';
    const complete='lms_portal_complete';
    const a='A'.repeat(43), b='B'.repeat(43);
    const cookie=(n,v,age)=>n+'='+v+'; HttpOnly; Max-Age='+age+'; Path='+path+'; SameSite=Lax; Secure';
    const clear=n=>n+'=""; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; Path='+path+'; SameSite=Lax';
    function respond(location, cookies) {
      const headers=new Headers();
      if(location) headers.set('Location',location);
      for(const value of cookies) headers.append('Set-Cookie',value);
      return new Response(null,{status:location?302:200,headers});
    }
    export default {fetch(request, env) {
      return handle(request,env,async (url,init)=>{
        const u=new URL(url);
        if(u.origin!==api||init.redirect!=='manual'||init.headers.get('X-LMS-Edge-Token')!==env.LMS_EDGE_TOKEN) return new Response(null,{status:500});
        switch(u.pathname) {
          case path+'start/': {
            if(init.headers.has('Cookie')) return new Response(null,{status:500});
            const q=new URLSearchParams({response_type:'code',client_id:'vsph-lms',redirect_uri:site+path+'callback/',state:a,code_challenge:b,code_challenge_method:'S256',organization_id:'1'});
            return respond(site+'/portal-api/sso/authorize?'+q,[cookie(attempt,a,300),clear(complete),'portal_session=bad; Path=/']);
          }
          case path+'callback/':
            if(init.headers.get('Cookie')!==attempt+'='+a) return new Response(null,{status:500});
            return respond(site+'/lms/portal-login',[clear(attempt),cookie(complete,b,60)]);
          case path+'complete/':
            if(init.headers.get('Cookie')!==complete+'='+b||init.headers.get('Origin')!==site) return new Response(null,{status:500});
            return respond(null,[clear(complete)]);
          default:
            if(init.headers.has('Cookie')||init.headers.get('Authorization')!=='Bearer native') return new Response(null,{status:500});
            return respond(null,[cookie(attempt,a,300)]);
        }
      });
    }};
  `;
  const mf=new Miniflare(convertV4MiniflareOptions({
    compatibilityDate:'2025-10-01',
    compatibilityFlags:[],
    modules:[{type:'ESModule',path:'test-entry.mjs',contents:fixture},{type:'ESModule',path:'lms-gateway.mjs',contents:source}],
    bindings:{LMS_EDGE_TOKEN:'E'.repeat(40)},
  }));
  const site='https://app.vsph.in', path='/lms/api/auth/portal/';
  const a='A'.repeat(43), b='B'.repeat(43);
  const headers={'CF-Connecting-IP':'203.0.113.17',Origin:site,Cookie:'portal_session=private; lms_portal_attempt='+a+'; lms_portal_complete='+b};
  const request=async (suffix,method='GET',extra={})=>mf.dispatchFetch(site+suffix,{method,headers:{...headers,...extra},redirect:'manual'});
  try {
    const start=await request(path+'start/?organization_id=1');
    assert.equal(start.status,302);
    assert.equal(new URL(start.headers.get('Location')).pathname,'/portal-api/sso/authorize');
    assert.equal(start.headers.getSetCookie().length,2);
    assert.ok(start.headers.getSetCookie()[0].startsWith('lms_portal_attempt='+a));
    assert.ok(start.headers.getSetCookie()[1].startsWith('lms_portal_complete=;'));
    assert.equal(start.headers.get('Referrer-Policy'),'no-referrer');
    assert.equal(start.headers.get('Cache-Control'),'private, no-store');
    const callback=await request(path+'callback/?code='+b+'&state='+a);
    assert.equal(callback.status,302);
    assert.equal(callback.headers.get('Location'),site+'/lms/portal-login');
    assert.equal(callback.headers.getSetCookie().length,2);
    assert.ok(callback.headers.getSetCookie()[1].startsWith('lms_portal_complete='+b));
    const complete=await request(path+'complete/','POST');
    assert.equal(complete.status,200);
    assert.equal(complete.headers.getSetCookie().length,1);
    assert.ok(complete.headers.getSetCookie()[0].startsWith('lms_portal_complete=;'));
    const native=await request('/lms/api/users/me/','GET',{Authorization:'Bearer native'});
    assert.equal(native.status,200);
    assert.deepEqual(native.headers.getSetCookie(),[]);
  } finally {
    await mf.dispose();
  }
});
