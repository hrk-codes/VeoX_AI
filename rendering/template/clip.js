(() => {
  const input = JSON.parse(document.getElementById('input').textContent);
  const ctx = document.getElementById('artboard').getContext('2d');
  const tau = Math.PI*2;
  function dot(x,y,r,alpha) {
    ctx.fillStyle = 'rgba(244,252,255,'+alpha+')';
    ctx.beginPath();
    ctx.arc(x,y,r,0,tau);
    ctx.fill();
  }
  function water(t) {
    for (let i=0;i<37;i++) {
      const u = (t*.27+i*.618)%1;
      const x = 285+(i*79)%385;
      ctx.strokeStyle = 'rgba(210,248,255,'+Math.sin(u*Math.PI)*.7+')';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x,360+(i*47)%77,2+u*34,.8+u*4,0,0,tau);
      ctx.stroke();
    }
    if (input.effect==='rain') {
      for (let i=0;i<65;i++) {
        const u = (t*(.76+i%4*.08)+i*.618)%1;
        const x = 302+(i*67)%389-u*32;
        const y = 219+173*u*u;
        ctx.strokeStyle = 'rgba(219,248,255,'+(.75*Math.sin(u*Math.PI))+')';
        ctx.lineWidth = 1+i%3;
        ctx.beginPath();
        ctx.moveTo(x,y);
        ctx.lineTo(x-1.6,y+2+17*u);
        ctx.stroke();
      }
    } else {
      for (let i=0;i<39;i++) {
        const u = (t*.37+i*.618)%1;
        const spread = input.effect==='cloud' ? 1-u : 1;
        const x = 480+spread*(Math.sin(i*42)*176+22*Math.sin(6*u+i));
        dot(x,365-u*185,1+i%5,.68*Math.sin(Math.PI*u));
      }
    }
  }
  function steam(t) {
    for(let j=0;j<4;j++) {
      for(let i=0;i<46;i++) {
        const u = (i/46+t*.49+j*.07)%1;
        const x = 342+38*j+Math.sin(9*u+t*2+j)*u*49;
        dot(x,206-207*u,5+u*18,.05*Math.sin(Math.PI*u));
      }
    }
  }
  function field(t) {
    ctx.save();
    ctx.translate(480,254);
    ctx.rotate(t*1.7);
    for (let j=0;j<3;j++) {
      ctx.rotate(tau/3);
      ctx.strokeStyle = ['#67FAFF','#FFCC66','#F2FFFF'][j];
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0,0,218,0,1.26);
      ctx.stroke();
      dot(218,0,6,.95);
    }
    ctx.restore();
  }
  function glow(t) {
    for (let i=0;i<72;i++) {
      const u = (t*.12+i*.618)%1;
      dot((i*191+u*120)%960,425-u*427,1+i%4,.48*Math.sin(Math.PI*u));
    }
  }
  window.__HF_RENDER_CAPTURE_MODE = true;
  window.__HF_EXPORT_RENDER_SEEK_CONFIG = {fps:30,fpsSource:'render-options'};
  const bytes = Uint8Array.from(atob(input.image),char=>char.charCodeAt(0));
  createImageBitmap(new Blob([bytes],{type:'image/png'})).then(image=>{
    function paint(seconds) {
      const index = Math.round(seconds*30);
      const t = (index+input.offset)/30;
      ctx.drawImage(image,0,0);
      if (input.motion) {
        if (['rise','cloud','rain'].includes(input.effect)) water(t);
        else if (input.effect==='field') field(t);
        else if (input.effect==='steam') steam(t);
        else glow(t);
      }
      document.documentElement.dataset.paintedFrame = String(index);
    }
    window.addEventListener('hf-seek',event=>paint(event.detail.time));
    paint(0);
    document.documentElement.dataset.loaded = 'yes';
  });
})();
