/* 应用层：页面渲染与交互 */
(function(){
  const {GAMES,match,fmtNums,decodeCode}=window.Engine;
  const {load,save,uid,now,clone}=window.Store;

  let DB=load();
  let page='dashboard';
  let curGame='ssq',selF=[],selB=[],entryPeriod='',entryAmount='2',entryResult=null;
  let drawGame='ssq',drawSelF=[],drawSelB=[],drawPeriod='',editDrawId=null;
  let periodMode='auto',drawMonth='';
  let scanDecodeResult=null;
  let expandedTicketId=null;

  function persist(){save(DB)}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function gameName(g){return GAMES[g]?GAMES[g].name:g}
  function getDraw(g,p){return DB.draws.find(d=>d.gameCode===g&&d.period===p)}
  function getTicket(id){return DB.tickets.find(t=>t.id===id)}
  function prizeText(p){return p&&p!==0?(typeof p==='number'?'¥'+p:'浮动'):'—'}

  function go(p){
    page=p;
    document.querySelectorAll('.page').forEach(x=>x.classList.remove('active'));
    const el=document.getElementById('page-'+p);if(el)el.classList.add('active');
    document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.page===p));
    document.querySelectorAll('.top-nav span').forEach(x=>x.classList.toggle('on',x.dataset.page===p));
    render();
  }
  document.querySelectorAll('[data-page]').forEach(el=>el.addEventListener('click',()=>go(el.dataset.page)));

  function openModal(title,body){
    document.getElementById('modalTitle').textContent=title;
    document.getElementById('modalBody').innerHTML=body;
    document.getElementById('mask').classList.add('show');
  }
  function closeModal(){document.getElementById('mask').classList.remove('show')}
  window.openModal=openModal;window.closeModal=closeModal;

  /* ---------- 工作台 ---------- */
  function renderDashboard(){
    const wins=DB.queries.filter(q=>q.prize&&q.prize!==0).length;
    const cash=DB.queries.reduce((s,q)=>s+(typeof q.prize==='number'?q.prize:0),0);
    const kpis=[
      {c:'c1',lb:'累计录入票数',num:DB.tickets.length,sub:'张票已保存',ic:'i-db'},
      {c:'c2',lb:'查询次数',num:DB.queries.length,sub:'次匹配留痕',ic:'i-search'},
      {c:'c3',lb:'中奖票数',num:wins,sub:'次命中奖级',ic:'i-check'},
      {c:'c4',lb:'已中固定奖金',num:'¥'+cash,sub:'不含浮动奖',ic:'i-chart'}
    ];
    document.getElementById('kpis').innerHTML=kpis.map(k=>`<div class="stat ${k.c}"><div class="lb">${k.lb}</div><div class="num">${k.num}</div><div class="sub">${k.sub}</div><div class="ic"><svg class="ic20"><use href="#${k.ic}"/></svg></div></div>`).join('');
    const steps=[['① 选彩种录号码','点选/扫码解码'],['② 保存为一张票','录入即留痕'],['③ 匹配开奖号','按奖级规则'],['④ 查看历次结果','可多次查询']];
    document.getElementById('flow').innerHTML=steps.map((s,i)=>`<div class="flow-step ${i===0?'hot':''}"><div class="fn">${s[0]}</div><div class="fi">${s[1]}</div>${i<steps.length-1?'<span class="arrow">›</span>':''}</div>`).join('');
    const rows=DB.tickets.slice(0,5).map(t=>{
      const q=DB.queries.find(x=>x.ticketId===t.id);
      return `<tr><td>${gameName(t.gameCode)}</td><td>${esc(t.period)}</td><td class="mono">${fmtNums(t.numbers.front)}${t.numbers.back&&t.numbers.back.length?' / '+fmtNums(t.numbers.back):''}</td><td>${q?`<span class="badge ${q.prize&&q.prize!==0?'b-win':'b-gray'}">${esc(q.level)}</span>`:'<span class="badge b-gray">未查询</span>'}</td><td class="meta">${esc(t.createdAt)}</td></tr>`;
    }).join('');
    document.getElementById('recentTickets').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>结果</th><th>录入时间</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="meta">暂无数据</td></tr>'}</tbody>`;
  }

  /* ---------- 扫码解码台 ---------- */
  function renderScan(){
    document.getElementById('demoChips').innerHTML=window.DEMO_CODES.map((d,i)=>`<span class="chip" onclick="fillDemo(${i})">${esc(d.label)}</span>`).join('');
    document.getElementById('scanCount').textContent=DB.scans.length+' 条记录';
    const r=DB.scans.slice(0,8).map(s=>`<tr><td class="mono">${esc(s.rawCode.length>30?s.rawCode.slice(0,30)+'…':s.rawCode)}</td><td>${esc(s.codeType)}</td><td><span class="badge ${s.decodedType==='未识别'?'b-gray':'b-info'}">${esc(s.decodedType)}</span></td><td class="meta">${esc(s.scannedAt)}</td></tr>`).join('');
    document.getElementById('scanTable').innerHTML=`<thead><tr><th>原始码串</th><th>码制判别</th><th>解码类型</th><th>时间</th></tr></thead><tbody>${r||'<tr><td colspan="4" class="meta">暂无扫码记录，试试上方演示码</td></tr>'}</tbody>`;
    const box=document.getElementById('scanResult');
    if(!scanDecodeResult){box.innerHTML='<div class="alert a-info">点击演示码或输入码串后点「解析码串」。解码结果只作为票号留痕，<b>不是投注号码</b>。</div>';return}
    const d=scanDecodeResult;
    box.innerHTML=`<div class="decode-box">
      <div class="card-t">解码结果</div>
      <div class="meta">原始码串（长度 ${d.rawLength}）</div>
      <div class="raw">${esc(d.code)}</div>
      <div class="kv"><div class="k">码制判别</div><div class="v">${esc(d.codeType)}</div><div class="k">解码类型</div><div class="v"><span class="badge ${d.decodedType==='未识别'?'b-gray':'b-info'}">${esc(d.decodedType)}</span></div><div class="k">说明</div><div class="v">${esc(d.note)}</div></div>
      <div class="alert a-warn" style="margin-top:10px">官方未公开票面编码规范，解码只能得到票号/序列号/特征码。<b>投注号码仍需手动录入</b>（二期可做拍照 OCR 识别）。</div>
      <button class="btn btn-p" onclick="go('entry')">去录入号码 →</button>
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
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){openModal('不支持','当前浏览器不支持摄像头调用，请使用 Chrome/Edge，或直接用扫码枪/粘贴码串。');return}
    const v=document.getElementById('cam');
    v.style.display='block';
    navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(s=>{
      v.srcObject=s;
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
        openModal('摄像头已开启','当前浏览器不支持 BarcodeDetector 自动识别，请手动抄录码串粘贴到输入框，或使用扫码枪。');
      }
    }).catch(()=>openModal('无法访问摄像头','请检查摄像头权限，或直接使用扫码枪/粘贴码串。'));
  }
  window.doScan=doScan;window.fillDemo=fillDemo;window.openCamera=openCamera;

  /* ---------- 号码录入 ---------- */
  function ball(v,cfg,arr,hit,onclick){
    const sel=arr.includes(v);
    const cls=['ball',cfg.cls,sel?'sel':'',hit!=null?(hit?'hit':'miss'):''].filter(Boolean).join(' ');
    return `<div class="${cls}" onclick="${onclick}">${v}</div>`;
  }
  function renderBalls(el,cfg,arr,hits,fn){
    const total=cfg.max-cfg.min+1;
    const wrap=document.getElementById(el);
    // 号码多的前区（双色球红球33个 / 大乐透前区35个）折成三行显示，避免挤成一条长龙
    if(total>20){
      wrap.style.display='grid';
      wrap.style.gridTemplateColumns='repeat('+Math.ceil(total/3)+',30px)';
    }else{
      wrap.style.display='flex';
      wrap.style.gridTemplateColumns='';
    }
    let h='';
    for(let i=cfg.min;i<=cfg.max;i++){
      const idx=arr.indexOf(i);
      const hit=(hits&&idx>=0)?hits[idx]:null;
      h+=ball(i,cfg,arr,hit,fn+"("+i+")");
    }
    wrap.innerHTML=h;
  }
  // 结果展示用球：中选球实心、未中球半透明，无外圈；mine=我的号码，draw=开奖号
  function showBalls(cfg,nums,hitFlags){
    return (nums||[]).map((n,i)=>{
      const state=hitFlags?(hitFlags[i]?'hit':'miss'):'plain';
      const title=hitFlags?(hitFlags[i]?'中选':'未中'):'';
      return `<div class="ball show ${cfg.cls} ${state}" title="${title}">${n}</div>`;
    }).join('');
  }
  function getHit(q){
    const t=getTicket(q.ticketId);
    if(!t)return {my:{front:[],back:[]},hitF:[],hitB:[]};
    const m=match(t,{numbers:q.drawNumbers});
    return {my:t.numbers,hitF:m.hitF,hitB:m.hitB};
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
    box.innerHTML=`<div class="result ${r.prize&&r.prize!==0?'win':''}"><div class="meta">开奖号码：${fmtNums(r.draw.front)}${r.draw.back&&r.draw.back.length?' / '+fmtNums(r.draw.back):''}</div><div style="margin-top:6px" class="meta">命中：${esc(r.m.hit)}</div><div class="lv">${esc(r.m.level)}</div><div class="amt">${prizeText(r.m.prize)}</div><div class="meta">查询时间 ${esc(r.at)} · 仅供参考，以官方公布为准</div></div>`;
    renderBalls('frontBalls',g.front,selF,r.m.hitF,'selFront');
    if(g.back)renderBalls('backBalls',g.back,selB,r.m.hitB,'selBack');
  }
  function syncEntryInputs(){
    const p=document.getElementById('entryPeriod'),a=document.getElementById('entryAmount');
    if(p)entryPeriod=p.value;if(a)entryAmount=a.value;
  }
  function pickGame(k){curGame=k;selF=[];selB=[];entryResult=null;entryPeriod='';renderEntry()}
  function selFront(v){syncEntryInputs();toggleNum(selF,v,GAMES[curGame].front,'front');renderEntry()}
  function selBack(v){syncEntryInputs();toggleNum(selB,v,GAMES[curGame].back,'back');renderEntry()}
  function toggleNum(arr,v,cfg,label){
    const i=arr.indexOf(v);
    if(i>=0)arr.splice(i,1);
    else if(arr.length<cfg.n)arr.push(v);
    else{openModal('超出数量',`<p>${cfg.label}最多选 ${cfg.n} 个。</p>`);return}
  }
  function clearEntry(){selF=[];selB=[];entryPeriod='';entryAmount='2';entryResult=null;renderEntry()}
  function readEntry(){
    syncEntryInputs();
    const g=GAMES[curGame];
    if(!entryPeriod.trim()){openModal('提示','请填写期号');return null}
    if(selF.length!==g.front.n){openModal('提示',`${g.front.label}需选 ${g.front.n} 个，当前 ${selF.length} 个`);return null}
    if(g.back&&selB.length!==g.back.n){openModal('提示',`${g.back.label}需选 ${g.back.n} 个，当前 ${selB.length} 个`);return null}
    return {period:entryPeriod.trim(),amount:entryAmount};
  }
  function makeTicket(v){return {id:uid(),gameCode:curGame,period:v.period,numbers:{front:[...selF],back:[...selB]},amount:v.amount,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:now(),note:''}}
  function saveTicket(){
    const v=readEntry();if(!v)return;
    DB.tickets.unshift(makeTicket(v));persist();openModal('已保存',`<p>号码已保存到「历次录入」。</p>`);clearEntry();
  }
  function saveAndQuery(){
    const v=readEntry();if(!v)return;
    const d=getDraw(curGame,v.period);
    if(!d){openModal('暂无开奖数据',`<p>该期开奖数据尚未录入，请先到「开奖数据」页添加，再回来查询。</p>`);return}
    const t=makeTicket(v);DB.tickets.unshift(t);
    const m=match(t,d);
    DB.queries.unshift({id:uid(),ticketId:t.id,gameCode:curGame,period:v.period,drawNumbers:d.numbers,hit:m.hit,level:m.level,prize:m.prize,queriedAt:now()});
    persist();entryResult={m,draw:d.numbers,at:now()};renderEntry();
  }
  window.pickGame=pickGame;window.selFront=selFront;window.selBack=selBack;window.clearEntry=clearEntry;window.saveTicket=saveTicket;window.saveAndQuery=saveAndQuery;

  /* ---------- 开奖数据 ---------- */
  function renderDraws(){
    document.getElementById('drawGame').innerHTML=Object.keys(GAMES).map(k=>`<option value="${k}" ${k===drawGame?'selected':''}>${GAMES[k].name}</option>`).join('');
    document.querySelectorAll('#periodMode span').forEach(s=>s.classList.toggle('on',s.dataset.mode===periodMode));
    document.getElementById('periodAuto').style.display=periodMode==='auto'?'':'none';
    document.getElementById('periodManual').style.display=periodMode==='manual'?'':'none';
    if(periodMode==='auto'){
      renderMonthOptions();renderPeriodOptions();renderWeekChips();
    }else{
      const mi=document.getElementById('drawPeriodManual');if(mi)mi.value=drawPeriod;
    }
    const g=GAMES[drawGame];
    document.getElementById('drawFrontLabel').textContent=g.front.label;
    renderBalls('drawFrontBalls',g.front,drawSelF,null,'selDrawFront');
    if(g.back){document.getElementById('drawBackArea').style.display='';document.getElementById('drawBackLabel').textContent=g.back.label;renderBalls('drawBackBalls',g.back,drawSelB,null,'selDrawBack')}
    else document.getElementById('drawBackArea').style.display='none';
    document.getElementById('drawFormTitle').textContent=editDrawId?'编辑开奖数据':'添加开奖数据';
    // 期号提示：本地有数据→已回填；无数据→说明原型不联网、需手工录入
    const hint=document.getElementById('drawHint');
    if(hint){
      const p=drawPeriod.trim();
      if(editDrawId){
        hint.className='draw-hint loaded';hint.style.display='';
        hint.textContent='已找到本地开奖数据，号码已回填（选中态）。可直接修改后保存。';
      }else if(p){
        hint.className='draw-hint';hint.style.display='';
        hint.textContent=`本地暂无「${p}」的开奖数据。原型不联网；正式版点击上方「获取本期开奖结果」即可从官网抓取该期正式号码并自动回填。`;
      }else{
        hint.className='draw-hint empty';hint.style.display='';
        hint.textContent='请先选择或输入期号，再点选开奖号码。';
      }
    }
    const rows=DB.draws.map(d=>`<tr><td>${gameName(d.gameCode)}</td><td>${esc(d.period)}</td><td class="mono">${fmtNums(d.numbers.front)}${d.numbers.back&&d.numbers.back.length?' / '+fmtNums(d.numbers.back):''}</td><td class="meta">${esc(d.createdAt)}</td><td><button class="btn btn-sm" onclick="editDraw('${d.id}')">编辑</button> <button class="btn btn-sm" onclick="delDraw('${d.id}')">删除</button></td></tr>`).join('');
    document.getElementById('drawCount').textContent=DB.draws.length+' 期';
    document.getElementById('drawTable').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>开奖号码</th><th>录入时间</th><th>操作</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="meta">暂无数据</td></tr>'}</tbody>`;
  }
  function syncDrawPeriod(){
    const el=document.getElementById(periodMode==='auto'?'drawPeriodSel':'drawPeriodManual');
    if(el)drawPeriod=el.value;
    const h=document.getElementById('drawPeriod');if(h)h.value=drawPeriod;
  }
  function setPeriodInput(p){
    drawPeriod=p;
    const h=document.getElementById('drawPeriod');if(h)h.value=p;
    const el=document.getElementById(periodMode==='auto'?'drawPeriodSel':'drawPeriodManual');if(el)el.value=p;
  }
  const DRAW_RULES={
    ssq:{days:[2,4,0],fmt:'full'},                 // 双色球：周二/四/日
    dlt:{days:[1,3,6],fmt:'short'},                 // 大乐透：周一/三/六，期号两位年份
    fc3d:{days:[0,1,2,3,4,5,6],fmt:'full'},         // 3D：每天
    pl3:{days:[0,1,2,3,4,5,6],fmt:'short'}          // 排列三：每天，官方期号为 2 位年份+3 位期序
  };
  // 按开奖日推算某段日期内的期号（规则推算值，非官方真实期号）
  function periodsInRange(from,to){
    const rule=DRAW_RULES[drawGame]||DRAW_RULES.ssq;
    const y=from.getFullYear();
    let seq=0;
    const d0=new Date(y,0,1);
    while(d0<from){if(rule.days.includes(d0.getDay()))seq++;d0.setDate(d0.getDate()+1)}
    const out=[];const d=new Date(from);
    while(d<=to){
      if(rule.days.includes(d.getDay())){
        seq++;const num=String(seq).padStart(3,'0');
        out.push(rule.fmt==='short'?String(d.getFullYear()).slice(2)+num:String(d.getFullYear())+num);
      }
      d.setDate(d.getDate()+1);
    }
    return out;
  }
  function renderMonthOptions(){
    const now=new Date(),months=[];
    for(let i=0;i<3;i++){
      const d=new Date(now.getFullYear(),now.getMonth()-i,1);
      months.push({key:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),label:d.getFullYear()+'年'+(d.getMonth()+1)+'月'});
    }
    if(!drawMonth||!months.some(m=>m.key===drawMonth))drawMonth=months[0].key;
    document.getElementById('drawMonth').innerHTML=months.map(m=>`<option value="${m.key}" ${m.key===drawMonth?'selected':''}>${m.label}</option>`).join('');
  }
  function renderPeriodOptions(){
    const [y,m]=drawMonth.split('-').map(Number);
    const list=periodsInRange(new Date(y,m-1,1),new Date(y,m,0));
    document.getElementById('drawPeriodSel').innerHTML='<option value="">请选择期号</option>'+list.map(p=>`<option value="${esc(p)}" ${p===drawPeriod?'selected':''}>${esc(p)}</option>`).join('');
  }
  function renderWeekChips(){
    const now=new Date();now.setHours(0,0,0,0);
    const wd=(now.getDay()+6)%7;                       // 周一=0 ... 周日=6
    const mon=new Date(now.getTime()-wd*864e5);mon.setHours(0,0,0,0);
    const sun=new Date(mon.getTime()+6*864e5);
    const list=periodsInRange(mon,sun);
    document.getElementById('drawPeriodChips').innerHTML=list.length
      ? '<span class="meta">本周开奖期号：</span>'+list.map(p=>`<span class="chip ${p===drawPeriod.trim()?'on':''}" onclick="pickDrawPeriod('${esc(p)}')">${esc(p)}</span>`).join('')
      : '<span class="meta">本周该彩种无开奖期号</span>';
  }
  function setPeriodMode(mode){
    syncDrawPeriod();
    periodMode=mode;
    if(mode==='auto'){
      const [y,m]=drawMonth.split('-').map(Number);
      const list=periodsInRange(new Date(y,m-1,1),new Date(y,m,0));
      if(list.length&&list.indexOf(drawPeriod)<0)setPeriodInput('');
    }
    renderDraws();
  }
  function onDrawMonthChange(){
    drawMonth=document.getElementById('drawMonth').value;
    setPeriodInput('');
    renderDraws();
  }
  // 选中/输入有效期号后，自动把该期开奖号回填为"被选中"样式
  function onDrawPeriodInput(){
    syncDrawPeriod();
    const p=drawPeriod.trim();
    const d=p?DB.draws.find(x=>x.gameCode===drawGame&&x.period===p):null;
    if(d){
      editDrawId=d.id;
      drawSelF=[...d.numbers.front];
      drawSelB=[...(d.numbers.back||[])];
    }else{
      editDrawId=null;drawSelF=[];drawSelB=[];
    }
    renderDraws();
  }
  function pickDrawPeriod(p){
    setPeriodInput(p);
    onDrawPeriodInput();
  }
  function drawGameChange(){
    drawGame=document.getElementById('drawGame').value;
    drawSelF=[];drawSelB=[];editDrawId=null;
    setPeriodInput('');
    renderDraws();
  }
  function selDrawFront(v){syncDrawPeriod();toggleNum(drawSelF,v,GAMES[drawGame].front,'front');renderDraws()}
  function selDrawBack(v){syncDrawPeriod();toggleNum(drawSelB,v,GAMES[drawGame].back,'back');renderDraws()}
  function resetDrawForm(){
    drawSelF=[];drawSelB=[];editDrawId=null;
    setPeriodInput('');
    renderDraws();
  }
  function saveDraw(){
    syncDrawPeriod();
    const g=GAMES[drawGame];
    if(!drawPeriod.trim()){openModal('提示','请填写期号');return}
    if(drawSelF.length!==g.front.n){openModal('提示',`${g.front.label}需 ${g.front.n} 个`);return}
    if(g.back&&drawSelB.length!==g.back.n){openModal('提示',`${g.back.label}需 ${g.back.n} 个`);return}
    if(DB.draws.find(d=>d.gameCode===drawGame&&d.period===drawPeriod.trim()&&d.id!==editDrawId)){openModal('提示','该彩种该期已有开奖数据，请直接编辑');return}
    if(editDrawId){const d=DB.draws.find(x=>x.id===editDrawId);if(d){d.period=drawPeriod.trim();d.numbers={front:[...drawSelF],back:[...drawSelB]}}}
    else DB.draws.unshift({id:uid(),gameCode:drawGame,period:drawPeriod.trim(),numbers:{front:[...drawSelF],back:[...drawSelB]},createdAt:now()});
    persist();resetDrawForm();
  }
  function editDraw(id){
    const d=DB.draws.find(x=>x.id===id);if(!d)return;
    editDrawId=id;drawGame=d.gameCode;
    if(periodMode==='auto'){
      const now=new Date();
      const start=new Date(now.getFullYear(),now.getMonth()-2,1);
      const end=new Date(now.getFullYear(),now.getMonth()+1,0);
      if(periodsInRange(start,end).indexOf(d.period)<0)periodMode='manual';
    }
    setPeriodInput(d.period);
    drawSelF=[...d.numbers.front];drawSelB=[...(d.numbers.back||[])];
    document.getElementById('drawGame').value=drawGame;
    renderDraws();
  }
  function delDraw(id){if(!confirm('删除这条开奖数据？'))return;DB.draws=DB.draws.filter(d=>d.id!==id);persist();renderDraws()}
  window.drawGameChange=drawGameChange;window.selDrawFront=selDrawFront;window.selDrawBack=selDrawBack;window.onDrawPeriodInput=onDrawPeriodInput;window.pickDrawPeriod=pickDrawPeriod;window.setPeriodMode=setPeriodMode;window.onDrawMonthChange=onDrawMonthChange;window.resetDrawForm=resetDrawForm;window.saveDraw=saveDraw;window.editDraw=editDraw;window.delDraw=delDraw;

  /* ---------- V0.5 联网抓取设计（原型只展示说明，正式版由后端实现） ---------- */
  function fetchHint(text,cls){
    const h=document.getElementById('fetchHint');
    if(h){h.className='draw-hint '+(cls||'');h.textContent=text}
  }
  function protoFetchCurrent(){
    const p=drawPeriod.trim();
    if(!p){fetchHint('请先选择或输入期号，再点击「获取本期开奖结果」。','');openModal('提示','<p>请先选择或输入期号。</p>');return}
    const g=GAMES[drawGame],src=(drawGame==='ssq'||drawGame==='fc3d')?'中国福彩网':'中国体彩网';
    fetchHint(`正式版将向${src}请求 ${g.name} 第 ${p} 期的正式开奖号码，校验后写入本机 Oracle 并自动回填下方号码球。`,'loaded');
    openModal('正式版 · 获取本期开奖结果',`<p>彩种：<b>${g.name}</b>　期号：<b>${esc(p)}</b></p><p>正式版由本机 Node 后端请求 <b>${src}</b> 的官网前端 JSON 接口，读取该期正式开奖号码，按彩种规则校验数量与范围后写入 T_DRAW（记录来源、官方开奖日期、抓取时间），并自动回填下方号码球为选中态。</p><p>体彩接口不支持按期号过滤，按期抓取会在官方最近 100 期中定位；若官方未发布该期，会明确提示「未查到」。</p><p>官网内部接口非开放 API，仅限个人本机、用户手动触发的低频查询，不做后台定时抓取。结果仅供参考，以官方公布为准。</p>`);
  }
  function protoFetchRecent(){
    const n=document.getElementById('fetchCount')?document.getElementById('fetchCount').value:'10';
    const g=GAMES[drawGame];
    fetchHint(`正式版将同步 ${g.name} 最近 ${n} 期的官方开奖结果（用户手动触发，单次上限 100 期）。`,'loaded');
    openModal('正式版 · 批量同步',`<p>将抓取 <b>${g.name}</b> 最近 <b>${n}</b> 期的官方开奖结果，逐期校验后写入 T_DRAW，返回官方真实期号列表（不再依赖推算期号）。</p><p>请求串行、最小间隔 300ms，单次上限 100 期；失败自动重试一次并记入抓取日志 T_FETCH_LOG。</p>`);
  }
  function protoCheckSources(){
    fetchHint('正式版会分别向福彩/体彩官网各请求 1 期，检测数据源连通性并显示结果。','loaded');
    openModal('正式版 · 数据源检测','<p>分别对中国福彩网（双色球/福彩3D）与中国体彩网（大乐透/排列三）做一次轻量请求，返回「可用/不可用」与官方最新期号样例。</p><p>检测结果与每次抓取动作都会写入 T_FETCH_LOG，可在「设置与备份」页查看。</p>');
  }
  window.protoFetchCurrent=protoFetchCurrent;window.protoFetchRecent=protoFetchRecent;window.protoCheckSources=protoCheckSources;

  /* ---------- 历次录入 ---------- */
  function renderTickets(){
    const fg=document.getElementById('filterGame'),fp=document.getElementById('filterPeriod');
    if(fg&&!fg.options.length){fg.innerHTML='<option value="">全部彩种</option>'+Object.keys(GAMES).map(k=>`<option value="${k}">${GAMES[k].name}</option>`).join('')}
    const gf=fg?fg.value:'',pf=fp?fp.value.trim():'';
    const list=DB.tickets.filter(t=>(!gf||t.gameCode===gf)&&(!pf||t.period.indexOf(pf)>=0));
    const rows=list.map(t=>{
      const g=GAMES[t.gameCode];
      const qs=DB.queries.filter(q=>q.ticketId===t.id),last=qs[0];
      const myBalls='<div class="balls tight">'+showBalls(g.front,t.numbers.front)+(g.back?showBalls(g.back,t.numbers.back):'')+'</div>';
      let detail='';
      if(expandedTicketId===t.id&&last){
        const m=match(t,{numbers:last.drawNumbers});
        const mine='<div class="balls tight">'+showBalls(g.front,t.numbers.front,m.hitF)+(g.back?showBalls(g.back,t.numbers.back,m.hitB):'')+'</div>';
        const draw='<div class="balls tight">'+showBalls(g.front,last.drawNumbers.front,m.hitF)+(g.back?showBalls(g.back,last.drawNumbers.back,m.hitB):'')+'</div>';
        detail=`<tr class="detail-row"><td colspan="8"><div class="ticket-detail">
          <div class="td-block flex1"><div class="td-title">我的号码 <span class="td-tip">实心 = 中选 · 半透明 = 未中</span></div>${mine}</div>
          <div class="td-block flex1"><div class="td-title">当期开奖号</div>${draw}</div>
          <div class="td-block td-result"><div class="td-title">本次结果</div><div class="td-level">${esc(last.level)}</div><div class="td-prize">${prizeText(last.prize)}</div><div class="meta">${esc(last.hit)} · ${esc(last.queriedAt)}</div></div>
        </div></td></tr>`;
      }
      return `<tr><td>${gameName(t.gameCode)}</td><td>${esc(t.period)}</td><td class="nums-cell">${myBalls}</td><td>¥${esc(t.amount)}</td><td>${esc(t.inputType)}</td><td class="meta">${esc(t.createdAt)}</td><td>${last?`<span class="badge ${last.prize&&last.prize!==0?'b-win':'b-gray'}">${esc(last.level)}</span>`:'<span class="meta">未查询</span>'}</td><td><button class="btn btn-sm" onclick="requery('${t.id}')">查询</button> <button class="btn btn-sm" onclick="delTicket('${t.id}')">删除</button></td></tr>${detail}`;
    }).join('');
    document.getElementById('ticketTable').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>金额</th><th>录入方式</th><th>录入时间</th><th>最近结果</th><th>操作</th></tr></thead><tbody>${rows||'<tr><td colspan="8" class="meta">暂无录入记录</td></tr>'}</tbody>`;
  }
  function requery(id){
    const t=getTicket(id),d=getDraw(t.gameCode,t.period);
    if(!d){openModal('暂无开奖数据',`<p>该期开奖数据尚未录入，请先到「开奖数据」页添加。</p>`);return}
    const m=match(t,d);
    DB.queries.unshift({id:uid(),ticketId:t.id,gameCode:t.gameCode,period:t.period,drawNumbers:d.numbers,hit:m.hit,level:m.level,prize:m.prize,queriedAt:now()});
    persist();expandedTicketId=id;renderTickets();
  }
  function delTicket(id){if(!confirm('删除这张票？相关查询结果也会一并删除'))return;DB.tickets=DB.tickets.filter(t=>t.id!==id);DB.queries=DB.queries.filter(q=>q.ticketId!==id);if(expandedTicketId===id)expandedTicketId=null;persist();renderTickets()}
  window.requery=requery;window.delTicket=delTicket;

  /* ---------- 查询结果 ---------- */
  function renderQueries(){
    const rows=DB.queries.map(q=>{
      const g=GAMES[q.gameCode];
      const {my,hitF,hitB}=getHit(q);
      const mine='<div class="balls tight">'+showBalls(g.front,my.front,hitF)+(g.back?showBalls(g.back,my.back,hitB):'')+'</div>';
      const draw='<div class="balls tight">'+showBalls(g.front,q.drawNumbers.front,hitF)+(g.back?showBalls(g.back,q.drawNumbers.back,hitB):'')+'</div>';
      return `<tr><td>${gameName(q.gameCode)}</td><td>${esc(q.period)}</td><td class="nums-cell qcell">${mine}</td><td class="nums-cell qcell">${draw}</td><td class="meta">${esc(q.hit)}</td><td><span class="badge ${q.prize&&q.prize!==0?'b-win':'b-gray'}">${esc(q.level)}</span></td><td>${prizeText(q.prize)}</td><td class="meta">${esc(q.queriedAt)}</td></tr>`;
    }).join('');
    document.getElementById('queryCount').textContent=DB.queries.length+' 条';
    document.getElementById('queryTable').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>开奖号码</th><th>命中情况</th><th>奖级</th><th>奖金</th><th>查询时间</th></tr></thead><tbody>${rows||'<tr><td colspan="8" class="meta">暂无查询记录</td></tr>'}</tbody>`;
  }

  /* ---------- 统计 ---------- */
  function bars(el,data){
    const max=Math.max(1,...data.map(d=>d.v));
    document.getElementById(el).innerHTML=data.map(d=>`<div class="bar-row"><span class="bl">${esc(d.k)}</span><div class="bar-track"><div class="bar-fill" style="width:${(d.v/max*100).toFixed(1)}%"></div></div><span class="bar-val">${d.v}</span></div>`).join('')||'<div class="meta">暂无数据</div>';
  }
  function renderStats(){
    const wins=DB.queries.filter(q=>q.prize&&q.prize!==0).length;
    const amount=DB.tickets.reduce((s,t)=>s+(parseFloat(t.amount)||0),0);
    const cash=DB.queries.reduce((s,q)=>s+(typeof q.prize==='number'?q.prize:0),0);
    const cards=[{c:'c1',lb:'累计录入',num:DB.tickets.length,sub:'张票',ic:'i-db'},{c:'c2',lb:'累计投入',num:'¥'+amount,sub:'元',ic:'i-in'},{c:'c3',lb:'中奖次数',num:wins,sub:'次',ic:'i-check'},{c:'c4',lb:'固定奖金',num:'¥'+cash,sub:'元（不含浮动）',ic:'i-chart'}];
    document.getElementById('statCards').innerHTML=cards.map(k=>`<div class="stat ${k.c}"><div class="lb">${k.lb}</div><div class="num">${k.num}</div><div class="sub">${k.sub}</div><div class="ic"><svg class="ic20"><use href="#${k.ic}"/></svg></div></div>`).join('');
    const byGame={};DB.tickets.forEach(t=>{byGame[t.gameCode]=(byGame[t.gameCode]||0)+1});
    const prizeBy={};DB.queries.forEach(q=>{if(typeof q.prize==='number')prizeBy[q.gameCode]=(prizeBy[q.gameCode]||0)+q.prize});
    bars('gameBars',Object.keys(byGame).map(k=>({k:gameName(k),v:byGame[k]})));
    bars('prizeBars',Object.keys(prizeBy).map(k=>({k:gameName(k),v:prizeBy[k]})));
  }

  /* ---------- 设置 ---------- */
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
  function resetData(){if(!confirm('恢复示例数据会清空当前所有记录，确定？'))return;DB=clone(window.SEED);DB.scans=[];persist();render()}
  window.exportData=exportData;window.importData=importData;window.resetData=resetData;

  function render(){
    if(page==='dashboard')renderDashboard();
    else if(page==='scan')renderScan();
    else if(page==='entry')renderEntry();
    else if(page==='draws')renderDraws();
    else if(page==='tickets')renderTickets();
    else if(page==='queries')renderQueries();
    else if(page==='stats')renderStats();
  }

  go('dashboard');
})();
