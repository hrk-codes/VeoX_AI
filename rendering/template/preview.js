// Trusted Canvas 2D story plates. Scene strings are data, never markup or executable drawing instructions.
for (const shot of JSON.parse(document.getElementById('shots').textContent)) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  const {palette, variant, title, characters, environment, camera, objects, description} = shot;
  const [accent, secondary, middle, light = '#FFDA82', pale = '#FFF8E4'] = palette;
  const phase = /resolution/i.test(shot.beat) ? 2 : /development/i.test(shot.beat) ? 1 : 0;
  const subject = [title, description, ...objects].join(' ');
  const ink = '#10263B';
  const paper = '#FFF8E4';
  let seed = 29 + variant * 337;
  for (const char of JSON.stringify(shot)) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function fill(color) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  function oval(x, y, rx, ry, color, angle = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    fill(color);
  }
  function rect(x, y, w, h, color, radius = 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    fill(color);
  }
  function shape(color, points) {
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    ctx.closePath();
    fill(color);
  }
  function stroke(color, width, path) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke(new Path2D(path));
  }
  function gradient(top, bottom, end = 540) {
    const paint = ctx.createLinearGradient(0,0,0,end);
    paint.addColorStop(0,top);
    paint.addColorStop(1,bottom);
    return paint;
  }
  function place(x, y, scale, angle, paint) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(scale,scale);
    paint();
    ctx.restore();
  }
  function drop(x,y,scale,color) {
    place(x,y,scale,0,() => {
      ctx.fillStyle = color;
      ctx.fill(new Path2D('M0 -60 C-10 -30 -40 -8 -40 16 A40 40 0 0 0 40 16 C40 -8 10 -30 0 -60'));
      stroke('#ffffffc0',6,'M-15 -2 Q-29 18 -15 32');
    });
  }
  function cloud(x,y,scale,color) {
    place(x,y,scale,0,() => {
      rect(-120,-25,240,50,color,25);
      oval(-60,-20,45,45,color);
      oval(0,-38,59,59,color);
      oval(66,-14,38,38,color);
    });
  }
  function trees(side) {
    for (let i=0;i<15;i++) {
      const x = side === 1 ? i*14 : 960-i*14;
      const size = (1 - i/16) * (.45 + random() * .65);
      place(x,410-i*3,size,0,() => {
        rect(-3,-35,6,45,ink);
        for (let k=0;k<3;k++) {
          const w = 42-k*9;
          shape(ink,[[-w,-k*47],[0,-105-k*39],[w,-k*47]]);
        }
      });
    }
  }
  const night = /night|moon|stars/i.test(environment);
  const sunset = /sunset|dusk|twilight/i.test(environment);
  function sky(top, bottom, height = 540) {
    const skyTop = night ? '#101C44' : sunset ? '#6A488C' : top;
    const skyBottom = night ? '#63598B' : sunset ? '#FF9E79' : bottom;
    rect(-250,-200,1500,960,gradient(skyTop,skyBottom,height));
    if (night) {
      for (let i=0;i<140;i++) oval(random()*960,random()*330,1.4,1.4,'#FFFFFFBC');
    }
  }
  function landscape() {
    sky(accent,'#FFE7AC',370);
    const sunX = 718 + 55*Math.sin(variant);
    oval(sunX,139,110,110,'#fff3a933');
    oval(sunX,139,87,87,'#fff3a945');
    oval(sunX,139,68,68,night ? paper : '#FFD269');
    cloud(150,108,.59,'#fff8e4c9');
    cloud(850,197,.42,'#fff8e4c9');
    for (const [x,y,w] of [[92,141,220],[272,185,200],[674,207,190],[864,112,245]]) {
      shape(secondary,[[x-w,364],[x,y],[x+w,364]]);
      shape('#122D4859',[[x,y],[x+w,364],[x+55,364]]);
      const slope = w/(364-y);
      shape(paper,[[x-60*slope,y+60],[x,y],[x+61*slope,y+61],[x+14,y+42],[x-5,y+58],[x-15,y+39]]);
    }
    ctx.fillStyle = '#225273';
    ctx.fill(new Path2D('M-250 242 Q120 202 326 321 T760 278 Q890 212 1200 261 V400 H-250Z'));
    rect(-260,349,1500,380,gradient(middle,'#135078',550));
    for (let i=0;i<65;i++) {
      const y = 350+random()*184;
      rect(random()*1000,y,10+random()*93,1+random()*3,'#CEFBFF66',2);
      if (i%3 === 0) rect(sunX-50+random()*85,y,random()*59+6,3,'#FFE09B99',2);
    }
    trees(1);
    trees(-1);
    oval(-40,421,285,38,ink);
    oval(990,400,260,37,ink);
    if (phase === 0) {
      for (const x of [367,480,593]) {
        place(x,334,.86,0,() => {
          stroke('#FFFFFFBC',8,'M0 65 C-55 0 50 -14 0 -85');
          stroke('#FFFFFFBC',8,'M-9 -59 L0 -85 L25 -76');
        });
      }
      drop(481,173,1.07,'#116DAB');
    } else {
      cloud(480,203,1.55,'#90C4D5');
      cloud(461,186,1.45,paper);
      cloud(541,201,1.15,'#E0F7FF');
      if (phase === 1) {
        for (let i=0;i<13;i++) drop(315+random()*305,234+random()*90,.12+random()*.15,'#F9FFFF');
        drop(486,284,.72,'#1269A5');
      } else {
        for (let i=0;i<54;i++) {
          const x = 272+random()*405;
          const y = 222+random()*166;
          stroke('#D4F5FFCA',3,'M'+x+' '+y+' l-9 22');
        }
        drop(450,318,.88,'#1977AA');
        for (const r of [23,53,91]) stroke(paper,3,'M'+(451-r)+' 404 a'+r+' '+r*.16+' 0 1 0 .01 -.01');
      }
    }
  }
  function cafe() {
    sky('#241511',accent);
    for (let i=0;i<39;i++) oval(random()*970,random()*330,21,21,'#FFCA8033');
    shape('#FFCA803D',[[-120,350],[350,-90],[522,-90],[78,350]]);
    rect(-200,358,1550,400,'#6E3826');
    oval(478,411,301,44,'#200E0D94');
    if (phase === 0) {
      for (let i=0;i<32;i++) {
        place(128+random()*722,239+random()*145,.35+random()*.44,random()*3,() => {
          oval(0,0,84,52,'#381D18');
          oval(-3,-9,79,47,'#9F5836');
          stroke('#401F1B',8,'M-69 4 C-25 -27 32 18 70 -11');
        });
      }
      place(475,221,1.73,-.49,() => {
        oval(0,0,94,55,'#B96939');
        stroke('#EDAF7B',4,'M-73 -20 Q-40 -49 22 -43');
        stroke('#492219',11,'M-80 3 C-27 -26 32 22 78 -8');
      });
      return;
    }
    if (phase === 2) {
      rect(586,88,202,302,secondary,11);
      rect(600,106,174,11,ink);
      oval(688,228,42,60,paper,.5);
      stroke('#6D3926',7,'M713 181 Q670 216 668 276');
    }
    place(phase === 1 ? 462 : 358,244,phase === 1 ? 1.17 : .91,0,() => {
      oval(0,132,208,30,'#CCAE8E');
      oval(146,29,80,61,paper);
      oval(152,29,48,36,'#633422');
      ctx.fillStyle = gradient(paper,'#CBA478',132);
      ctx.fill(new Path2D('M-160 -39 Q-142 137 -51 137 H51 Q142 137 160 -39Z'));
      oval(0,-39,160,55,paper);
      oval(0,-37,147,46,'#BA6C34');
      oval(0,-36,124,35,'#532513');
      stroke('#F8D197',7,'M-81 -53 C126 -81 130 -20 6 -22 Q-81 -23 -15 -44');
      if (phase === 1) stroke('#AE581E',15,'M-17 -302 Q-5 -198 2 -42');
    });
  }
  function letter() {
    sky(accent,'#CC7555');
    oval(638,146,96,96,'#FFD89B');
    for (const x of [105,460,794]) rect(x,-120,23,450,'#452B42');
    rect(-120,237,1400,480,'#A55C4F');
    for (let y=243;y<540;y+=39) rect(0,y,960,2,'#492A3F44');
    if (phase === 1) {
      for (const [x,scale] of [[387,1],[562,.78]]) {
        place(x,290,scale,0,() => {
          oval(0,-130,62,70,'#462536');
          oval(12,-122,43,48,'#F5B888');
          oval(-9,-156,54,25,'#462536',-.35);
          rect(-66,-68,132,143,secondary,49);
          rect(-37,-52,74,122,paper,12);
          stroke('#F5B888',25,'M-55 -30 L-68 52 L4 76');
        });
      }
      oval(474,388,177,46,'#FFE1A6');
      rect(309,364,332,18,'#643225',9);
      rect(356,348,236,44,'#DC985F',22);
    } else {
      place(475,277,1,-.19,() => {
        rect(-204,-112,408,243,'#2F425B',9);
        shape('#7198B8',[[-204,-112],[0,-237],[204,-112]]);
        rect(-169,-189,338,268,paper,4);
        for (let i=0;i<(phase === 0 ? 6 : 2);i++) {
          stroke('#885244',3,'M-130 '+(-143+i*29)+' q30 -16 57 0 t55 -1 t57 1 t58 -3');
        }
        shape('#4C7297',[[-204,-112],[0,16],[204,-112],[204,135],[-204,135]]);
        shape('#729AB9',[[-204,135],[0,-4],[204,135]]);
        oval(0,11,28,28,'#B93F40');
        if (phase === 2) place(152,-72,1,.61,() => {
          rect(-10,-175,20,205,ink,7);
          shape('#F4B44B',[[-10,29],[10,29],[0,59]]);
        });
      });
    }
  }
  function motor() {
    sky(ink,accent);
    for (let i=0;i<960;i+=32) {
      rect(i,0,1,540,'#ABEEFF18');
      rect(0,i,960,1,'#ABEEFF18');
    }
    place(phase === 1 ? 480 : 396,254,1,0,() => {
      if (phase !== 1) {
        rect(0,-189,242,378,'#235775');
        for (let y=-166;y<170;y+=27) rect(45,y,213,11,'#60B8CA',4);
        oval(239,0,103,189,'#183450');
        ctx.scale(.78,1);
      }
      for (const [r,c] of [[195,'#8AE5F3'],[181,'#124768'],[158,'#071B31'],[110,'#7EE6EF'],[99,'#165578']]) oval(0,0,r,r,c);
      for (let i=0;i<12;i++) place(0,0,1,Math.PI*i/6,() => {
        rect(-23,-166,46,47,i%3===0 ? '#FFE5A3' : '#E78137',9);
        for(let x=-15;x<16;x+=8) rect(x,-164,3,43,'#803B26',2);
        rect(-7,-96,14,33,'#8AD9F4',3);
      });
      oval(0,0,52,52,paper);
      oval(0,0,43,43,ink);
      if (phase === 1) {
        stroke('#FFAE5A',10,'M-208 17 A210 210 0 0 1 203 -51');
        shape('#FFAE5A',[[170,-62],[212,-17],[229,-84]]);
      } else {
        rect(-251,-38,251,76,phase === 2 ? '#FFAF56' : '#809FB2');
        rect(-251,-25,251,13,paper);
        oval(-250,0,27,38,'#47718B');
      }
    });
  }
  function poster() {
    sky(accent,secondary);
    const x = [682,518,308][phase];
    oval(x,233,175,175,light);
    shape(middle,[[-250,394],[248,204],[636,385],[1060,110],[1200,750],[-250,750]]);
    shape(ink,[[-200,280],[260,387],[807,257],[1200,475],[1200,790],[-200,790]]);
    if (/fox/i.test(subject+' '+characters)) {
      place(x,239,1,0,() => {
        shape('#E66A31',[[-139,-134],[-44,-75],[42,-75],[139,-134],[109,17],[0,118],[-109,17]]);
        shape(paper,[[-109,17],[-38,31],[0,82],[38,31],[109,17],[0,118]]);
        for(const side of [-1,1]) oval(side*52,3,7,10,ink);
        oval(0,86,15,10,ink);
      });
    } else {
      ctx.fillStyle = '#101A2ECC';
      ctx.font = '700 55px Segoe UI';
      ctx.textAlign = 'center';
      ctx.fillText(description.split(/[.!?]/)[0].slice(0,60),480,236,790);
    }
  }
  function drawProps() {
    const props = [characters,...objects].join(' ');
    if (/sailboat|boat/i.test(props)) place(656,372,1,0,() => {
      shape('#C95539',[[-56,0],[56,0],[36,17],[-32,17]]);
      stroke(ink,4,'M0 -90 V0');
      shape(paper,[[-6,-84],[-6,-7],[-52,-7]]);
      shape(light,[[5,-68],[5,-7],[44,-7]]);
    });
    if (/bird|gull/i.test(props)) {
      for (const x of [163,226,274]) place(x,100+random()*56,.74,0,() => {
        stroke(ink,5,'M-30 -14 Q-12 -18 0 0 Q14 -19 30 -14');
      });
    }
    if (/balloon/i.test(props)) place(233,174,1,0,() => {
      stroke(ink,3,'M-26 28 L-14 87 H14 L26 28');
      rect(-15,77,30,22,'#A3512F',5);
      oval(0,0,51,58,'#EF624D');
      oval(0,0,33,58,paper);
      oval(0,0,14,58,'#EF624D');
    });
    if (/person|hiker|travell?er|child|explorer/i.test(characters)) place(210,424,1,0,() => {
      stroke(ink,14,'M-7 -47 L-11 -3 M8 -47 L17 -3');
      oval(0,-98,18,22,'#E5A170');
      rect(-20,-84,40,50,'#ED6143',13);
      rect(-26,-77,36,39,secondary,9);
      oval(-4,-110,19,13,ink);
      rect(-22,-109,46,7,ink,3);
    });
    if (/snow/i.test(environment)) {
      for(let i=0;i<220;i++) oval(random()*960,random()*440,2.1,2.1,'#FFFFFFBF');
    }
  }
  const zoom = /macro|push|close/i.test(camera) ? 1.11 : 1;
  place(480+Math.sin(variant*2)*44,270,zoom + (variant%4)*.032,0,() => {
    ctx.translate(-480,-270);
    if (/droplet|vapor|lake|water cycle|evaporation/i.test(subject)) landscape();
    else if (/espresso|coffee|crema|grinder/i.test(subject)) cafe();
    else if (/letter|handwriting|dough|envelope/i.test(subject)) letter();
    else if (/rotor|motor|stator|shaft/i.test(subject)) motor();
    else poster();
    drawProps();
  });
  // Fine paper grain ties the layered cutouts together.
  const pixels = ctx.getImageData(0,0,960,540);
  for (let i=0;i<pixels.data.length;i+=4) {
    const noise = (random()-.5)*8;
    for (let channel=0;channel<3;channel++) pixels.data[i+channel] += noise;
  }
  ctx.putImageData(pixels,0,0);
  const shade = ctx.createLinearGradient(0,356,0,540);
  shade.addColorStop(0,'#07142700');
  shade.addColorStop(1,'#071427ED');
  rect(0,356,960,184,shade);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 40px Segoe UI';
  ctx.fillText(title,41,477,879);
  ctx.font = '500 19px Segoe UI';
  ctx.fillStyle = '#E5F3FB';
  const caption = [characters, ...objects.filter(o => o !== title), environment].join('   /   ');
  let line = caption;
  while (ctx.measureText(line).width > 866) line = line.slice(0,-1);
  ctx.fillText(line + (line.length < caption.length ? '…' : ''),43,512,880);
  const swatchWidth = 960 / palette.length;
  palette.forEach((color,index)=>rect(index*swatchWidth,534,swatchWidth+1,6,color));
  document.body.append(canvas);
}
