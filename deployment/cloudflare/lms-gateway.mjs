// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0
// Company LMS gateway. Only the ASSETS binding is used for browser files.
const SITE = 'https://app.vsph.in';
const API = 'https://vsph-lms-api.onrender.com';
const GET = new Set(['GET','HEAD']);
const methods = new Set(['GET','HEAD','OPTIONS','POST','PUT','PATCH','DELETE']);
const common = { 'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin' };
const cacheOff = { ...common, 'Cache-Control':'private, no-store' };
const portalHeaders = { ...cacheOff, 'Referrer-Policy':'no-referrer' };
const error=(code, portal=false)=> new Response(null,{status:code,headers:portal?portalHeaders:cacheOff});
const prefixes=['assets','branding','static','media','api','healthz'];
const portalPath='/lms/api/auth/portal/';
const cookieNames={ attempt:'lms_portal_attempt', complete:'lms_portal_complete' };
const portalRoutes=new Map([
  [portalPath+'start/', {method:'GET',receive:null,send:{[cookieNames.attempt]:300,[cookieNames.complete]:0}}],
  [portalPath+'callback/', {method:'GET',receive:cookieNames.attempt,send:{[cookieNames.attempt]:0,[cookieNames.complete]:60}}],
  [portalPath+'complete/', {method:'POST',receive:cookieNames.complete,send:{[cookieNames.complete]:0}}],
]);
const opaque=/^[A-Za-z0-9_-]{43}$/;
const orgID=/^[1-9][0-9]{0,15}$/;

// Only the single path-scoped cookie needed by the exact endpoint is sent.
// Reject ambiguous copies rather than relying on a first/last cookie parser.
function receiveCookie(raw, name) {
  if(!name||!raw) return null;
  const values=raw.split(';').map(v=>v.trim()).filter(v=>v.split('=',1)[0].trim()===name);
  if(!values.length) return null;
  if(values.length!==1||!values[0].startsWith(name+'=')||!opaque.test(values[0].slice(name.length+1))) throw new Error('invalid cookie');
  return values[0];
}

// Cloudflare exposes getAll for individual Set-Cookie lines; Node exposes
// getSetCookie. Never split a combined header on commas (Expires contains one).
function cookieLines(headers) {
  if(typeof headers.getAll==='function') return headers.getAll('Set-Cookie');
  if(typeof headers.getSetCookie==='function') return headers.getSetCookie();
  if(headers.has('Set-Cookie')) throw new Error('cannot inspect cookies');
  return [];
}

function sendCookies(from, to, route, redirect) {
  const seen=new Set();
  for(const line of cookieLines(from)) {
    const [pair,...parts]=line.split(';').map(v=>v.trim());
    const index=pair.indexOf('='), name=pair.slice(0,index), value=pair.slice(index+1);
    if(index<0||!Object.hasOwn(route.send,name)) continue;
    if(seen.has(name)) throw new Error('duplicate cookie');
    seen.add(name);
    const attrs=new Map();
    for(const part of parts) {
      const cut=part.indexOf('='), key=(cut<0?part:part.slice(0,cut)).toLowerCase();
      if(attrs.has(key)) throw new Error('duplicate attribute');
      attrs.set(key,cut<0?'':part.slice(cut+1));
    }
    const age=attrs.get('max-age');
    if(attrs.has('domain')||attrs.get('path')!==portalPath||attrs.get('samesite')?.toLowerCase()!=='lax') throw new Error('cookie scope');
    // Django's deletion cookie has Max-Age=0 and may omit Secure/HttpOnly.
    // Reissue it with the same host-only scope and fixed protective attributes.
    if(age==='0'&&(value===''||value==='""')) {
      if(redirect&&route.send[name]!==0) throw new Error('missing handoff token');
      to.append('Set-Cookie',name+'=; Max-Age=0; Path='+portalPath+'; Secure; HttpOnly; SameSite=Lax');
    } else {
      if(!redirect||route.send[name]===0||age!==String(route.send[name])||!opaque.test(value)||attrs.get('secure')!==''||attrs.get('httponly')!=='') throw new Error('invalid cookie');
      to.append('Set-Cookie',name+'='+value+'; Max-Age='+age+'; Path='+portalPath+'; Secure; HttpOnly; SameSite=Lax');
    }
  }
  if(redirect&&seen.size!==Object.keys(route.send).length) throw new Error('incomplete handoff');
}

function portalLocation(loc, requestURL, path) {
  if(loc.origin!==SITE||loc.username||loc.password||loc.hash) throw new Error('invalid redirect');
  if(path===portalPath+'callback/') {
    if(loc.pathname!=='/lms/portal-login'||loc.search) throw new Error('invalid callback redirect');
  } else if(path===portalPath+'start/') {
    const expected={response_type:'code',client_id:'vsph-lms',redirect_uri:SITE+portalPath+'callback/',code_challenge_method:'S256'};
    const q=loc.searchParams, org=q.get('organization_id');
    if(loc.pathname!=='/portal-api/sso/authorize'||q.size!==7||
      Object.entries(expected).some(([k,v])=>q.getAll(k).length!==1||q.get(k)!==v)||
      q.getAll('state').length!==1||!opaque.test(q.get('state')||'')||
      q.getAll('code_challenge').length!==1||!opaque.test(q.get('code_challenge')||'')||
      q.getAll('organization_id').length!==1||!orgID.test(org||'')||
      requestURL.searchParams.size!==1||requestURL.searchParams.get('organization_id')!==org) throw new Error('invalid authorize redirect');
  } else throw new Error('unexpected redirect');
  return loc.href;
}
export async function handle(req, env, doFetch=fetch) {
  const u=new URL(req.url), p=u.pathname;
  if(u.origin!==SITE||!/^\/(?:lms|LMS)(?:\/|$)/.test(p)) return error(404);
  if (!methods.has(req.method)) return error(405);
  if(/%(?:2f|5c|00|25)/i.test(p)||p.includes('//')) return error(404);
  if (p==='/lms'||p==='/LMS'||p.startsWith('/LMS/')) {
    if(!GET.has(req.method)) return error(404);
    const target=SITE+(p.length===4?'/lms/':'/lms'+p.slice(4))+u.search;
    return new Response(null,{status:307,headers:{...cacheOff,Location:target}});
  }
  if(p.startsWith('/lms/api/')) {
    const portal=portalRoutes.get(p);
    if(portal&&req.method!==portal.method) return error(405,true);
    if(!env.LMS_EDGE_TOKEN||env.LMS_EDGE_TOKEN.length<32) return error(503,!!portal);
    const peer=req.headers.get('CF-Connecting-IP');
    if(!peer||!/^[0-9A-Fa-f:.]{2,45}$/.test(peer)) return error(503,!!portal);
    const origin=req.headers.get('Origin');
    if(origin&&origin!==SITE) return error(403,!!portal);
    if(p===portalPath+'complete/'&&(origin!==SITE||req.headers.has('Authorization'))) return error(403,true);
    const headers=new Headers();
    for(const name of ['Accept','Accept-Language','Content-Type','If-Match','If-None-Match','Range']) {
      const value=req.headers.get(name); if (value) headers.set(name,value);
    }
    // Ordinary LMS APIs remain JWT-only. Never forward portal/CRM/session/CSRF
    // cookies; the three explicit handoff routes have their own scoped cookie.
    const bearer=req.headers.get('Authorization');
    if(!portal&&bearer&&/^Bearer [^\s,]+$/i.test(bearer)) headers.set('Authorization',bearer);
    if(portal) {
      try {
        const cookie=receiveCookie(req.headers.get('Cookie'),portal.receive);
        if(cookie) headers.set('Cookie',cookie);
      } catch {return error(400,true);}
    }
    if(origin) headers.set('Origin',SITE);
    headers.set('X-LMS-Edge-Token',env.LMS_EDGE_TOKEN);
    headers.set('X-LMS-Client-IP',peer);
    const upstream=new URL(API); upstream.pathname=p; upstream.search=u.search;
    let res;
    try { res=await doFetch(upstream.href,{method:req.method,headers,body:GET.has(req.method)?null:req.body,
      redirect:'manual',cache:'no-store',cf:{cacheEverything:false}}); } catch {return error(502,!!portal);}
    const h = new Headers(portal?portalHeaders:cacheOff);
    for(const name of ['Content-Type','Content-Disposition','Content-Range','Accept-Ranges','Allow','Retry-After','WWW-Authenticate','ETag','Vary','Content-Language']) {
      const v=res.headers.get(name); if(v) h.set(name,v);
    }
    if(portal) {
      try {
        if(res.status>=300&&res.status<400) {
          if(res.status!==302||!res.headers.has('Location')) throw new Error('invalid redirect status');
          h.set('Location',portalLocation(new URL(res.headers.get('Location'),upstream.href),u,p));
        }
        sendCookies(res.headers,h,portal,res.status===302);
      } catch {return error(502,true);}
    } else if(res.status>=300&&res.status<400&&res.headers.has('Location')){
      let loc;try{loc=new URL(res.headers.get('Location'),upstream.href);}catch{return error(502);}
      if(![API,SITE].includes(loc.origin)||!loc.pathname.startsWith('/lms/api/')||loc.username||loc.password) return error(502);
      h.set('Location',SITE+loc.pathname+loc.search+loc.hash);
    }
    return new Response(GET.has(req.method)&&req.method==='HEAD'?null:res.body,{status:res.status,headers:h});
  }
  if(!GET.has(req.method)) return error(404);
  let key=p.slice(4);
  const first=key.split('/')[1];
  if(prefixes.includes(first)){
    if(first==='media'||first==='api'||first==='healthz'||key==='/' + first||key.endsWith('/')) return error(404);
  } else if(key!=='/index.html'){
    key='/index.html';
  }
  // HTML handling is disabled on the binding: explicit /index.html is served
  // without a redirect, and a missing static object is never replaced by HTML.
  const assetURL=new URL(SITE); assetURL.pathname=key;
  const res=await env.ASSETS.fetch(new Request(assetURL,{method:req.method}));
  if(!res.ok) return error(res.status===404?404:502);
  const h=new Headers(res.headers);
  h.set('Cache-Control',first==='assets'?'public, max-age=31536000, immutable':'no-cache');
  for(const [k,v] of Object.entries(common)) h.set(k,v);
  if(p==='/lms/portal-login') for(const [k,v] of Object.entries(portalHeaders)) h.set(k,v);
  h.set('X-Frame-Options','SAMEORIGIN');
  return new Response(req.method==='HEAD'?null:res.body,{status:res.status,headers:h});
}
export default {fetch:(req,env)=>handle(req,env)};
