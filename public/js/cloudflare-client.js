/* Compatibility layer for the Supabase methods used by the original v2 UI. */
(()=> {
 const API=(window.APP_CONFIG?.API_BASE||"")+"/api", KEY="nxt_session";
 const token=()=>localStorage.getItem(KEY)||"";
 async function call(path,body,method="POST"){
  const h={"Accept":"application/json"}; if(token())h.Authorization="Bearer "+token();
  if(body!==undefined)h["Content-Type"]="application/json";
  const r=await fetch(API+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
  let j={};try{j=await r.json()}catch{}
  if(!r.ok)throw Object.assign(new Error(j.error||"Request failed"),{status:r.status});return j;
 }
 const authListeners=new Set();let current=null;
 const auth={
  async getSession(){if(!token())return {data:{session:null}};try{let j=await call("/auth/me");current={access_token:token(),user:j.user};return {data:{session:current}}}catch(e){if(e.status===401)localStorage.removeItem(KEY);return {data:{session:null}}}},
  onAuthStateChange(fn){authListeners.add(fn);return {data:{subscription:{unsubscribe:()=>authListeners.delete(fn)}}}},
  async signInWithPassword(v){try{let j=await call("/auth/login",v);localStorage.setItem(KEY,j.access_token);current={access_token:j.access_token,user:j.user};authListeners.forEach(f=>f("SIGNED_IN",current));return {data:{user:j.user,session:current},error:null}}catch(error){return {data:{user:null,session:null},error}}},
  async signUp(v){try{let j=await call("/auth/register",{email:v.email,password:v.password,display_name:v.options?.data?.display_name||""});localStorage.setItem(KEY,j.access_token);current={access_token:j.access_token,user:j.user};authListeners.forEach(f=>f("SIGNED_IN",current));return {data:{user:j.user,session:current},error:null}}catch(error){return {data:{user:null,session:null},error}}},
  async signOut(o){try{await call("/auth/logout",{scope:o?.scope||"local"})}catch{}localStorage.removeItem(KEY);current=null;authListeners.forEach(f=>f("SIGNED_OUT",null));return {error:null}},
  async updateUser(v){try{let j=await call("/auth/update",v);current={access_token:token(),user:j.user};authListeners.forEach(f=>f("USER_UPDATED",current));return {data:{user:j.user},error:null}}catch(error){return {data:{user:null},error}}},
  async resetPasswordForEmail(email){try{await call("/auth/forgot",{email});return {data:{},error:null}}catch(error){return {data:{},error}}}
 };
 class Q {
  constructor(table){this.t=table;this.a="select";this.cols="*";this.filters=[];this.orders=[];this.max=1000;this.payload=null;this.mode="";this.opts={}}
  select(c="*",o={}){this.cols=c;this.opts=o;return this}
  insert(v){this.a="insert";this.payload=v;return this}
  update(v){this.a="update";this.payload=v;return this}
  delete(){this.a="delete";return this}
  eq(c,v){this.filters.push([c,"eq",v]);return this}
  neq(c,v){this.filters.push([c,"neq",v]);return this}
  is(c,v){this.filters.push([c,"is",v]);return this}
  lt(c,v){this.filters.push([c,"lt",v]);return this}
  gt(c,v){this.filters.push([c,"gt",v]);return this}
  order(c,o={}){this.orders.push([c,o.ascending===false?"desc":"asc"]);return this}
  limit(n){this.max=n;return this}
  single(){this.mode="single";return this}
  maybeSingle(){this.mode="maybe";return this}
  then(ok,no){return this.run().then(ok,no)}
  async run(){try{
   const j=await call("/db",{table:this.t,action:this.a,columns:this.cols,filters:this.filters,orders:this.orders,limit:this.max,payload:this.payload,count:this.opts.count||null,head:!!this.opts.head});
   let data=j.data;if(this.mode==="single"){if(!data?.length)throw Error("No row returned");data=data[0]}if(this.mode==="maybe")data=data?.[0]||null;
   return {data,error:null,count:j.count??null}
  }catch(error){return {data:null,error,count:null}}}
 }
 // "Realtime" by polling: one timer per channel; the first round only records what already exists.
 class Channel {
  constructor(){this.handlers=[];this.timer=null;this.seen=new Map();this.busy=false}
  on(type,filter,cb){this.handlers.push({type,filter,cb});return this}
  subscribe(cb){cb?.("SUBSCRIBED");const hs=this.handlers.filter(h=>h.type==="postgres_changes");if(hs.length){this.poll(hs);this.timer=setInterval(()=>this.poll(hs),4000)}return this}
  async poll(hs){
   if(this.busy||!token()||(this.seen.size&&document.hidden))return;this.busy=true;
   try{for(const table of new Set(hs.map(h=>h.filter.table))){
    const j=await call("/db",{table,action:"select",columns:"*",filters:[],orders:[["created_at","desc"]],limit:300});
    const old=this.seen.get(table),next=new Map();
    for(const row of (j.data||[]).reverse()){
     const sig=JSON.stringify(row);next.set(row.id,sig);if(!old)continue;
     const event=!old.has(row.id)?"INSERT":old.get(row.id)!==sig?"UPDATE":null;
     if(event)hs.filter(h=>h.filter.table===table&&h.filter.event===event).forEach(h=>h.cb({eventType:event,new:row}));
    }
    this.seen.set(table,next);
   }}catch{}finally{this.busy=false}
  }
  send(){return Promise.resolve("ok")}
  presenceState(){return {}}
  track(){return Promise.resolve("ok")}
  unsubscribe(){clearInterval(this.timer);return Promise.resolve("ok")}
 }
 const storage={from(bucket){return {
  async upload(path,file){try{const j=await call("/imagekit-auth",{});const form=new FormData();form.append("file",file);form.append("fileName",path.split("/").pop()||"upload");form.append("publicKey",j.publicKey);form.append("signature",j.signature);form.append("expire",j.expire);form.append("token",j.token);form.append("folder",bucket);const r=await fetch("https://upload.imagekit.io/api/v1/files/upload",{method:"POST",body:form});const d=await r.json();if(!r.ok)throw Error(d.message||"Upload failed");return {data:{path:d.url,fullPath:d.url},error:null}}catch(error){return {data:null,error}}},
  getPublicUrl(path){return {data:{publicUrl:path}}},async remove(){return {data:[],error:null}}
 }}};
 window.nxtClient={auth,from:t=>new Q(t),channel:()=>new Channel(),removeChannel:c=>c.unsubscribe(),storage};
})();
