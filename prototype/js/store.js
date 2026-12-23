/* 数据层：localStorage 持久化，接口与正式版 Oracle 表一一对应 */
(function(){
  const KEY='lotto_tool_v3';

  function clone(o){return JSON.parse(JSON.stringify(o))}

  function load(){
    try{
      const raw=localStorage.getItem(KEY);
      if(raw){
        const d=JSON.parse(raw);
        if(d&&Array.isArray(d.tickets)&&Array.isArray(d.draws)&&Array.isArray(d.queries)){
          if(!d.scans)d.scans=[];
          if(!d.lucky)d.lucky=[];
          if(!d.luckyRules)d.luckyRules=window.Lucky?clone(window.Lucky.DEFAULT_RULES):[];
          if(!d.luckyGens)d.luckyGens=[];
          return d;
        }
      }
    }catch(e){}
    const s=clone(window.SEED);
    if(!s.scans)s.scans=[];
    if(!s.lucky)s.lucky=[];
    if(!s.luckyRules)s.luckyRules=window.Lucky?clone(window.Lucky.DEFAULT_RULES):[];
    if(!s.luckyGens)s.luckyGens=[];
    localStorage.setItem(KEY,JSON.stringify(s));
    return s;
  }

  function save(d){localStorage.setItem(KEY,JSON.stringify(d))}

  function uid(){return 'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}

  function now(){
    const d=new Date();
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  }

  window.Store={KEY,load,save,uid,now,clone};
})();
