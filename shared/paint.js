// Shared by the editor and the isolated renderer. Recompute each pose from the frame.
export function paintFilm(canvas,film,frame,drawWorld) {
  const c=canvas.getContext('2d'), W=1280,H=720, tau=2*Math.PI, {sin,cos,PI}=Math;
  const paper='#FFF6DA',gold='#FFCE52',ink='#0C1533',red='#EA351A',lemon='#FFDA22',plum='#39132C';
  const clamp=x=>Math.min(1,Math.max(0,x)), mix=(a,b,t)=>a+(b-a)*t;
  const smooth=x=>clamp(x)**2*(3-2*clamp(x)),out=x=>1-(1-clamp(x))**3;
  const rnd=i=>{const a=sin(i*137.43+57.2)*45327.32;return a-Math.floor(a)};
  function at(x,y,scale,angle,fn) {
    c.save();c.translate(x,y);c.rotate(angle*PI/180);c.scale(scale,scale);fn();c.restore();
  }
  function tween(a,b,t,fn) {
    at(mix(a.x,b.x,t),mix(a.y,b.y,t),mix(a.scale,b.scale,t),mix(a.angle,b.angle,t),fn);
  }
  function fill(color) { c.fillStyle=color;c.fill() }
  function stroke(color,w=1) { c.strokeStyle=color;c.lineWidth=w;c.stroke() }
  function rect(x,y,w,h,color) { c.fillStyle=color;c.fillRect(x,y,w,h) }
  function oval(x,y,rx,ry,col,r=0) {
    c.beginPath();c.ellipse(x,y,rx,ry,r,0,tau);if(col) fill(col);
  }
  function dot(x,y,r,col) { oval(x,y,r,r,col) }
  function line(x,y,x1,y1,col,w=1) {c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);stroke(col,w)}
  function path(d,col,outline,w=1) {
    const p=new Path2D(d);
    if(col){c.fillStyle=col;c.fill(p)}
    if(outline){c.lineWidth=w;c.strokeStyle=outline;c.stroke(p)}
  }
  function ramp(g,colors) {
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
  }
  const gradient=(x,y,a,b,...colors)=>ramp(c.createLinearGradient(x,y,a,b),colors);
  const halo=(x,y,r,...colors)=>ramp(c.createRadialGradient(x,y,0,x,y,r),colors);
  function star(x,y,r,col,n=4,inside=.22,angle=0) {
    c.beginPath();
    for(let i=0;i<n*2;i++) {
      const a=PI*i/n+angle, size=i%2?r*inside:r;
      c.lineTo(x+cos(a)*size,y+sin(a)*size);
    }
    c.closePath();fill(col);
  }
  const fonts={display:'bold $px Arial',label:'bold $px "Segoe UI"',body:'$px "Segoe UI"',
    serif:'$px Georgia',brand:'bold $px "Arial Black",Arial',italic:'italic bold $px Georgia'};
  function text(s,x,y,size,col,face='body',align='center',spacing=0,max=1190) {
    c.font=fonts[face].replace('$',size);
    c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';c.letterSpacing=spacing+'px';
    c.fillText(s,x,y,max);c.letterSpacing='0px';
  }
  function lettering(l,p) {
    const tracking=l.face==='label'?3:l.face==='brand'?-l.size*.052:l.face==='display'?-l.size*.045:0;
    const limit=l.align==='center'?1190:l.align==='left'?Math.max(30,1224-l.from.x):Math.max(30,l.from.x-56);
    if(l.enter!=='letters') {
      text(l.text,0,0,l.size,l.color,l.face,l.align,tracking,limit);return;
    }
    c.font=fonts[l.face].replace('$',l.size);
    const chars=Array.from(l.text),widths=chars.map(ch=>c.measureText(ch).width+tracking);
    const w=widths.reduce((a,b)=>a+b,0)-tracking;
    c.scale(Math.min(1,limit/w),1);
    let x=l.align==='center'?-w/2:l.align==='right'?-w:0;
    chars.forEach((ch,i)=>{
      const u=out(p*1.55-i*.55/chars.length);
      at(x,l.size*.44*(1-u),1,8*(1-u),()=>{
        c.globalAlpha*=.12+.88*u;text(ch,0,0,l.size,l.color,l.face,'left');
      });
      x+=widths[i];
    });
  }
  function stars(t) {
    rect(-60,-50,1400,820,halo(920,387,760,'#31478B85','#13255544','#11163200'));
    for(let i=0;i<184;i++) {
      const x=(rnd(i)*1400+10*t)%1400-60,y=rnd(i+516)*780-30;
      const r=(1.6+sin(i+t*2)*.6)*(.3+rnd(i+8));
      if(i%13===0)star(x,y,4*r,'#FFDF8F',4,.21,t*.18+i);
      else dot(x,y,r*.67,'#F5F3FF77');
    }
  }
  // Orthographic disk. The terminator follows the cosine of the phase angle.
  function moon(x,y,r,f,details=true) {
    const a=tau*f, s=cos(a), right=sin(a)>=0;
    at(x,y,r/180,0,()=>{
      dot(0,0,180,'#38487B');c.clip();
      c.save();if(!right)c.scale(-1,1);
      c.beginPath();c.arc(0,0,180,-PI/2,PI/2);
      c.ellipse(0,0,Math.max(.001,180*Math.abs(s)),180,0,PI/2,PI*1.5,s>0);
      c.closePath();fill(gradient(-140,110,126,-150,'#F4BB6A','#FFEBB4','#FFFADE'));c.restore();
      if(details) {
        for(let i=0;i<29;i++) {
          const x=rnd(i+24)*344-172,y=rnd(i+128)*344-172,r=4+Math.pow(rnd(i+38),2)*23;
          oval(x,y+3,r,r*.9,'#FFFFDF26',i);oval(x,y,r,r*.9,'#311D5133',i);
          oval(x-r*.15,y-r*.22,r*.75,r*.58,'#251D4E15',i);
        }
      }
      dot(0,0,179);stroke('#FFFFFF33',3);
    });
  }
  function diagram(l,u,t) {
    switch(l.kind) {
      case 'stars':stars(t);break;
      case 'moon': {
        const f=mix(l.values[0]??0,l.values[1]??1,smooth(u));
        dot(0,0,275,halo(0,0,275,'#F5C26544','#F5C26500'));
        if(l.from.scale>1){
          for(const r of [217,260]) {dot(0,0,r);stroke('#95BDFF55',1.4)}
          for(let i=0;i<60;i++)at(0,0,1,i*6,()=>line(217,0,i%5?222:230,0,'#C5CCFF88',1.35));
          star(260*cos(t*.44),260*sin(t*.44),15,gold);
        }
        moon(0,0,180,f);break;
      }
      case 'sunlight':
        dot(326,0,344,halo(326,0,344,'#FFB33F80','#FFB33F00'));
        dot(420,0,185,gold);
        for(let i=-3;i<=3;i++) {
          const x=172+(1-(t*.75)%1)*73;
          line(195,i*42,320,i*42,'#FFDF7F55',2);
          line(x,i*42,x+88,i*42,gold,3);
          path('M'+x+' '+i*42+'l14 -7v14Z',gold);
        }
        moon(0,0,163,.25);text('SUNLIGHT',237,-188,18,gold,'label','center',2);break;
      case 'orbit':{
        const a=-tau*smooth(u);
        for(let i=-4;i<=4;i++) {
          const x=272-(t*55)%55;
          line(x,i*52,x+85,i*52,'#FFDF7FA6',2);
          path('M'+x+' '+i*52+'l12 -6v12Z',gold);
        }
        dot(0,0,198);stroke('#B9C8FA88',2);
        c.beginPath();c.arc(0,0,198,a,0);stroke(gold,4);
        dot(0,0,105,halo(0,0,105,'#66D4FF77','#66D4FF00'));
        at(0,0,1,t*9,()=>{
          dot(0,0,69,'#3F9BEC');c.clip();
          path('M-70 -36Q-31 -73 -4 -53L-13 -24L-35 -18L-37 4L-60 -6ZM-30 3L8 21L-18 56L-26 36ZM17 -45L53 -55L74 -20L40 -7L21 20L4 -6Z','#82E0B8');
          dot(0,0,69,gradient(-69,0,55,0,'#131F58AA','#131F5800'));
        });
        text('EARTH',0,98,17,paper,'label','center',2);
        moon(198*cos(a),198*sin(a),38,.25,false);
        text('SUNLIGHT',253,-245,17,gold,'label','center',2);break;
      }
      case 'phases':
        ['New moon','First quarter','Full moon','Last quarter'].forEach((s,i)=>{
          const x=i*292-438, p=out(u*4-i*.31);
          at(x,0,.1+p*.9,0,()=>{
            c.globalAlpha*=p;moon(0,0,94,i*.25);
            text(s,0,146,28,paper,'body');
          });
        });break;
      case 'plot':{
        const v=l.values,N=v.length-1;
        const p=smooth(u),j=p*N,k=Math.min(N-1,Math.floor(j));
        const y=-mix(v[k],v[k+1],j-k)*1.87;
        for(const n of [0,50,100]) {
          line(0,-1.87*n,1010,-1.87*n,'#B5C9FF55',1.5);
          text(n+'%',-20,-1.87*n,21,paper,'body','right');
        }
        text('BRIGHT FRACTION OF THE VISIBLE DISK',0,-240,17,paper,'label','left',2);
        c.beginPath();c.moveTo(0,-v[0]*1.87);
        for(let i=1;i<=k;i++) c.lineTo(i*1010/N,-v[i]*1.87);
        c.lineTo(1010*p,y);stroke(l.color,5);
        c.lineTo(1010*p,0);c.lineTo(0,0);fill(gradient(0,-187,0,0,l.color+'65',l.color+'08'));
        dot(1010*p,y,10,paper);dot(1010*p,y,20,l.color+'40');
        ['NEW','FIRST QUARTER','FULL','LAST QUARTER','NEW'].forEach((s,i)=>text(s,i*252.5,45,18,paper,'label','center',2));
        break;
      }
    }
  }

// Artwork routines
  function tale(l,u,t) {
    const n=l.values[0]??0;
    if(l.kind==='fly'){
      const blink=n===2||n===3 ? Math.pow(.5+.5*cos(4.7*t+(n===3?PI:0)),3) : .6+.21*sin(4*t);
      const intensity=n===1?.14:blink;
      at(0,12*sin(t*3.3+n),1,4*sin(3*t+n),()=>{
        const body='#191732', edge='#694061';
        // Thin translucent wings hinge separately from the thorax.
        for (const side of [-1,1]){
          at(0,-3,1,side*(43+18*cos(22*t)),()=>{
            oval(0,-53,18,51,'#FFEEBC77');stroke('#FFFAD1A8',1.5);
            path('M0 -8 Q-7 -51 2 -100 M-2 -48L13 -76 M-2 -71L-14 -82',null,'#FFF4DF91',1.4);
          });
          const foot=4*sin(3.3*t+side);
          line(9*side,41,15*side,69+foot,body,4);oval(16*side,69+foot,6,3,body);
        }
        dot(0,37,75+intensity*102,halo(0,37,75+intensity*102,'#FFE299AA','#FF9C3744','#FF851200'));
        oval(0,27,26,36,body);
        oval(0,38,24,24,halo(0,38,32,'#FFFFE4',intensity>.35?'#FFEF77':'#FBB34A','#FF7338'));
        c.save();c.globalAlpha*=intensity;
        dot(0,39,100,halo(0,39,100,'#FFFFE4','#FFCC523B','#FFBF4300'));c.restore();
        for(const side of [-1,1]){
          const tip=side*(27+4*sin(t*3+side));
          c.beginPath();c.moveTo(side*13,-43);c.quadraticCurveTo(side*12,-72,tip,-75+side*2);stroke(body,3);
          dot(tip,-75+side*2,5,'#FFDC8F');
          c.beginPath();c.moveTo(side*21,12);c.quadraticCurveTo(side*37,18,side*35,28+4*cos(t*4+side));stroke(body,4);
          dot(side*35,28+4*cos(t*4+side),3.6,body);
        }
        const cloth=n===3?'#6BD3BF':'#F2604C';
        at(0,5,.98,10*sin(5*t),()=>{
          c.scale(n===3?-1:1,1);
          path('M-12 0 Q-54 34 -92 13 L-84 7L-92 -1Q-58 17 -19 -9Z',cloth);
          path('M-79 4L-77 17',null,'#FFE2A5',4);
        });
        oval(0,4,29,10,cloth);
        oval(0,-23,39,33,body);stroke(edge,1.3);
        oval(0,-19,31,24,'#39233E');
        const open=Math.max(.08,clamp(Math.abs(((t+n*.37+.6)%2.32)-1.16)*15));
        for(const side of [-1,1]){
          const x=side*13+(n===3||n===1?-4:4);
          oval(x,-20,4,open*7,paper);dot(x+1,-23,1.6,'#FFFFFF');
          oval(side*21,-11,5,2.7,'#FC906B99');
          if(n===1)line(x-side*4,-31,x+side*4,-28,paper,1.5);
        }
        path(n===1?'M-7 -7Q-3 -11 1 -7':'M-4 -10Q1 -4 6 -10',null,paper,1.7);
        path('M-32 -34Q-23 -55 5 -52',null,'#FDCE9777',2);
      });return;
    }
    if(l.kind==='swarm') {
      for(let i=1;i<=100;i++) {
        const x=157+rnd(i)*979+21*sin(t*1.6+i*37);
        const y=181+312*rnd(i+420)+16*cos(i+t*2);
        const k=smooth(3*u-rnd(i+99)*1.55)*(.64+.36*sin(i+4*t));
        const r=2+rnd(i+14)*4;
        c.save();c.globalAlpha*=k;
        dot(x,y,6*r,halo(x,y,6*r,'#FFDC87BB','#FF8C4300'));dot(x,y,r,'#FFF4B0');c.restore();
      }
      return;
    }
    const dusk=n===0;
    const sunny=n===4;
    const water=518;
    rect(-75,-55,1430,800,gradient(0,10,0,water,
      dusk?'#272349':'#0A1333',dusk?'#83456A':sunny?'#4E3469':'#1B3761',
      dusk?'#F08266':sunny?'#B76169':'#39588B',dusk?'#FFD987':sunny?'#FFAE61':'#5580A4'));
    const light=dusk?924:n===1?260:n===2?994:n===3?728:952;
    const height=dusk?311+131*u:231-19*u;
    dot(light,height,240,halo(light,height,240,dusk?'#FFD461CC':'#FFEC9B40','#FFF7D600'));
    if(dusk)dot(light,height,79,'#FFF2B7');
    else {
      c.beginPath();c.arc(light,height,39,-.25*PI,1.25*PI);
      c.bezierCurveTo(light-18,height+22,light+35,height+23,light+27.57,height-27.57);
      fill('#FFF1BE');
    }
    for(let i=0;i<137;i++){
      const x=rnd(50+i)*1380-50,y=270*rnd(i+221)+20;
      if(y<151 && x>117 && x<1160)continue;
      const r=(.8+sin(t*2+i)*.5)*rnd(i+45)*2;
      if(i%10===0)star(x,y,r*3,'#FFF4D9A8');
      else dot(x,y,r,'#FFF4D9BF');
    }
    for(let j=0;j<3;j++) {
      const h=346+67*j;
      c.beginPath();c.moveTo(-60,565);
      for(let x=-60;x<=1350;x+=4){
        const a=x+123*n+t*(3+j*3);
        c.lineTo(x,h+31*sin(a*.008+j*6)+18*sin(a*.014)+9*sin(a*.025)-.00016*(x-640)**2);
      }
      c.lineTo(1350,555);c.closePath();
      fill((dusk?['#80425E99','#5B335B','#30274F']:sunny?['#713D65','#46305B','#251E43']:['#27395CA8','#1B2E53','#142142'])[j]);
    }
    for(let i=0;i<56;i++) {
      const x=i*27-84-t*5;
      const h=52+rnd(i+16)*63+Math.pow(Math.abs(x-640)/640,2)*140;
      at(x,523,h/100,0,()=>{
        const col=dusk?'#34244D':'#142041';
        path('M0 -100L-12 -60L-7 -62L-19 -34L-11 -37L-26 0L26 0L11 -37L19 -34L7 -62L12 -60Z',col);
      });
    }
    rect(-30,water,1340,240,gradient(0,water,0,719,dusk?'#D56F66':sunny?'#944D6B':'#3B5784','#1D2446','#0F1830'));
    for(let i=1;i<178;i++){
      const y=water+190*rnd(i+424),x=i%3===0?light+sin(12*i+1.2*t)*(42+(y-water)*.6):rnd(i+808)*1280;
      const w=(6+56*rnd(i+13))*(1+.64*sin(i+3*t));
      oval(x+21*sin(t+i),y,w,1+rnd(i+3),i%3===0?(dusk||sunny?'#FFDD8E99':'#8BB7DD57'):'#FFC7B528');
    }
    for(let i=0;i<54;i++){
      const x=(rnd(i+550)*1400+19*t)%1400;
      const y=295+257*rnd(i+71)+23*sin(2*t+i);
      dot(x,y,rnd(i+62)*2.4,'#FFF1CE7F');
    }
    // Rushes in the foreground bend with the same gust across the bank.
    for(const side of [-1,1])at(side===1?0:W,H,1,0,()=>{
      c.scale(side,1);
      for(let i=0;i<41;i++){
        const x=rnd(i+41)*526-48,h=(120+310*rnd(i+90))*Math.pow(1-x/520,2)+25;
        const a=(sin(i+2.2*t)*.045+.25*sin(i*28)+.11)*h;
        const col=i%3?'#0C142D':'#161A32';
        c.beginPath();c.moveTo(x,3);c.quadraticCurveTo(x,-h*.72,x+a,-h);
        c.quadraticCurveTo(x+12,-h*.54,x+10,3);fill(col);
        if(i%4===0)oval(x+a,-h,6,24,col,a/h);
      }
      path('M-12 0L-12 -90Q102 -112 256 -39T650 -1L650 34L-12 34Z','#0A1025');
    });
  }
  function product(l,u,t) {
    if(l.kind==='spark')return star(0,0,38+10*cos(4*t),l.color,4,.24,t);
    if(l.kind==='burst'){
      at(640,360,1,12*t,()=>{
        for(let i=0;i<20;i++)at(0,0,1,i*18,()=>path('M0 0L970 -60L970 60Z',l.color+'30'));
      });return;
    }
    if(l.kind==='fizz'){
      for(let i=1;i<=74;i++){
        const r=2+12*rnd(i+4)**2,y=780-(rnd(i+135)*860+t*(45+87*rnd(i+7)))%860;
        const x=rnd(i+74)*1300+sin(i*68+t*1.6)*17;
        dot(x,y,r,'#FFFFFF18');stroke('#FFFFFF88',1.2);
        dot(x-r*.38,y-r*.38,r*.22,'#FFFFFFE0');
        if(i%10===0)star(x+30,y+20,10*(1+.5*cos(i+t*3)),paper);
      }
      return;
    }
    if(l.kind==='slice'){
      dot(6,10,199,'#71121A35');
      dot(0,0,198,gradient(-186,-96,100,180,'#FFAF13','#FF7406','#CD390C'));
      dot(0,0,182,'#FFDE83');dot(0,0,171,'#FFF2BE');
      for(let i=0;i<10;i++)at(0,0,1,i*36,()=>{
        path('M21 -3Q24 -7 32 -9L146 -43Q162 -47 162 -26Q169 0 162 28Q162 47 145 42L31 9Q16 7 21 -3',
          gradient(14,0,168,24,'#FFCB3E',i%2?'#FF8710':'#FF9D0A','#F2620B'));
        for(let j=1;j<=32;j++) {
          const a=12*(rnd(i*94+j)-.5),b=37+99*rnd(i*17+j+51),y=(rnd(i*38+j+4)-.5)*b*.44;
          oval(b,y,4+13*rnd(i*41+j+5),1.7+rnd(i*34+j),j%3?'#FFF8AB79':'#E347174D',a*.03+y/b);
        }
        if(i%3===0)oval(59,2,12,5,'#FFF8BB',.21);
        for(let j=0;j<13;j++)dot(182+8*rnd(i*8+j),j*8-54,1.6,'#9D321955');
      });
      dot(0,0,14,'#FFEA9A');return;
    }
    // A curled rim and side lighting follow the can's profile. Highlights travel across the lacquer.
    const metal=gradient(-123,0,128,0,'#533B38','#FFFAEA','#BDADA1','#FFFCF5','#F2DEC9','#8A7262','#FFFAEA','#603A36');
    const shell='M-108 -239 Q-108 -229 -119 -214 Q-129 -204 -129 -184 L-129 193 Q-129 208 -117 218 L-111 234 Q-107 244 0 244 Q107 244 111 234 L117 218 Q129 208 129 193 L129 -184 Q129 -204 119 -214 Q108 -229 108 -239Z';
    path('M-111 224L-107 245Q0 261 107 245L111 224Z',metal,plum,1.3);
    path(shell,gradient(-129,0,129,0,'#D97504','#FFBA04','#FFE336','#FFF071','#FFD20D','#F99700','#BD5305'),plum,1.6);
    c.save();c.clip(new Path2D(shell));
    rect(-140,-218,280,25,gradient(0,-218,0,-193,'#CB5E0033','#FFF9A636','#FFFD6100'));
    for(let i=0;i<3;i++)at(-25+i*38,12+i*5,1,-18,()=>path('M-193 175Q-98 -14 -18 92Q42 143 155 -15L193 103Q59 203 -16 146Q-82 94 -157 239Z',
      ['#FC7515','#FF421C','#BA1A22'][i]));
    at(0,108,.275,0,()=>product({...l,kind:'slice'},u,t));
    text('S P A R K L I N G',0,-169,14,plum,'label');
    at(-3,-47,1,-10,()=>{
      c.scale(.79,1.55);
      text('ZEST',3,4,111,plum,'brand','center',-8,313);
      text('ZEST',-3,-1,111,red,'brand','center',-8,313);
    });
    text('ORANGE',0,192,23,plum,'brand','center',2);
    text('330 ML',0,218,12,plum,'label','center',1.5);
    const gleam=-82+78*sin(t*1.4);
    rect(-131,-248,262,495,gradient(gleam-35,0,gleam+35,0,'#FFFDFF00','#FFFBE649','#FFFBF500'));
    rect(-130,-237,260,478,gradient(-130,0,130,0,'#731C176E','#FBDD6200','#FFEF8700','#FBB44300','#5E0E125E'));
    for(let i=0;i<98;i++){
      const x=rnd(i+17)*250-125,y=rnd(i+50)*393-195+9*u,r=1.1+4*rnd(i+400)**3;
      if(Math.abs(x)<102 && y>-107 && y<50)continue;
      oval(x,y,r,r*1.18,gradient(x-r,y-r,x+r,y+r,'#5F111269','#FFFABE38','#FFFDC5D0'));
      dot(x-.32*r,y-.48*r,r*.22,'#FFFFFFE0');
    }
    c.restore();
    oval(0,-238,111,10,'#8D7160');stroke(metal,7);
    oval(0,-242,112,10,metal);oval(0,-242,100,6,'#8E7566');
    oval(0,-243,94,4,metal);
    star(91,-245,15+9*sin(t*4),paper,4,.18,t*.41);
  }
  function scene(s,f) {
    const p=f/(s.frames-1),t=f/30;
    rect(0,0,W,H,s.background);
    if(s.plate){
      c.save();c.translate(0,H);c.scale(1,-1);c.drawImage(s.plate,0,0,W,H);c.restore();
    }
    if(s.world)c.drawImage(drawWorld(s.world,p),0,0,W,H);
    at(640,360,1,0,()=>tween(s.camera.from,s.camera.to,smooth(p),()=>{
      c.translate(-640,-360);
      for (const l of s.layers) {
        if(f<l.start || f>=l.end) continue;
        const u=(f-l.start)/Math.max(1,l.end-l.start-1);
        const q=clamp((f-l.start+1)/Math.min(27,(l.end-l.start)*.42));
        tween(l.from,l.to,smooth(u),()=>{
          if(l.enter==='rise'){c.translate(0,52*(1-out(q)));c.globalAlpha*=out(q)}
          if(l.enter==='fade')c.globalAlpha*=smooth(q);
          if(l.enter==='pop'){const z=out(q)+sin(q*PI)*.1;c.scale(z,z)}
          switch(l.kind){
            case 'type':
              if(s.plate||s.world?.plate){c.shadowColor='#12141A';c.shadowBlur=9;c.shadowOffsetY=2}
              if(s.world?.environment.kind==='desert'){
                c.shadowColor='#221223';c.shadowBlur=8;c.shadowOffsetY=2;
                c.globalAlpha*=smooth((l.end-f)/15);
              }
              lettering(l,q);break;
            case 'circle':dot(0,0,l.size,l.color);break;
            case 'star':star(0,0,l.size*3,l.color,10,.65);break;
            case 'bar':rect(-l.size,-10,l.size*2,20,l.color);break;
            case 'can':case 'slice':case 'burst':case 'fizz':case 'spark':product(l,u,t);break;
            case 'valley':case 'fly':case 'swarm':tale(l,u,t);break;
            default:diagram(l,u,t);
          }
        });
      }
    }));
  }
  let f=Math.min(film.frames-1,Math.max(0,Math.floor(frame))), i=0;
  while(f>=film.scenes[i].frames) f-=film.scenes[i++].frames;
  const s=film.scenes[i],previous=film.scenes[i-1],p=smooth((f+1)/Math.min(20,Math.floor(s.frames/3)));
  c.save();c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
  if(previous && p<1 && s.transition!=='cut'){
    scene(previous,previous.frames-1);
    if(s.transition==='dissolve') {
      // Blend the incoming scene as one opaque surface, including its background.
      const buffer=canvas.ownerDocument.createElement('canvas');
      buffer.width=canvas.width;buffer.height=canvas.height;
      paintFilm(buffer,{...film,scenes:[s],frames:s.frames},f,drawWorld);
      c.globalAlpha=p;c.drawImage(buffer,0,0,W,H);c.restore();return;
    }
    if(s.transition==='iris') {dot(640,360,p*766);stroke(s.background,32);c.clip()}
    if(s.transition==='sweep'){
      const x=p*1540;
      c.beginPath();c.moveTo(0,0);c.lineTo(x,0);c.lineTo(x-258,H);c.lineTo(-258,H);c.closePath();c.clip();
    }
  }
  scene(s,f);c.restore();
}
