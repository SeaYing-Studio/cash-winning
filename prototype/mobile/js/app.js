/* 移动端应用层：复用上层 Engine / Store，5 个功能页 */
(function(){
  const {GAMES,match,fmtNums,decodeCode}=window.Engine;
  const {load,save,uid,now,clone}=window.Store;

  let DB=load();
  let page='scan';
  let curGame='ssq',selF=[],selB=[],entryResult=null;
  let scanDecodeResult=null;
  let expandedTicketId=null;
  const TITLE={scan:'扫码识票',entry:'号码录入',tickets:'历次录入',queries:'查询结果',stats:'统计报表'};

  function persist(){save(DB)}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function gameName(g){return GAMES[g]?GAMES[g].name:g}
  function getDraw(g,p){return DB.draws.find(d=>d.gameCode===g&&d.period===p)}
  function getTicket(id){return DB.tickets.find(t=>t.id===id)}
  function prizeText(p){return p&&p!==0?(typeof p==='number'?'¥'+p:'浮动'):'—'}

  /* ---------- 主题：默认浅色（第一版喜庆风），可切换并记忆 ---------- */
  const THEME_KEY='lotto_theme_v2';
  function applyTheme(t){
    document.documentElement.setAttribute('data-theme',t);
    const icon=document.getElementById('themeIcon');
    // 当前浅色时显示月亮（点击切到深色）；当前深色时显示太阳（点击切回浅色）
    if(icon)icon.setAttribute('href',t==='light'?'#i-moon':'#i-sun');
    try{localStorage.setItem(THEME_KEY,t)}catch(e){}
  }
  function toggleTheme(){
    const cur=document.documentElement.getAttribute('data-theme')||'light';
    applyTheme(cur==='light'?'dark':'light');
  }
  function initTheme(){
    let t='light';
    try{t=localStorage.getItem(THEME_KEY)||'light'}catch(e){}
    applyTheme(t==='dark'?'dark':'light');
  }
  window.toggleTheme=toggleTheme;
  initTheme();

  function openModal(title,body){
    document.getElementById('modalTitle').textContent=title;
    document.getElementById('modalBody').innerHTML=body;
    document.getElementById('mask').classList.add('show');
  }
  function closeModal(){document.getElementById('mask').classList.remove('show')}
  window.openModal=openModal;window.closeModal=closeModal;

  const PAGE_ORDER=['scan','entry','tickets','queries','stats'];
  function movePill(p){
    const pill=document.getElementById('tabPill');
    if(!pill)return;
    const n=PAGE_ORDER.length,i=PAGE_ORDER.indexOf(p);
    pill.style.width='calc((100% - 12px) / '+n+')';
    pill.style.transform='translateX(calc('+Math.max(i,0)+' * 100%))';
    pill.style.opacity=i<0?'0':'1';
  }
  function go(p){
    page=p;
    document.querySelectorAll('.page').forEach(x=>x.classList.remove('active'));
    const el=document.getElementById('page-'+p);if(el)el.classList.add('active');
    document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.page===p));
    document.getElementById('pageTitle').textContent=TITLE[p]||'';
    movePill(p);
    window.scrollTo(0,0);
    render();
  }
  document.querySelectorAll('[data-page]').forEach(el=>el.addEventListener('click',()=>go(el.dataset.page)));

  /* ---------- 扫码识票 ---------- */
  function renderScan(){
    document.getElementById('demoChips').innerHTML=window.DEMO_CODES.map((d,i)=>`<span class="chip" onclick="fillDemo(${i})">${esc(d.label)}</span>`).join('');
    document.getElementById('scanCount').textContent=DB.scans.length+' 条';
    document.getElementById('scanList').innerHTML=DB.scans.slice(0,10).map(s=>`
      <div class="rec-item">
        <div class="r1"><span class="code">${esc(s.rawCode)}</span><span class="time">${esc(s.scannedAt)}</span></div>
        <div class="r2">码制：${esc(s.codeType)} · <span class="badge ${s.decodedType==='未识别'?'b-gray':'b-info'}">${esc(s.decodedType)}</span></div>
      </div>`).join('')||'<div class="hint">暂无识票记录，试试上方演示码</div>';
    const box=document.getElementById('scanResult');
    if(!scanDecodeResult){box.innerHTML='<div class="alert a-info">点击演示码或输入码串后点「解析」。解码结果只作为票号留痕，<b>不是投注号码</b>。</div>';return}
    const d=scanDecodeResult;
    box.innerHTML=`<div class="decode-box">
      <div class="card-t">解码结果</div>
      <div class="kv"><div class="k">码制判别</div><div class="v">${esc(d.codeType)}</div><div class="k">解码类型</div><div class="v"><span class="badge ${d.decodedType==='未识别'?'b-gray':'b-info'}">${esc(d.decodedType)}</span></div><div class="k">说明</div><div class="v">${esc(d.note)}</div></div>
      <div class="raw">${esc(d.code)}</div>
      <div class="alert a-warn" style="margin:0">解码只能得到票号/序列号/特征码，<b>投注号码仍需手动录入</b>。</div>
      <div class="btn-row"><button class="btn btn-p" onclick="go('entry')">去录入号码 →</button></div>
    </div>`;
  }
  function doScan(){
    const v=document.getElementById('scanInput').value;
    const d=decodeCode(v);
    if(!d.ok){openModal('解析失败',`<p>${esc(d.msg)}</p>`);return}
    scanDecodeResult=d;
    DB.scans.unshift({id:uid(),rawCode:d.code,codeType:d.codeType,decodedType:d.decodedType,decodedText:d.code,scannedAt:now()});
    persist();renderScan();
  }
  function fillDemo(i){document.getElementById('scanInput').value=window.DEMO_CODES[i].code;doScan()}
  function openCamera(){
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){openModal('不支持','当前浏览器不支持摄像头，请用系统扫码枪，或粘贴码串。');return}
    const v=document.getElementById('cam');
    v.style.display='block';
    navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(s=>{
      v.srcObject=s;v.play().catch(()=>{});
      if('BarcodeDetector' in window){
        const bd=new BarcodeDetector();
        const tick=()=>{
          if(v.readyState>=2){
            bd.detect(v).then(codes=>{
              if(codes.length){document.getElementById('scanInput').value=codes[0].rawValue;doScan();s.getTracks().forEach(t=>t.stop());v.style.display='none'}
              else requestAnimationFrame(tick);
            }).catch(()=>requestAnimationFrame(tick));
          }else requestAnimationFrame(tick);
        };tick();
      }else{
        openModal('摄像头已开启','当前浏览器不支持自动识别条码，请手动抄录码串粘贴，或使用扫码枪。');
      }
    }).catch(()=>openModal('无法访问摄像头','请检查摄像头权限，或粘贴码串/用扫码枪。'));
  }
  window.doScan=doScan;window.fillDemo=fillDemo;window.openCamera=openCamera;

  /* ---------- 号码录入 ---------- */
  function ball(v,cfg,arr,hit,fn){
    const sel=arr.includes(v);
    const cls=['ball',cfg.cls,sel?'sel':'',hit!=null?(hit?'hit':'miss'):''].filter(Boolean).join(' ');
    return `<div class="${cls}" onclick="${fn}(${v})">${v}</div>`;
  }
  function renderBalls(el,cfg,arr,hits,fn){
    let h='';
    for(let i=cfg.min;i<=cfg.max;i++){
      const idx=arr.indexOf(i);
      const hit=(hits&&idx>=0)?hits[idx]:null;
      h+=ball(i,cfg,arr,hit,fn);
    }
    document.getElementById(el).innerHTML=h;
  }
  // 展示态球：中选实心、未中半透明、无外圈
  function showBalls(cfg,nums,hitFlags){
    return (nums||[]).map((n,i)=>{
      const st=hitFlags?(hitFlags[i]?'hit':'miss'):'plain';
      return `<div class="ball show ${cfg.cls} ${st}">${n}</div>`;
    }).join('');
  }
  function renderEntry(){
    document.getElementById('gameTabs').innerHTML=Object.keys(GAMES).map(k=>`<div class="game ${k===curGame?'on':''}" onclick="pickGame('${k}')">${GAMES[k].name}</div>`).join('');
    const g=GAMES[curGame];
    document.getElementById('frontLabel').textContent=g.front.label+'（选 '+g.front.n+' 个）';
    renderBalls('frontBalls',g.front,selF,null,'selFront');
    if(g.back){
      document.getElementById('backArea').style.display='';
      document.getElementById('backLabel').textContent=g.back.label+'（选 '+g.back.n+' 个）';
      renderBalls('backBalls',g.back,selB,null,'selBack');
    }else document.getElementById('backArea').style.display='none';
    document.getElementById('pickedHint').textContent='已选：'+g.front.label+' '+(selF.length?fmtNums(selF):'—')+(g.back?' ｜ '+g.back.label+' '+(selB.length?fmtNums(selB):'—'):'');
    const lv=g.levels.map(l=>`${l.name} ${l.c} → ${typeof l.amt==='number'?'¥'+l.amt:l.amt}`).join('；');
    document.getElementById('gameInfo').innerHTML=`<div class="k">号码构成</div><div class="v">${g.front.label} ${g.front.n} 个${g.back?' + '+g.back.label+' '+g.back.n+' 个':''}</div><div class="k">号码范围</div><div class="v">${g.front.min}–${g.front.max}${g.back?' / '+g.back.min+'–'+g.back.max:''}</div><div class="k">奖级规则</div><div class="v">${lv}</div>`;
    const box=document.getElementById('entryResult');
    if(!entryResult){box.innerHTML='';return}
    const r=entryResult;
    const mine=(r.m.hitF?`<div class="nums-row"><span class="lb">我的号</span><div class="balls tight">${showBalls(g.front,r.ticket.numbers.front,r.m.hitF)}${g.back?showBalls(g.back,r.ticket.numbers.back,r.m.hitB):''}</div></div>`:'');
    box.innerHTML=`<div class="result ${r.m.prize&&r.m.prize!==0?'win':''}">
      <div class="meta">开奖号码：${fmtNums(r.draw.front)}${r.draw.back&&r.draw.back.length?' / '+fmtNums(r.draw.back):''}</div>
      ${mine}
      <div class="lv">${esc(r.m.level)}</div><div class="amt">${prizeText(r.m.prize)}</div>
      <div class="meta">命中 ${esc(r.m.hit)} · ${esc(r.at)} · 仅供参考，以官方公布为准</div>
    </div>`;
  }
  function syncEntryInputs(){
    const p=document.getElementById('entryPeriod'),a=document.getElementById('entryAmount');
    if(p)window._entryPeriod=p.value;if(a)window._entryAmount=a.value;
  }
  function pickGame(k){curGame=k;selF=[];selB=[];entryResult=null;renderEntry()}
  function selFront(v){syncEntryInputs();toggleNum(selF,v,GAMES[curGame].front,'front');renderEntry()}
  function selBack(v){syncEntryInputs();toggleNum(selB,v,GAMES[curGame].back,'back');renderEntry()}
  function toggleNum(arr,v,cfg){
    const i=arr.indexOf(v);
    if(i>=0)arr.splice(i,1);
    else if(arr.length<cfg.n)arr.push(v);
    else openModal('超出数量',`<p>${cfg.label}最多选 ${cfg.n} 个。</p>`);
  }
  function clearEntry(){selF=[];selB=[];entryResult=null;const p=document.getElementById('entryPeriod');if(p)p.value='';renderEntry()}
  function readEntry(){
    syncEntryInputs();
    const g=GAMES[curGame];
    const period=(window._entryPeriod||'').trim();
    if(!period){openModal('提示','请填写期号');return null}
    if(selF.length!==g.front.n){openModal('提示',`${g.front.label}需选 ${g.front.n} 个，当前 ${selF.length} 个`);return null}
    if(g.back&&selB.length!==g.back.n){openModal('提示',`${g.back.label}需选 ${g.back.n} 个，当前 ${selB.length} 个`);return null}
    return {period,amount:window._entryAmount||'2'};
  }
  function makeTicket(v){return {id:uid(),gameCode:curGame,period:v.period,numbers:{front:[...selF],back:[...selB]},amount:v.amount,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:now(),note:''}}
  function saveTicket(){
    const v=readEntry();if(!v)return;
    DB.tickets.unshift(makeTicket(v));persist();openModal('已保存','<p>号码已保存到「历次录入」。</p>');clearEntry();
  }
  function saveAndQuery(){
    const v=readEntry();if(!v)return;
    const d=getDraw(curGame,v.period);
    if(!d){openModal('暂无开奖数据','<p>本地没有该期开奖数据，无法匹配。可先用「仅保存」记录号码，待开奖数据录入后再到「历次录入」查询。</p>');return}
    const t=makeTicket(v);DB.tickets.unshift(t);
    const m=match(t,d);
    DB.queries.unshift({id:uid(),ticketId:t.id,gameCode:curGame,period:v.period,drawNumbers:d.numbers,hit:m.hit,level:m.level,prize:m.prize,queriedAt:now()});
    persist();entryResult={m,draw:d.numbers,ticket:t,at:now()};renderEntry();
  }
  window.pickGame=pickGame;window.selFront=selFront;window.selBack=selBack;window.clearEntry=clearEntry;window.saveTicket=saveTicket;window.saveAndQuery=saveAndQuery;

  /* ---------- 历次录入 ---------- */
  function renderTickets(){
    const fg=document.getElementById('filterGame'),fp=document.getElementById('filterPeriod');
    if(fg&&!fg.options.length)fg.innerHTML='<option value="">全部彩种</option>'+Object.keys(GAMES).map(k=>`<option value="${k}">${GAMES[k].name}</option>`).join('');
    const gf=fg?fg.value:'',pf=fp?fp.value.trim():'';
    const list=DB.tickets.filter(t=>(!gf||t.gameCode===gf)&&(!pf||t.period.indexOf(pf)>=0));
    document.getElementById('ticketList').innerHTML=list.map(t=>{
      const g=GAMES[t.gameCode];
      const qs=DB.queries.filter(q=>q.ticketId===t.id),last=qs[0];
      const mine='<div class="balls tight">'+showBalls(g.front,t.numbers.front)+(g.back?showBalls(g.back,t.numbers.back):'')+'</div>';
      let detail='';
      if(expandedTicketId===t.id&&last){
        const m=match(t,{numbers:last.drawNumbers});
        const mineHit='<div class="balls tight">'+showBalls(g.front,t.numbers.front,m.hitF)+(g.back?showBalls(g.back,t.numbers.back,m.hitB):'')+'</div>';
        const draw='<div class="balls tight">'+showBalls(g.front,last.drawNumbers.front,m.hitF)+(g.back?showBalls(g.back,last.drawNumbers.back,m.hitB):'')+'</div>';
        detail=`<div class="detail-box">
          <div class="nums-row"><span class="lb">我的号</span>${mineHit}</div>
          <div class="nums-row"><span class="lb">开奖号</span>${draw}</div>
          <div class="dres"><span class="lv">${esc(last.level)}</span> <span class="prize">${prizeText(last.prize)}</span><div class="hint">${esc(last.hit)} · ${esc(last.queriedAt)}</div></div>
        </div>`;
      }
      return `<div class="rec-card">
        <div class="top"><span class="gname">${gameName(t.gameCode)}</span><span class="period">${esc(t.period)} · ¥${esc(t.amount)}</span></div>
        <div class="nums"><div class="nums-row"><span class="lb">我的号</span>${mine}</div></div>
        <div class="bottom">
          <div class="result-mini">${last?`<span class="badge ${last.prize&&last.prize!==0?'b-win':'b-gray'}">${esc(last.level)}</span>`:'<span class="hint" style="margin:0">未查询</span>'}</div>
          <div class="ops">
            <button class="btn btn-sm" onclick="toggleDetail('${t.id}')">${expandedTicketId===t.id?'收起':'详情'}</button>
            <button class="btn btn-sm" onclick="requery('${t.id}')"><svg class="ic14"><use href="#i-refresh"/></svg>查询</button>
            <button class="btn btn-sm" onclick="delTicket('${t.id}')"><svg class="ic14"><use href="#i-trash"/></svg></button>
          </div>
        </div>
        ${detail}
      </div>`;
    }).join('')||'<div class="card"><div class="hint" style="text-align:center;padding:18px 0">暂无录入记录，到「号码录入」添加</div></div>';
  }
  function toggleDetail(id){expandedTicketId=expandedTicketId===id?null:id;renderTickets()}
  function requery(id){
    const t=getTicket(id),d=getDraw(t.gameCode,t.period);
    if(!d){openModal('暂无开奖数据','<p>本地没有该期开奖数据，请先录入开奖数据（电脑版「开奖数据」页），再回来查询。</p>');return}
    const m=match(t,d);
    DB.queries.unshift({id:uid(),ticketId:t.id,gameCode:t.gameCode,period:t.period,drawNumbers:d.numbers,hit:m.hit,level:m.level,prize:m.prize,queriedAt:now()});
    persist();expandedTicketId=id;renderTickets();
  }
  function delTicket(id){
    if(!confirm('删除这张票？相关查询结果也会一并删除'))return;
    DB.tickets=DB.tickets.filter(t=>t.id!==id);DB.queries=DB.queries.filter(q=>q.ticketId!==id);
    if(expandedTicketId===id)expandedTicketId=null;persist();renderTickets();
  }
  window.renderTickets=renderTickets;window.toggleDetail=toggleDetail;window.requery=requery;window.delTicket=delTicket;

  /* ---------- 查询结果 ---------- */
  function getHit(q){
    const t=getTicket(q.ticketId);
    if(!t)return {my:{front:[],back:[]},hitF:[],hitB:[]};
    const m=match(t,{numbers:q.drawNumbers});
    return {my:t.numbers,hitF:m.hitF,hitB:m.hitB};
  }
  function renderQueries(){
    document.getElementById('queryCount').textContent=DB.queries.length+' 条';
    document.getElementById('queryList').innerHTML=DB.queries.map(q=>{
      const g=GAMES[q.gameCode];
      const {my,hitF,hitB}=getHit(q);
      const mine='<div class="balls tight">'+showBalls(g.front,my.front,hitF)+(g.back?showBalls(g.back,my.back,hitB):'')+'</div>';
      const draw='<div class="balls tight">'+showBalls(g.front,q.drawNumbers.front,hitF)+(g.back?showBalls(g.back,q.drawNumbers.back,hitB):'')+'</div>';
      return `<div class="rec-card">
        <div class="top"><span class="gname">${gameName(q.gameCode)}</span><span class="period">${esc(q.period)}</span></div>
        <div class="nums">
          <div class="nums-row"><span class="lb">我的号</span>${mine}</div>
          <div class="nums-row"><span class="lb">开奖号</span>${draw}</div>
        </div>
        <div class="bottom">
          <div class="result-mini"><span class="badge ${q.prize&&q.prize!==0?'b-win':'b-gray'}">${esc(q.level)}</span><span class="prize">${prizeText(q.prize)}</span><span class="hint" style="margin:0">${esc(q.hit)}</span></div>
          <span class="period">${esc(q.queriedAt)}</span>
        </div>
      </div>`;
    }).join('')||'<div class="card"><div class="hint" style="text-align:center;padding:18px 0">暂无查询记录</div></div>';
  }

  /* ---------- 统计报表 ---------- */
  function bars(el,data){
    const max=Math.max(1,...data.map(d=>d.v));
    document.getElementById(el).innerHTML=data.map(d=>`<div class="bar-row"><span class="bl">${esc(d.k)}</span><div class="bar-track"><div class="bar-fill" style="width:${(d.v/max*100).toFixed(1)}%"></div></div><span class="bar-val">${d.v}</span></div>`).join('')||'<div class="hint">暂无数据</div>';
  }
  function renderStats(){
    const wins=DB.queries.filter(q=>q.prize&&q.prize!==0).length;
    const amount=DB.tickets.reduce((s,t)=>s+(parseFloat(t.amount)||0),0);
    const cash=DB.queries.reduce((s,q)=>s+(typeof q.prize==='number'?q.prize:0),0);
    const cards=[{c:'c1',icon:'i-in',lb:'累计录入',num:DB.tickets.length,sub:'张票'},{c:'c2',icon:'i-db',lb:'累计投入',num:'¥'+amount,sub:'元'},{c:'c3',icon:'i-check',lb:'中奖次数',num:wins,sub:'次'},{c:'c4',icon:'i-chart',lb:'固定奖金',num:'¥'+cash,sub:'元（不含浮动）'}];
    document.getElementById('statCards').innerHTML=cards.map(k=>`<div class="stat ${k.c}"><div class="stat-ic"><svg class="ic18"><use href="#${k.icon}"/></svg></div><div class="lb">${k.lb}</div><div class="num">${k.num}</div><div class="sub">${k.sub}</div></div>`).join('');
    const byGame={};DB.tickets.forEach(t=>{byGame[t.gameCode]=(byGame[t.gameCode]||0)+1});
    const prizeBy={};DB.queries.forEach(q=>{if(typeof q.prize==='number')prizeBy[q.gameCode]=(prizeBy[q.gameCode]||0)+q.prize});
    bars('gameBars',Object.keys(byGame).map(k=>({k:gameName(k),v:byGame[k]})));
    bars('prizeBars',Object.keys(prizeBy).map(k=>({k:gameName(k),v:prizeBy[k]})));
  }
  function exportData(){
    const blob=new Blob([JSON.stringify(DB,null,2)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='lotto-backup-'+now().slice(0,10)+'.json';a.click();URL.revokeObjectURL(a.href);
  }
  function importData(el){
    const f=el.files[0];if(!f)return;
    const r=new FileReader();
    r.onload=()=>{try{const d=JSON.parse(r.result);if(!d.tickets||!d.draws||!d.queries)throw 0;DB=d;if(!DB.scans)DB.scans=[];persist();alert('导入成功');render()}catch(e){alert('文件格式不正确')}};
    r.readAsText(f);el.value='';
  }
  window.exportData=exportData;window.importData=importData;

  function render(){
    if(page==='scan')renderScan();
    else if(page==='entry')renderEntry();
    else if(page==='tickets')renderTickets();
    else if(page==='queries')renderQueries();
    else if(page==='stats')renderStats();
  }
  // 跨端同步：另一端改动数据后，本端收到通知即刷新
  window.addEventListener('storage',e=>{if(e.key===window.Store.KEY){DB=load();render()}});

  go('scan');
})();
