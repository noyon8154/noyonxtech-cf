/* Compatibility layer for the Supabase methods used by the original v2 UI. */
(()=> {
 const API=(window.APP_CONFIG?.API_BASE||"")+"/api", KEY="nxt_session";
 const token=()=>localStorage.getItem(KEY)||"";
 async function call(path,body,method="POST"){
  const h={"Accept":"application/json"}; if(token())h.Authorization="Bearer "+token();
  if(body!==undefined)h["Content-Type"]="application/json";
  const r=await fetch(API+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
  let j={};try{j=await r.json()}catch{}
  if(!r.ok)throw new Error(j.error||"Request failed");return j;
 }
 const authListeners=new Set();let current=null;
 const auth={
  async getSession(){if(!token())return {data:{session:null}};try{let j=await call("/auth/me");current={access_token:token(),user:j.user};return {data:{session:current}}}catch{localStorage.removeItem(KEY);return {data:{session:null}}}},
  onAuthStateChange(fn){authListeners.add(fn);return {data:{subscription:{unsubscribe:()=>authListeners.delete(fn)}}}},
  async signInWithPassword(v){try{let j=await call("/auth/login",v);localStorage.setItem(KEY,j.access_token);current={access_token:j.access_token,user:j.user};authListeners.forEach(f=>f("SIGNED_IN",current));return {data:{user:j.user,session:current},error:null}}catch(error){return {data:{user:null,session:null},error}}},
  async signUp(v){try{let j=await call("/auth/register",{email:v.email,password:v.password,display_name:v.options?.data?.display_name||""});localStorage.setItem(KEY,j.access_token);current={access_token:j.access_token,user:j.user};authListeners.forEach(f=>f("SIGNED_IN",current));return {data:{user:j.user,session:current},error:null}}catch(error){return {data:{user:null,session:null},error}}},
  async signOut(){try{await call("/auth/logout",{})}catch{}localStorage.removeItem(KEY);current=null;authListeners.forEach(f=>f("SIGNED_OUT",null));return {error:null}},
  async updateUser(v){try{let j=await call("/auth/update",v);return {data:{user:j.user},error:null}}catch(error){return {data:{user:null},error}}},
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
 class Channel {
  constructor(){this.handlers=[];this.timer=null;this.last=new Map()}
  on(type,filter,cb){this.handlers.push({type,filter,cb});return this}
  subscribe(cb){cb?.("SUBSCRIBED");this.handlers.forEach(h=>{if(h.type==="postgres_changes")this.poll(h)});return this}
  async poll(h){const table=h.filter?.table;if(!table)return;const run=async()=>{try{const j=await call("/db",{table,action:"select",columns:"*",filters:[],orders:[["created_at","asc"]],limit:500});const old=this.last.get(table)||new Map(),next=new Map();for(const row of j.data||[]){next.set(row.id,row);if(!old.has(row.id))h.cb({eventType:"INSERT",new:row,old:null});else if(JSON.stringify(old.get(row.id))!==JSON.stringify(row))h.cb({eventType:"UPDATE",new:row,old:old.get(row.id)})}this.last.set(table,next)}catch{}};await run();this.timer=setInterval(run,4000)}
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
