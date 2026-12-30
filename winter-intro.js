(() => {
    const intro = document.getElementById('winter-intro');
    const scene = intro.querySelector('.intro-scene');
    const tree = intro.querySelector('.intro-tree');
    const canvas = tree.querySelector('canvas');
    const context = canvas.getContext('2d');
    const game = document.getElementById('tap');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');

    // Two light patterns are painted once. Only their opacity changes in the lobby.
    function paintAurora(surface, phase) {
        const ctx = surface.getContext('2d');
        const {width, height} = surface;
        const sky = ctx.createRadialGradient(width*.5,height*.7,0,width*.5,height*.65,width*.72);
        sky.addColorStop(0,'#0c3150');
        sky.addColorStop(.48,'#092344');
        sky.addColorStop(1,'#030d22');
        ctx.fillStyle=sky;
        ctx.fillRect(0,0,width,height);
        ctx.globalCompositeOperation='lighter';
        function curtain(path, color, power, spread, lean){
            const [red,green,blue]=color;
            for(let i=-width*.6;i<=width*2.6;i++){
                const u=i/(width*2);
                const x=u*width;
                const y=path(u)*height;
                const ray=1+Math.sin(24*u+phase)*.16+Math.sin(43*u-phase)*.12;
                const light=(.72+.21*Math.cos(u*38+phase)+.07*Math.cos(u*190))*power;
                const gradient=ctx.createLinearGradient(0,y-spread*height*ray,0,y+height*.12);
                for(const [position,alpha] of [[0,0],[.48,.12],[.74,.32],[.88,1],[.93,.27],[1,0]]){
                    gradient.addColorStop(position,'rgba('+red+','+green+','+blue+','+alpha*light+')');
                }
                ctx.strokeStyle=gradient;
                ctx.lineWidth=1.2;
                ctx.beginPath();
                ctx.moveTo(x+lean*width*ray,y-spread*height*ray);
                ctx.lineTo(x,y+height*.12);
                ctx.stroke();
            }
        }
        curtain(u=>.98-.9*Math.abs(u-.49)+.07*Math.sin(15*u+phase),[16,82,156],.24,.65,-.13);
        curtain(u=>.96-.85*Math.abs(u-.49)+.045*Math.sin(23*u+phase),[6,142,156],.29,.72,.17);
        curtain(u=>.94-.94*Math.abs(u-.46)+.075*Math.cos(u*14+phase),[4,194,158],.44,.61,.1);
        curtain(u=>.7-1.25*Math.abs(u-.5)+.08*Math.cos(u*13+phase),[9,136,170],.22,.69,-.18);
        curtain(u=>.5-1.45*Math.abs(u-.5)+.05*Math.sin(u*21+phase),[10,155,125],.19,.55,.09);
        const shade=ctx.createRadialGradient(width*.5,height*.44,0,width*.5,height*.44,width*.51);
        shade.addColorStop(0,'#05162bd9');
        shade.addColorStop(.47,'#041629a6');
        shade.addColorStop(1,'#04162900');
        ctx.globalCompositeOperation='source-over';
        ctx.fillStyle=shade;
        ctx.fillRect(0,0,width,height);
    }
    const sky=scene.querySelectorAll('.lobby-sky canvas');
    paintAurora(sky[0],0);
    paintAurora(sky[1],1.15);

    const flakes = intro.querySelector('.intro-snow');
    for (let index = 0; index < 34; index++) {
        const flake = document.createElement('span');
        flake.textContent = ['❄', '❅', '·', '❄', '✧'][index % 5];
        flake.style.setProperty('--left', (index * 67 % 99) + '%');
        flake.style.setProperty('--top', (index * 41 % 97) + '%');
        flake.style.setProperty('--size', (8 + index * 13 % 17) + 'px');
        flake.style.setProperty('--flight', (26 + index * 7 % 24) + 's');
        flake.style.setProperty('--delay', (-index * 3.7) + 's');
        flake.style.setProperty('--drift', (index * 41 % 101 - 50) + 'px');
        flakes.append(flake);
    }

    const TAU = Math.PI * 2;
    let seed = 2849;
    function random() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }

    const branches = [];
    const ornaments = [];
    const ribbon = [];
    const gifts = Array.from(intro.querySelectorAll('.tree-gift'));
    const branchColors = ['#0d5231', '#197546', '#269d55', '#47c06d', '#92da77'];
    for (let layer = 0; layer < 15; layer++) {
        const fraction = layer / 14;
        const height = .82 - fraction * 1.61;
        const radius = .69 * (1 - fraction * .91) ** 1.09;
        const count = Math.round(17 - fraction * 9);
        for (let index = 0; index < count; index++) {
            const azimuth = index * TAU / count + layer * 2.399 + random() * .39;
            const length = radius * (.72 + random() * .31);
            const cosine = Math.cos(azimuth);
            const sine = Math.sin(azimuth);
            const root = height + (random() - .5) * .105;
            const point = (t, side = 0, lift = 0) => [
                cosine * length * t - sine * side,
                root + length * (.53 * t - .49 * t * t) - lift,
                sine * length * t + cosine * side
            ];
            const backbone = [point(.08), point(.39), point(.73), point(1)];
            const twigs = [];
            for (let step = 0; step < 9; step++) {
                const t = .23 + step * .077;
                const spread = length * (.21 - step * .016);
                for (const side of [-1, 1]) {
                    const stem = point(t + random() * .038);
                    const end = point(t + .15, side * spread, spread * (.31 + random() * .52));
                    twigs.push([stem, end]);
                    for (let needle = 1; needle <= 3; needle++) {
                        const u = needle * .23;
                        const stub = stem.map((value, axis) => value + (end[axis] - value) * u);
                        const needleEnd = [
                            stub[0] + cosine * spread * .34 - sine * spread * .15 * side,
                            stub[1] - spread * (.35 + random() * .42),
                            stub[2] + sine * spread * .34 + cosine * spread * .15 * side
                        ];
                        twigs.push([stub, needleEnd]);
                    }
                }
            }
            const outline = [
                point(.10), point(.38, length * .13, length * .07),
                point(.58, length * .17, length * .13), point(.79, length * .10, length * .085),
                point(1, 0, length * .029), point(.83, -length * .09, length * .075),
                point(.57, -length * .16, length * .10), point(.36, -length * .12, length * .06)
            ];
            branches.push({ backbone, twigs, outline, center: point(.58), index });
            if (index % 4 === layer % 4) {
                ornaments.push({
                    point: point(.92, 0, -.027),
                    color: ['#cf2854', '#f3a31d', '#569fd1', '#c65592'][(index + layer) % 4],
                    size: .020 + random() * .014
                });
            }
        }
    }
    for (let index = 0; index <= 195; index++) {
        const fraction = index / 195;
        const azimuth = fraction * TAU * 5.1;
        const radius = .73 * (1 - fraction * .93) ** 1.04;
        ribbon.push([radius * Math.cos(azimuth), .76 - fraction * 1.54, radius * Math.sin(azimuth)]);
    }
    let width = 0;
    let height = 0;
    let frame = 0;
    let previousDraw = -Infinity;
    let active = false;
    let angle = .42;

    let focusTurn = null;
    let selectedGift = null;
    let focusTimer = 0;
    const clamp = value => Math.max(0, Math.min(1, value));

    function resize() {
        if (!active) return;
        const bounds = canvas.getBoundingClientRect();
        const ratio = Math.min(devicePixelRatio || 1, 1.5);
        width = bounds.width;
        height = bounds.height;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);

        if (motion.matches) drawTree();
        schedule();
    }

    function drawAdventGarland(scale) {
        const points = gifts.slice(0, 9).map((gift, index) => {
            const y = height * .49 + scale * (.77 - index * .166) + (motion.matches ? 0 : Math.sin(angle * 4 + index) * 1.8);
            const radius = scale * (.61 - index * .056);
            const offset = Math.sin(index * 1.71 + .75) * radius * (.86 + .14 * Math.cos(angle + index));
            const x = width / 2 + offset;
            gift.style.setProperty('--x', (x / width * 100) + '%');
            gift.style.setProperty('--y', (y / height * 100) + '%');
            return [x, y];
        });
        points.push([width / 2, height * .49 - scale * .87]);
        context.save();
        context.shadowColor = '#ffd780';
        context.shadowBlur = 10;
        context.strokeStyle = '#ffd06b';
        context.lineWidth = 1.8;
        for (let index = 1; index < points.length; index++) {
            const [previousX, previousY] = points[index - 1];
            const [x, y] = points[index];
            context.beginPath();
            context.moveTo(previousX, previousY);
            context.bezierCurveTo(previousX, previousY + 9, x, y + 19, x, y);
            context.stroke();
            context.fillStyle = '#fff1ae';
            context.beginPath();
            context.arc((x + previousX) / 2, (y + previousY) / 2 + 10.5, 2.1, 0, TAU);
            context.fill();
        }
        context.restore();
    }

    function drawTree() {
        if (!width || !height) return;
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        const scale = Math.min(width * .64, height * .445);
        function project([x, y, z]) {
            const depth = x * sine + z * cosine;
            const perspective = 3.4 / (3.4 - depth);
            return [width / 2 + (x * cosine - z * sine) * scale * perspective,
                height * .49 + (y + depth * .11) * scale * perspective, depth];
        }

        context.clearRect(0, 0, width, height);
        const ground = height * .49 + scale * .99;
        context.save();
        context.translate(width / 2, ground);
        context.scale(1, .27);
        const groundGlow = context.createRadialGradient(0, 0, 0, 0, 0, scale);
        groundGlow.addColorStop(0, '#174c45bb');
        groundGlow.addColorStop(1, '#174c4500');
        context.fillStyle = groundGlow;
        context.fillRect(-scale, -scale, scale * 2, scale * 2);
        context.restore();
        const trunk = context.createLinearGradient(width / 2 - scale * .06, 0, width / 2 + scale * .06, 0);
        trunk.addColorStop(0, '#422c26');
        trunk.addColorStop(.47, '#a67b55');
        trunk.addColorStop(1, '#382423');
        context.fillStyle = trunk;
        context.fillRect(width / 2 - scale * .052, ground - scale * .22, scale * .104, scale * .21);

        const shapes = branches.map(branch => ({ branch, depth: project(branch.center)[2] }));
        for (const ornament of ornaments) {
            const point = project(ornament.point);
            shapes.push({ point, depth: point[2] + .028, ornament });
        }
        for (let index = 1; index < ribbon.length; index++) {
            const point = project(ribbon[index]);
            shapes.push({ point, depth: point[2] + .043, segment: project(ribbon[index - 1]), bulb: index % 4 === 0 });
        }
        shapes.sort((left, right) => left.depth - right.depth);
        context.lineCap = 'round';
        for (const shape of shapes) {
            if (shape.segment) {
                const [x, y] = shape.point;
                context.strokeStyle = '#d3a34e8a';
                context.lineWidth = .95;
                context.beginPath();
                context.moveTo(shape.segment[0], shape.segment[1]);
                context.lineTo(x, y);
                context.stroke();
                if (shape.bulb) {
                    const size = Math.max(1.3, scale * .011);
                    const light = context.createRadialGradient(x, y, 0, x, y, size * 3.5);
                    light.addColorStop(0, '#fff8ce');
                    light.addColorStop(.28, '#ffca69cf');
                    light.addColorStop(1, '#ffbb4200');
                    context.fillStyle = light;
                    context.fillRect(x - size * 3.5, y - size * 3.5, size * 7, size * 7);
                }
                continue;
            }
            if (shape.ornament) {
                const [x, y] = shape.point;
                const size = shape.ornament.size * scale * 3.4 / (3.4 - shape.depth);
                const glass = context.createRadialGradient(x - size * .34, y - size * .4, 0, x, y, size);
                glass.addColorStop(0, '#fff0c9');
                glass.addColorStop(.30, shape.ornament.color);
                glass.addColorStop(.78, shape.ornament.color);
                glass.addColorStop(1, '#302128');
                context.fillStyle = '#e3b669';
                context.fillRect(x - size * .22, y - size * 1.21, size * .44, size * .32);
                context.fillStyle = glass;
                context.beginPath();
                context.arc(x, y, size, 0, TAU);
                context.fill();
                continue;
            }

            const { backbone, twigs, outline, index } = shape.branch;
            const palette = Math.max(0, Math.min(3, Math.round(1.4 + shape.depth * 1.7 + index % 3 * .35)));
            const [startX, startY] = project(outline[0]);
            context.fillStyle = palette > 1 ? '#12623b' : '#0b4229';
            context.beginPath();
            context.moveTo(startX, startY);
            for (let vertex = 1; vertex < outline.length; vertex++) {
                const [x, y] = project(outline[vertex]);
                context.lineTo(x, y);
            }
            context.closePath();
            context.fill();
            context.strokeStyle = branchColors[palette];
            context.lineWidth = Math.max(.8, scale * .007);
            context.beginPath();
            for (let node = 0; node < backbone.length; node++) {
                const [x, y] = project(backbone[node]);
                if (node === 0) context.moveTo(x, y);
                else context.lineTo(x, y);
            }
            context.stroke();
            context.strokeStyle = branchColors[palette + 1];
            context.globalAlpha = .86;
            context.lineWidth = Math.max(.53, scale * .0031);
            context.beginPath();
            for (const [start, end] of twigs) {
                const [x, y] = project(start);
                const [endX, endY] = project(end);
                context.moveTo(x, y);
                context.lineTo(endX, endY);
            }
            context.stroke();
            context.globalAlpha = 1;
        }
        drawAdventGarland(scale);
        const tip = project([0, -.90, 0]);
        tree.style.setProperty('--star-top', (tip[1] / height * 100) + '%');
    }

    function render(time) {
        frame = 0;
        if (!active || document.hidden) return;
        if (time - previousDraw >= 38) {
            if (focusTurn) {
                const progress = clamp((time - focusTurn.start) / 850);
                angle = focusTurn.from + focusTurn.distance * (1 - (1 - progress) ** 3);
            } else if (!selectedGift && !motion.matches && Number.isFinite(previousDraw)) {
                angle = (angle + Math.min(70, time - previousDraw) * .000135) % TAU;
            }
            previousDraw = time;
            drawTree();
        }
        if (!motion.matches) schedule();
    }

    function schedule() {
        if (!frame && active && !document.hidden) frame = requestAnimationFrame(render);
    }

    new ResizeObserver(resize).observe(scene);
    document.addEventListener('visibilitychange', () => {
        previousDraw = -Infinity;
        schedule();
    });
    motion.addEventListener('change', resize);

    const giftPanel = document.getElementById('advent-door');

    function closeGift(restoreFocus = true) {
        clearTimeout(focusTimer);
        giftPanel.hidden = true;
        tree.classList.remove('focusing');
        const gift = selectedGift;
        selectedGift?.removeAttribute('aria-current');
        selectedGift = null;
        focusTurn = null;
        if (restoreFocus) gift?.focus({ preventScroll: true });
        schedule();
    }

    intro.addEventListener('tap:pass-change', () => closeGift(false));
    scene.addEventListener('click', event => {
        if (selectedGift && !event.target.closest('#advent-door, .tree-gift, .tree-passes')) closeGift();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && selectedGift && document.getElementById('amodal').style.display !== 'flex') closeGift();
    });

    for (const gift of gifts) {
        gift.addEventListener('click', event => {
            event.preventDefault();
            if (selectedGift === gift) {
                closeGift();
                return;
            }
            const day = Number(gift.dataset.day);
            const x = gift.offsetLeft;
            const y = gift.offsetTop;
            const side = x < width / 2 ? 'right' : 'left';
            const roomy = innerWidth >= 850;
            const towardsOpenSide = roomy ? (side === 'left' ? 1 : -1) * Math.min(95, innerWidth * .07) : 0;
            const lift = roomy ? 0 : -height * .17;
            giftPanel.hidden = true;
            tree.style.setProperty('--focus-x', (x / width * 100) + '%');
            tree.style.setProperty('--focus-y', (y / height * 100) + '%');
            tree.style.setProperty('--focus-shift-x', ((width / 2 - x) * .58 + towardsOpenSide) + 'px');
            tree.style.setProperty('--focus-shift-y', ((height / 2 - y) * .58 + lift) + 'px');
            selectedGift?.removeAttribute('aria-current');
            selectedGift = gift;
            gift.setAttribute('aria-current', 'true');
            const target = day * 2.399;
            const distance = ((target - angle + Math.PI) % TAU + TAU) % TAU - Math.PI;
            if (!motion.matches) focusTurn = { from: angle, distance, start: performance.now() };
            tree.classList.add('focusing');
            schedule();
            clearTimeout(focusTimer);
            focusTimer = setTimeout(() => openAdventDoor(day, side), motion.matches ? 0 : 610);
        });
    }

    let requestedGift;
    function showGift({track,day}){
        if(track!==adventTrack)changeWinterTrack(track-adventTrack,false);
        closeGift(false);
        if(day)gifts.find(gift=>Number(gift.dataset.day)===day)?.click();
    }
    window.goToTreeGift=(track,day)=>{
        if(active&&location.hash==='#tree-scene'){
            showGift({track,day});
            return;
        }
        requestedGift={track,day};
        location.hash='tree-scene';
    };

    function showScreen(focus = false) {
        if (!focus && performance.getEntriesByType('navigation')[0]?.type === 'reload' && location.hash) {
            history.replaceState(history.state, '', location.pathname + location.search);
        }
        const playing = location.hash === '#tap';
        const onTree = location.hash === '#tree-scene';
        if (onTree && !active && adventTrack !== 0) changeWinterTrack(-adventTrack, false);
        active = onTree;
        previousDraw = -Infinity;
        closeGift(false);
        if (!onTree && frame) {
            cancelAnimationFrame(frame);
            frame = 0;
        }
        hideFlyingCoin();
        game.hidden = !playing;
        intro.hidden = playing;
        intro.dataset.screen = onTree ? 'tree' : 'lobby';
        intro.setAttribute('aria-label', onTree ? tr('Новогодняя ёлка') : tr('Лобби Tap Happens'));
        tree.inert = !onTree;
        if (onTree) { resize(); seasonVisit(); }
        if(onTree&&requestedGift){
            const gift=requestedGift;
            requestedGift=null;
            showGift(gift);
        }
        scrollTo(0, 0);
        schedule();
        if (focus) {
            const target = playing ? game : onTree ? document.querySelector('.tree-back') : document.getElementById('intro-title');
            target.focus({ preventScroll: true });
        }
    }

    window.addEventListener('hashchange', () => showScreen(true));
    showScreen();
})();
