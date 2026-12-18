export function createDb(url,key,request=fetch) {
  if(!url || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url)) throw Error('Database is not configured');
  const root=url.replace(/\/$/,'')+'/rest/v1/';
  const headers={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
  if(!key.startsWith('sb_secret_')) headers.Authorization='Bearer '+key;
  async function run(table,{method='GET',query={},body}={}) {
    const res=await request(root+table+'?'+new URLSearchParams(query),{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
    if(!res.ok) throw Error('DB request failed: '+res.status);
    return res.status===204?null:res.json();
  }
  return {
    list:(table,query)=>run(table,{query}),
    insert:(table,body)=>run(table,{method:'POST',body}),
    update:(table,query,body)=>run(table,{method:'PATCH',query,body}),
    remove:(table,query)=>run(table,{method:'DELETE',query}),
    rate:(key,limit)=>run('rpc/edu_check_rate',{method:'POST',body:{p_key:key,p_limit:limit}})
  };
}
