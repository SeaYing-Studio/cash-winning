/* 数据层：localStorage 持久化，接口与正式版 Oracle 表一一对应 */
(function(){
  const KEY='lotto_tool_v3';

  function clone(o){return JSON.parse(JSON.stringify(o))}

  /** V0.7 兼容旧数据：倍数取整、「纪念日尾数」→「本次种子数」、补齐 seed 规则 */
  function migrateRules(d){
    const def=window.Lucky?window.Lucky.DEFAULT_RULES:[];
    if(!Array.isArray(d.luckyRules)||!d.luckyRules.length){d.luckyRules=clone(def);return d}
    d.luckyRules=d.luckyRules.map(r=>({...r,weight:Math.max(0,Math.min(10,Math.round(Number(r.weight)||0)))}));
    const old=d.luckyRules.find(r=>r.name==='纪念日尾数');
    if(old){old.name='本次种子数';old.key='seed'}
    if(!d.luckyRules.some(r=>r.key==='seed')){
      const s=def.find(r=>r.key==='seed');
      if(s)d.luckyRules.push(clone(s));
    }
    return d;
  }

  /** V0.8 兼容旧本地数据：给示例开奖数据补一份通报，打开即可看到通报版式 */
  function migrateNotice(d){
    if(!window.SEED_NOTICE||!Array.isArray(d.draws)||d.draws.some(x=>x.notice))return d;
    const one=d.draws.find(x=>x.gameCode==='ssq');
    if(one){one.notice=clone(window.SEED_NOTICE);if(!one.drawDate)one.drawDate=window.SEED_NOTICE.drawDate;if(!one.source)one.source='CWL（示例）'}
    return d;
  }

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
          return migrateNotice(migrateRules(d));
        }
      }
    }catch(e){}
    const s=clone(window.SEED);
    if(!s.scans)s.scans=[];
    if(!s.lucky)s.lucky=[];
    if(!s.luckyRules)s.luckyRules=window.Lucky?clone(window.Lucky.DEFAULT_RULES):[];
    if(!s.luckyGens)s.luckyGens=[];
    migrateNotice(migrateRules(s));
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
