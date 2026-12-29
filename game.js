'use strict'
const $ = id => document.getElementById(id)
const canvas = $('arena'), c = canvas.getContext('2d')
const tau = Math.PI*2, rand = Math.random
const keys = new Set()
let state='home', audio, muted=false, best=0, stick, touch=false
let W,H,scale,p,enemies,shots,drops,fx,time,kills,spawn,boss,nextVolley,flash,warning
const BOSS_WARNING_TIME=.7,BOSS_VOLLEY_INTERVAL=2.6,BOSS_VOLLEY_COUNT=16,BOSS_SHOT_SPEED=155,BOSS_SHOT_LIFE=5
try { best=Number(localStorage.moonKills)||0 } catch {}
function home(){
  state='home'
  warning=null
  $('home').hidden=$('dialog').hidden=false
  $('dialog').hidden=$('pause').hidden=$('dash').hidden=true
  $('record').textContent='🏆　最高击杀　'+best
}
function beep(hz,duration=.08){
  if(muted || !window.AudioContext)return
  audio ??= new AudioContext()
  const osc=audio.createOscillator(), gain=audio.createGain()
  osc.type='triangle'
  osc.frequency.value=hz
  gain.gain.setValueAtTime(.09,audio.currentTime)
  gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration)
  osc.connect(gain).connect(audio.destination)
  osc.start()
  osc.stop(audio.currentTime+duration)
}
function resize(){
  scale=Math.min(innerWidth,innerHeight)/660
  W=innerWidth/scale
  H=innerHeight/scale
  canvas.width=innerWidth
  canvas.height=innerHeight
  c.setTransform(scale,0,0,scale,0,0)
}
resize()
window.onresize=resize
function play(){
  state='play'
  $('home').hidden=$('dialog').hidden=true
  $('pause').hidden=false
  $('dash').hidden=!touch
}
function start(){
  p={x:0,y:0,hp:100,max:100,level:1,xp:0,need:5,angle:0,fire:0,shield:0,dash:0,cd:0,
    power:1,rate:1,count:1,orbit:0,magnet:102,speed:178,pierce:1,heal:0}
  enemies=[]; shots=[]; drops=[]; fx=[]
  kills=time=spawn=flash=nextVolley=0
  boss=null
  warning=null
  for(let i=0;i<12;i++) addEnemy(i*tau/12,215+rand()*130,0)
  play()
  beep(520)
}
function modal(mode,title,content,buttons=[]){
  state=mode
  stick=null
  keys.clear()
  $('dash').hidden=true
  $('dialog').hidden=false
  $('panel').innerHTML='<h2>'+title+'</h2>'+content
  for(const [name,action] of buttons){
    const b=document.createElement('button')
    b.textContent=name
    if(!$('panel').querySelector('button'))b.className='gold'
    b.onclick=action
    $('panel').append(b)
  }
}
$('start').onclick=start
$('guide').onclick=()=>modal('guide','玩法说明',
  '<p>撑过 3 分钟，击败 02:30 出现的暗月魔王。<br>用 WASD、方向键或拖动屏幕移动，飞剑自动瞄准。<br>按空格或点冲刺穿过敌群，冷却 3 秒。<br>拾取蓝晶升级，红心恢复生命。数字键 1–3 选择强化。<br>按 Esc 或 P 暂停。</p>',[['返回',home]])
$('sound').onclick=()=>{
  muted=!muted
  $('waves').setAttribute('d',muted?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8M19 5q7 7 0 14')
  beep(600)
}
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
function pause(){
  if(state==='play')modal('pause','游戏暂停',stats(),[['继续游戏',play],['返回主界面',home]])
  else if(state==='pause')play()
}
$('pause').onclick=pause
function clock(t){return [Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':')}
function stats(){return '<p>'+clock(time)+'　 ·　击杀 '+kills+'　 ·　等级 '+p.level+'</p>'}
function end(win){
  warning=null
  beep(win?880:92,.45)
  modal('end',win?'黎明降临':time>=180?'魔王仍在':'倒在月下',stats(),[['再来一局',start],['返回主界面',home]])
}
const upgrades=[
 ['⚔','分裂飞剑','额外发射一把飞剑','count',6,()=>p.count++],
 ['✦','月光淬刃','基础伤害增加 40%','power',4,()=>p.power+=.4],
 ['»','疾风连射','射击频率提高 30%','rate',3,()=>p.rate+=.3],
 ['✧','环月星火','增加一颗环绕火球','orbit',6,()=>p.orbit++],
 ['➳','穿云','飞剑多穿透 2 个敌人','pierce',9,()=>p.pierce+=2],
 ['♥','不屈之心','生命上限和生命增加 40','max',300,()=>{p.max+=40;p.hp+=40}],
 ['❖','引力符文','拾取半径增加 80','magnet',400,()=>p.magnet+=80],
 ['♨','复苏','每秒恢复 1 点生命','heal',5,()=>p.heal++],
 ['➤','疾行','移动速度增加 28','speed',280,()=>p.speed+=28]
]
function level(){
  p.level++
  p.xp-=p.need
  p.need+=3
  beep(820,.25)
  modal('level','选择强化','<p>等级 '+p.level+'　 ·　生命 '+Math.ceil(p.hp)+' / '+p.max+'</p><div id="choices"></div>')
  const pool=upgrades.filter(u=>p[u[3]]<u[4])
  for(let i=1;i<=3;i++){
    const [icon,name,info,,,apply]=pool.splice(Math.floor(rand()*pool.length),1)[0]??
      ['♥','急救','恢复全部生命',null,null,()=>p.hp=p.max]
    const b=document.createElement('button')
    b.innerHTML='<strong>'+icon+'</strong>'+i+' · '+name+'<small>'+info+'</small>'
    b.onclick=()=>{apply();play()}
    $('choices').append(b)
  }
}
function dash(){
  if(state!=='play'||p.cd>0)return
  p.dash=.16
  p.cd=3
  p.shield=.35
  beep(170)
}
onkeydown=e=>{
  keys.add(e.code)
  if(e.repeat)return
  if(e.code==='Space'&&state==='play'){e.preventDefault();dash()}
  if(e.code==='Escape'||e.code==='KeyP'){
    if(state==='guide')home()
    else pause()
  }
  if(state==='level')$('choices').children[Number(e.key)-1]?.click()
}
onkeyup=e=>keys.delete(e.code)
onblur=()=>{
  keys.clear()
  stick=null
  if(state==='play')pause()
}
canvas.onpointerdown=e=>{
  if(state!=='play'||stick)return
  touch=true
  $('dash').hidden=false
  canvas.setPointerCapture(e.pointerId)
  stick={id:e.pointerId,x:e.clientX/scale,y:e.clientY/scale,dx:0,dy:0}
}
canvas.onpointermove=e=>{
  if(stick?.id===e.pointerId){
    stick.dx=e.clientX/scale-stick.x
    stick.dy=e.clientY/scale-stick.y
  }
}
canvas.onlostpointercapture=e=>{if(stick?.id===e.pointerId)stick=null}
$('dash').onpointerdown=dash
home()

const types=[
  [18,46,15,12,'#8459c9'],[13,113,12,10,'#cb4585'],
  [105,37,24,23,'#7aa899'],[1650,74,44,32,'#ed405f']
]
function addEnemy(a,d,type){
  const [hp,v,r,damage,color]=types[type]
  const m={x:p.x+Math.cos(a)*d,y:p.y+Math.sin(a)*d,type,r,damage,color,
    hp:type===3?hp:hp*(1+time/100),v:v*(1+time/370),hit:0,orbit:0}
  enemies.push(m)
  return m
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x)
function burst(o,color,n){
  for(let i=0;i<n;i++)fx.push({x:o.x,y:o.y,vx:rand()*220-110,vy:rand()*220-110,color,life:.12+rand()*.25})
}
function hurt(m,dmg){
  if(m.hp<=0)return
  m.hp-=dmg*p.power
  m.hit=.09
  if(m.hp<=0){
    kills++
    burst(m,m.color,9)
    drops.push({x:m.x,y:m.y,value:rand()<.032?-1:m.type===2?4:1})
    if(m===boss){boss=null;warning=null}
  }
}
function update(dt){
  time+=dt
  for(const key of ['dash','cd','shield','fire'])p[key]=Math.max(0,p[key]-dt)
  flash=Math.max(0,flash-dt)
  p.hp=Math.min(p.max,p.hp+p.heal*dt)
  let x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))
  let y=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'))
  if(stick&&Math.hypot(stick.dx,stick.dy)>6){x=stick.dx;y=stick.dy}
  if(x||y)p.angle=Math.atan2(y,x)
  if(x||y||p.dash){
    const step=dt*(p.dash?840:p.speed)
    p.x+=step*Math.cos(p.angle)
    p.y+=step*Math.sin(p.angle)
    if(p.dash)burst(p,'#7befff',3)
  }
  spawn-=dt
  if(spawn<=0){
    spawn=1/(2.5+time*.083)
    const a=rand()*tau
    const edge=Math.min(W/2/Math.abs(Math.cos(a)),H/2/Math.abs(Math.sin(a)))
    if(enemies.length<300)addEnemy(a,edge+24,time>42&&rand()<.14?2:time>15&&rand()<.28?1:0)
  }
  if(time>=150&&!nextVolley){
    boss=addEnemy(0,Math.min(400,W/2+30),3)
    nextVolley=152
  }
  if(boss&&!warning&&time>=nextVolley-BOSS_WARNING_TIME){
    const base=angle(boss,p)
    warning={angles:Array.from({length:BOSS_VOLLEY_COUNT},(_,j)=>base+j*tau/BOSS_VOLLEY_COUNT)}
  }
  if(boss&&time>=nextVolley){
    nextVolley=time+BOSS_VOLLEY_INTERVAL
    for(const a of warning.angles)shots.push({x:boss.x,y:boss.y,a,life:BOSS_SHOT_LIFE,evil:true})
    warning=null
  }
  let nearest=null,range=Infinity
  for(const m of enemies){
    const d=distance(m,p)
    if(d<range){range=d;nearest=m}
    const a=angle(m,p)
    const step=Math.min(d,m.v*dt)
    m.x+=Math.cos(a)*step
    m.y+=Math.sin(a)*step
    m.hit-=dt
    m.orbit-=dt
    if(d<m.r+13&&p.dash)hurt(m,120*dt)
    else if(d<m.r+12)damage(m.damage)
    if(m.orbit<=0&&Math.abs(d-84)<m.r+12){
      for(let j=0;j<p.orbit;j++){
        if(distance(m,orb(j))<m.r+13){
          hurt(m,17)
          m.orbit=.22
          break
        }
      }
    }
  }
  if(nearest&&!p.fire){
    p.fire=.36/p.rate
    beep(340,.045)
    for(let j=0;j<p.count;j++){
      shots.push({x:p.x,y:p.y,a:angle(p,nearest)+(j-(p.count-1)/2)*.105,life:1.45,hits:new Set()})
    }
  }
  for(const s of shots){
    s.life-=dt
    const step=dt*(s.evil?BOSS_SHOT_SPEED:570)
    s.x+=Math.cos(s.a)*step
    s.y+=Math.sin(s.a)*step
    if(s.evil){
      if(distance(s,p)<20){damage(16);s.life=0}
      continue
    }
    for(const m of enemies){
      if(m.hp>0&&distance(s,m)<m.r+9&&!s.hits.has(m)){
        hurt(m,23)
        s.hits.add(m)
        if(s.hits.size>=p.pierce){s.life=0;break}
      }
    }
  }
  for(const g of drops){
    const d=distance(g,p)
    if(d<p.magnet)g.pulled=true
    if(g.pulled){
      const step=Math.min(1,530*dt/(d||1))
      g.x+=(p.x-g.x)*step
      g.y+=(p.y-g.y)*step
      if(d<22){
        if(g.value<0)p.hp=Math.min(p.max,p.hp+24)
        else p.xp+=g.value
        g.value=0
      }
    }
  }
  for(const f of fx){f.life-=dt;f.x+=dt*f.vx;f.y+=dt*f.vy}
  enemies=enemies.filter(m=>m.hp>0&&(m===boss||distance(m,p)<Math.hypot(W,H)+320))
  drops=drops.filter(g=>g.value)
  shots=shots.filter(s=>s.life>0)
  fx=fx.filter(f=>f.life>0)
  if(p.hp<=0||time>=180)end(p.hp>0&&!boss)
  else if(p.xp>=p.need)level()
}
function damage(amount){
  if(p.shield)return
  p.hp=Math.max(0,p.hp-amount)
  flash=.18
  p.shield=.68
  beep(85,.2)
}
function orb(j){
  const a=time*4+j*tau/p.orbit
  return {x:p.x+84*Math.cos(a),y:p.y+84*Math.sin(a)}
}
function box(x,y,w,h,color){
  c.fillStyle=color
  c.fillRect(Math.round(x),Math.round(y),w,h)
}
function disc(x,y,r,color){
  c.fillStyle=color
  c.beginPath()
  c.arc(x,y,r,0,tau)
  c.fill()
}
function label(str,x,y,size=18,color='#fff4d1',align='center'){
  c.font='bold '+size+'px "Microsoft YaHei",sans-serif'
  c.fillStyle=color
  c.textAlign=align
  c.fillText(str,x,y)
}
const knight=[
 'w.............w',
 'ws...wwwww...sw',
 'sw..wsssbbb..ws',
 '.sswswwssbbbss.',
 '..bswsssssbbb..',
 '..bwwwssssssb..',
 '..bkkkkkkkkkb..',
 '..bkyykkkyykb..',
 '..bkgykkkgykb..',
 '..bkkkkkkkkkb..',
 '...rrrrrrrraaaa',
 '..asbbrrrass.rr',
 '..swbbssbbss..a',
 '..bbggggggbb...',
 '..a.bssssb.a...',
 '.aa.bsbbbsb.a..',
 '...bssb.bssb...'
]
const slime=['...bbbbbb...','..bhhhhhhb..','.bhhmmmmhmb.','bhmmmmmmmmmb','bmmkkmmkkmmb','bmmggmmggmmb','bmmYYmmYYmmb','bmmmmmmmmmbb','.bbbbbbbbbb.']
const bat=['h..........h','hh..m..m..hh','hmm.bbbb.mmh','hmmmbmmbmmmh','bmmbYbbYbmmb','b.bbmggmbb.b','...bbbbbb...']
const palette={k:'#100d21',w:'#fff9d9',s:'#b5ceff',b:'#393961',y:'#fffaba',g:'#ffaf36',r:'#ff3742',a:'#941439',Y:'#ffef9a'}
function pixel(rows,size,colors){
  for(let j=0;j<rows.length;j++)for(let i=0;i<rows[j].length;i++){
    const color=colors[rows[j][i]]
    if(color)box((i-rows[0].length/2)*size,(j-rows.length/2)*size,size,size,color)
  }
}
function field(){
  box(p.x-W/2-2,p.y-H/2-2,W+4,H+4,'#19273b')
  for(let i=Math.floor((p.x-W/2)/96)-1;i<=(p.x+W/2)/96+1;i++)
    for(let j=Math.floor((p.y-H/2)/96)-1;j<=(p.y+H/2)/96+1;j++){
      let seed=(i*53719^j*12973)+188
      function random(){seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296}
      const x=i*96,y=j*96
      if(random()<.37)box(x,y,96,96,'#1b293e')
      for(let k=0;k<11;k++){
        const u=x+random()*96,v=y+random()*96
        box(u,v,10,3,'#131e33')
        box(u,v-4,3,6,'#295054')
        box(u+5,v-7,3,8,'#243e4e')
        if(random()<.05)box(u+4,v-9,4,4,'#ac547c')
      }
      if(random()<.13){
        box(x+12,y+23,35,7,'#10192d')
        box(x+20,y,20,27,'#353950')
        box(x+23,y-4,14,4,'#545675')
        box(x+29,y+3,3,15,'#1c2639')
        box(x+25,y+7,11,3,'#1c2639')
      }
    }
}
function bossWarning(){
  if(!boss||!warning)return
  const remain=Math.max(0,nextVolley-time)
  const alpha=.32+.5*(1-remain/BOSS_WARNING_TIME)
  const range=BOSS_SHOT_SPEED*BOSS_SHOT_LIFE
  c.save()
  c.strokeStyle='rgba(255,64,96,'+alpha+')'
  c.lineWidth=3
  c.setLineDash([16,11])
  c.beginPath()
  for(const a of warning.angles){
    c.moveTo(boss.x,boss.y)
    c.lineTo(boss.x+Math.cos(a)*range,boss.y+Math.sin(a)*range)
  }
  c.stroke()
  c.setLineDash([])
  c.lineWidth=4
  c.beginPath()
  c.arc(boss.x,boss.y,54,0,tau)
  c.stroke()
  c.restore()
}
function bossEdgeIndicator(){
  if(!boss)return
  const x=boss.x-p.x+W/2,y=boss.y-p.y+H/2
  if(x>=-boss.r&&x<=W+boss.r&&y>=-boss.r&&y<=H+boss.r)return
  // 安全矩形：避开顶部 HUD（状态框/血条/右上按钮）与下方冲刺键。
  // CSS 像素尺寸的按钮换算到游戏坐标需除以 scale，小屏时自动加大内缩。
  const left=34,right=W-34
  const top=Math.min(Math.max(140,.035*H+44/scale+28),H/2-40)
  const bottom=Math.max(.94*H-76/scale-28,H/2+40)
  const dx=boss.x-p.x,dy=boss.y-p.y
  let t=Infinity
  if(dx>0)t=Math.min(t,(right-W/2)/dx)
  else if(dx<0)t=Math.min(t,(left-W/2)/dx)
  if(dy>0)t=Math.min(t,(bottom-H/2)/dy)
  else if(dy<0)t=Math.min(t,(top-H/2)/dy)
  const ex=W/2+dx*t,ey=H/2+dy*t
  disc(ex,ey,24,'#14081fdd')
  c.save()
  c.translate(ex,ey)
  c.rotate(Math.atan2(dy,dx))
  c.fillStyle='#ff405f'
  c.strokeStyle='#ffffff'
  c.lineWidth=3
  c.lineJoin='round'
  c.beginPath()
  c.moveTo(20,0)
  c.lineTo(-14,-15)
  c.lineTo(-7,0)
  c.lineTo(-14,15)
  c.closePath()
  c.fill()
  c.stroke()
  c.restore()
}
function draw(){
  c.save()
  c.translate(W/2-p.x,H/2-p.y)
  field()
  for(const g of drops){
    if(Math.abs(g.x-p.x)>W/2+12||Math.abs(g.y-p.y)>H/2+12)continue
    const color=g.value<0?'#ff4771':'#36daff'
    disc(g.x,g.y,12,color+'26')
    if(g.value<0)label('♥',g.x,g.y+7,21,color)
    else{
      const r=g.value>1?8:5
      box(g.x-r,g.y-3,r*2,6,color)
      box(g.x-3,g.y-r,6,r*2,color)
      box(g.x-2,g.y-3,3,4,'white')
    }
  }
  for(const m of enemies){
    if(Math.abs(m.x-p.x)>W/2+60||Math.abs(m.y-p.y)>H/2+60)continue
    c.save()
    c.translate(m.x,m.y)
    const r=m.r
    disc(0,r*.52,r*.79,'#070b2066')
    c.translate(0,Math.sin(time*7+m.x*.04)*3)
    if(m.hit>0)c.globalAlpha=.56
    if(m===boss){
      disc(0,0,62,'#f42b622c')
      for(let i=-1;i<=1;i++)box(i*17-5,-50+Math.abs(i)*6,10,23,'#ffba47')
      box(-22,-34,44,8,'#ffda60')
    }
    pixel(m.type===1?bat:slime,Math.round(r/5),{...palette,m:m.color,h:m.type===2?'#c9e4ac':'#e6a0f9',b:'#201635'})
    c.restore()
  }
  for(const f of fx)box(f.x,f.y,5,5,f.color)
  bossWarning()
  for(const s of shots){
    c.save()
    c.translate(s.x,s.y)
    c.rotate(s.a)
    if(s.evil){
      disc(0,0,10,'#fb2962')
      disc(0,0,5,'#ffce77')
    }else{
      box(-45,-4,48,8,'#57ceff4a')
      box(-14,-4,24,8,'#43d9ff')
      box(-11,-2,25,4,'#fff')
      box(-12,-7,3,14,'#ffc74c')
    }
    c.restore()
  }
  for(let j=0;j<p.orbit;j++){
    const o=orb(j)
    disc(o.x,o.y,18,'#ff523848')
    disc(o.x,o.y,11,'#ff722b')
    disc(o.x,o.y,6,'#fff59d')
  }
  c.save()
  c.translate(p.x,p.y)
  disc(0,15,21,'#0a0b21aa')
  if(p.shield&&Math.floor(time*16)%2)c.globalAlpha=.6
  c.scale(Math.cos(p.angle)>0?-1:1,1)
  pixel(knight,3,palette)
  c.restore()
  box(p.x-24,p.y+32,48,5,'#06091b')
  box(p.x-23,p.y+33,46*p.hp/p.max,3,'#ff5765')
  c.restore()
  if(flash)box(0,0,W,H,'#ff223426')
  box(0,0,W,8,'#080b20')
  box(0,0,W*p.xp/p.need,6,'#52dbff')
  box(13,19,168,66,'#090c21e6')
  label('♥',31,44,22,'#ff5365')
  label(Math.ceil(p.hp)+' / '+p.max,51,43,17,'white','left')
  label('Lv.'+p.level,24,72,17,'#6eeaff','left')
  label('击杀 '+kills,91,72,16,'#ffda8d','left')
  label(clock(time),W/2,51,31)
  if(boss){
    box(W/2-150,100,300,9,'#0d0b20')
    box(W/2-150,100,300*boss.hp/types[3][0],9,'#fc4261')
    label('暗月魔王',W/2,91,18,'#ffa4ae')
  }
  bossEdgeIndicator()
  if(stick){
    disc(stick.x,stick.y,55,'#ffffff28')
    const a=Math.atan2(stick.dy,stick.dx),d=Math.min(44,Math.hypot(stick.dx,stick.dy))
    disc(stick.x+d*Math.cos(a),stick.y+d*Math.sin(a),22,'#ffffff77')
  }
  const status=p.cd?p.cd.toFixed(1)+'s':'冲刺'
  if(touch)$('dash').textContent=status
  else label('空格　'+status,W/2,H-24,17,p.cd?'#adb2c9':'#ffda76')
}
let last=performance.now()
function frame(now){
  const dt=Math.min((now-last)/1000,.05)
  last=now
  if(state==='play'){
    const steps=Math.ceil(dt*60)
    for(let i=0;i<steps&&state==='play';i++)update(dt/steps)
    draw()
    if(kills>best){
      best=kills
      try{ localStorage.moonKills=best }catch{}
    }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
