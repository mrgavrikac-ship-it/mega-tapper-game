(()=>{
    function enter(){
        if(Date.now()>=Date.parse('2027-01-17T00:00+03:00')||Date.now()<Date.parse('2027-01-16T00:00+03:00')) location.replace('./');
    }
    enter();setInterval(enter,1000);addEventListener('pageshow',enter);
    const canvas=document.querySelector('canvas'),c=canvas.getContext('2d');
    const music=document.querySelector('audio');
    const start=performance.now(),clamp=x=>Math.max(0,Math.min(x,1)),ease=x=>clamp(x)**2*(3-2*clamp(x));
    let audio,wind,w,h,t=0,last=0;
    const level=Number(localStorage.getItem('tap_music_volume')??35)/100;
    music.volume=level;
    function sound(){
        if(t>18||localStorage.getItem('tap_music')==='off'||!level)return;
        music.play().catch(()=>{});
        if(!window.AudioContext)return;
        if(audio){audio.resume().catch(()=>{});return}
        audio=new AudioContext();
        const buffer=audio.createBuffer(1,audio.sampleRate*2,audio.sampleRate);
        const data=buffer.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        const source=audio.createBufferSource(),filter=audio.createBiquadFilter();
        source.buffer=buffer;source.loop=true;filter.type='lowpass';filter.frequency.value=780;
        wind=audio.createGain();wind.gain.value=0;
        source.connect(filter).connect(wind).connect(audio.destination);source.start();
    }
    sound();for(const e of ['pointerup','keydown'])addEventListener(e,sound);
    function accent(f,duration,level){
        if(!audio||audio.state!=='running')return;
        const osc=audio.createOscillator(),g=audio.createGain(),now=audio.currentTime;
        osc.frequency.value=f;osc.type='triangle';g.gain.setValueAtTime(level,now);
        g.gain.exponentialRampToValueAtTime(.0001,now+duration);
        osc.connect(g).connect(audio.destination);osc.start();osc.stop(now+duration);
    }
    function resize(){
        const r=Math.min(devicePixelRatio,1.7);
        canvas.width=(w=innerWidth)*r;canvas.height=(h=innerHeight)*r;c.setTransform(r,0,0,r,0,0);
    }
    resize();addEventListener('resize',resize);
    function dot(x,y,r,color){
        c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,7);c.fill();
    }
    function line(x,y,u,v,color,width){
        c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineCap='round';c.lineWidth=width;c.strokeStyle=color;c.stroke();
    }
    function rect(x,y,w,h,r,color){
        c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
    }
    const icing='#fff8e4',biscuit='#ba5c23';
    function limb(x,y,a,length){
        c.save();c.translate(x,y);c.rotate(a);
        line(0,0,0,length,'#723318',33);line(0,0,0,length,biscuit,28);
        for(let i=-12;i<12;i+=6)line(i,length-10+3*Math.cos(i/3),i+6,length-10+3*Math.cos((i+6)/3),icing,4);
        c.restore();
    }
    function character(x,y,walk,step,move){
        c.save();c.translate(x,y+Math.abs(step)*5*walk);
        c.scale(1,1-.13*Math.sin(Math.PI*clamp((t-6.3)/1.4)));
        limb(-16,-51,.2+step*walk*.47,38);limb(16,-51,-.2-step*walk*.47,38);
        c.rotate(.045*step*walk);
        rect(-32,-124,64,86,30,biscuit);
        for(let i=0;i<3;i++)dot(0,-97+20*i,6,['#ec284b','#71e9dc','#ffee55'][i]);
        c.save();c.translate(0,-151);c.rotate(.12*Math.sin(3*t)*walk-.13*move);
        dot(0,0,51,'#773615');dot(0,-2,48,'#d68138');
        for(const k of [-1,1]){
            dot(18*k,-2,8,'#3b170c');dot(18*k-2,-5,3,'white');dot(31*k,12,6,'#ed7970');
        }
        c.beginPath();c.arc(0,7,17,.25,Math.PI-.25);c.lineWidth=5;c.strokeStyle=icing;c.stroke();
        c.beginPath();c.moveTo(-44,-27);c.quadraticCurveTo(-9,-122,56,-45);c.lineTo(35,-49);c.lineTo(41,-27);c.fillStyle='#bc123a';c.fill();
        line(-42,-27,41,-29,icing,14);dot(55,-45,11,icing);c.restore();
        const wave=ease((t-9)/.5);
        limb(-27,-98,-.5+move*.95,45);
        limb(27,-98,.6-move-wave*(1.94+.36*Math.sin(11*t)),47);
        c.restore();
    }
    function foreground(base,s){
        const snow=c.createLinearGradient(0,base-45*s,0,h);
        snow.addColorStop(0,'#fff4ec');snow.addColorStop(.21,'#dae8ff');
        snow.addColorStop(.6,'#96b2dc');snow.addColorStop(1,'#536fa6');
        c.beginPath();c.moveTo(0,base-54*s);
        c.bezierCurveTo(w*.28,base+2*s,w*.68,base-90*s,w,base-38*s);
        c.lineTo(w,h);c.lineTo(0,h);c.closePath();c.fillStyle=snow;c.fill();
        for(let j=0;j<3;j++){
            c.beginPath();c.moveTo(0,base+50*s+j*42*s);
            c.quadraticCurveTo(w*.45,base+105*s+j*32*s,w,base+25*s+j*42*s);
            c.strokeStyle='#ffffff26';c.lineWidth=11*s;c.stroke();
        }
        c.save();c.translate(w*.5-30*s,base);c.scale(s,.1*s);
        const shadow=c.createRadialGradient(0,0,0,0,0,210);
        shadow.addColorStop(0,'#23427288');shadow.addColorStop(1,'#23427200');
        dot(0,0,210,shadow);c.restore();
    }
    function sign(x,y,tilt){
        c.save();c.translate(x,y);c.rotate(tilt);
        rect(-12,-109,24,109,5,'#6f351c');rect(-8,-91,7,89,4,'#b07044');
        rect(-162,-155,324,122,14,'#422114');rect(-162,-161,324,121,14,'#ffcd76');
        rect(-158,-157,316,113,11,'#75351f');
        for(let i=0;i<26;i++)line(-149,-151+i*4,149,-151+i*4+Math.sin(i)*3,'#ca815323',2);
        line(-149,-161,149,-161,icing,10);
        c.textAlign='center';c.fillStyle=icing;c.font='bold 22px Georgia';
        c.fillText('НОВОГОДНИЙ СЕЗОН',0,-123,297);c.fillText('ЗАВЕРШЁН!',0,-94);
        c.font='italic 19px Georgia';c.fillText('Спасибо, что были с нами!',0,-61);
        for(const k of [-1,1])c.fillText('❄',132*k,-94);
        c.restore();
    }
    const flakes=Array.from({length:950},()=>[Math.random(),Math.random(),Math.random()]);
    function frame(now){
        t=(now-start)/1000;
        if(t>22&&t-last<.05){requestAnimationFrame(frame);return}
        const storm=ease((t-10)/5)*(1-ease((t-16)/4)),white=ease((t-13)/3.6);
        music.volume=level*(1-ease((t-10)/6));
        if(wind)wind.gain.value=.36*storm;
        if(t>20&&last<=20){music.pause();if(audio)audio.close().catch(()=>{})}
        for(const beat of [2,2.5,3,3.5,4,4.5,5,5.5,6,8,8.5])if(last<beat&&t>=beat)accent(95,.15,.045);
        if(last<7&&t>=7)accent(172,.3,.22);
        if(last<9&&t>=9)accent(880,1.2,.08);
        last=t;c.clearRect(0,0,w,h);
        if(white<1){
            const s=Math.min(w/534,h/440),inward=ease((t-1.6)/4.6),move=ease((t-7.7)/1.4);
            foreground(h*.77,s);
            c.save();c.translate(w*.5+(1-inward)*w*.82,h*(.71+.06*inward));c.scale(s*(.46+.54*inward),s*(.46+.54*inward));
            c.save();c.translate(-42+move*226,0);c.scale(1,.12);dot(0,0,66,'#21335d55');c.restore();
            character(-42+move*226,-1,1-inward+Math.sin(move*Math.PI),Math.sin(t*6.28),move);
            sign(-30,-45*(1-ease((t-6.45)/.55)),.06*Math.sin(t*5)*(1-inward)+.07*Math.sin((t-7)*13)*ease((t-6.9)*10)*(1-ease(t-7)));
            if(t>6.9){
                for(let i=-4;i<=4;i++)dot(-30+i*5,1,6-Math.abs(i),i%2?'#daeaff':'#f3fbff');
            }
            if(t<8.8){
                const hands=1-ease((t-7.8)/.8);
                for(const side of [-1,1]){
                    const x=-37+side*61;
                    dot(x,-145-46*(1-ease((t-6.45)/.55)),12*hands,'#b25b29');
                    dot(x,-148-46*(1-ease((t-6.45)/.55)),8*hands,'#d38344');
                }
            }
            if(t>=7&&t<8)for(let i=0;i<35;i++)dot(-30+(i-17)*(t-7)*5,-Math.sin((t-7)*Math.PI)*(i%7)*7,3*(8-t),icing);
            c.restore();
        }
        c.fillStyle='rgba(227,244,255,'+white+')';c.fillRect(0,0,w,h);
        for(let i=0;i<100+storm*840;i++){
            const [a,b,z]=flakes[i];
            dot(((a+t*(.014+z*.012)+storm*(t-10)*.37+Math.sin(b*20+t)*.03+1)%1)*w,((b+t*(.05+z*.08)+storm*Math.sin(a*22+t)*.11+1)%1)*h,1+z*z*(3+storm*15),'#ffffffbb');
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
