(() => {
    const cabinet = document.querySelector('.slot-cabinet');
    const lever = document.getElementById('slot-lever');
    const spin = document.getElementById('sl-btn');
    const parts = [
        '<path d="M46 34C32 31 22 24 19 14c13 0 24 4 29 15 7-13 15-16 28-17-2 12-11 20-24 23" fill="#3e7251" stroke="#244e3d" stroke-width="3" stroke-linejoin="round"/><path d="M23 15c8 5 14 9 22 16m27-17L52 30" fill="none" stroke="#8baf72" stroke-width="2.5"/><g fill="#b92c45" stroke="#7a2239" stroke-width="3"><circle cx="34" cy="42" r="13"/><circle cx="61" cy="42" r="13"/><circle cx="47" cy="60" r="13"/></g><path d="M29 38l3-2m24 2 3-2m-17 20 3-2" stroke="#ffd7bb" stroke-width="3" stroke-linecap="round"/>',
        '<path d="M41 19q5-14 10 0" fill="none" stroke="#71512d" stroke-width="4"/><path d="M45 26C31 26 27 36 25 49c-1 8-4 12-8 16q29 10 58 0c-4-4-7-8-8-16-2-13-6-23-20-23Z" fill="#dcaa57" stroke="#704b36" stroke-width="4" stroke-linejoin="round"/><path d="M34 49q2-12 9-15" fill="none" stroke="#ffe8a9" stroke-width="4" stroke-linecap="round"/><path d="M23 62q23 7 46 0" fill="none" stroke="#fff0b5" stroke-width="3"/><circle cx="46" cy="71" r="6" fill="#a96f37"/><path d="M47 24q-17-1-19-12 14-2 19 9 7-11 20-8-3 11-20 11" fill="#a9364c" stroke="#74273c" stroke-width="2"/>',
        '<path d="M46 12v58M20 26l52 30M20 56l52-30" stroke="#2e6777" stroke-width="6" stroke-linecap="round"/><path d="m38 17 8 8 8-8m-16 48 8-8 8 8M23 36l11-5-2-11m37 26-11 5 2 11M23 46l11 5-2 11m37-26-11-5 2-11" fill="none" stroke="#2e6777" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M46 12v58M20 26l52 30M20 56l52-30" stroke="#c4eff3" stroke-width="2" stroke-linecap="round"/>',
        '<path d="M23 18h48v10c-19 18-24 34-24 44H28c2-14 9-31 21-42H35v9H21Z" fill="#a22143" stroke="#621d36" stroke-width="3.5" stroke-linejoin="round"/><path d="M27 23h36m-3 13c-9 10-14 18-17 29" stroke="#f2b986" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M72 45v14m-7-7h14" stroke="#ab7940" stroke-width="2" stroke-linecap="round"/>'
    ];
    const labels = ['Ягоды', 'Колокольчик', 'Снежинка', 'Семёрка'];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let reels;

    function prepare() {
        if (reels) return;
        reels = Array.from(document.querySelectorAll('.slot-cylinder'), cylinder => {
            const faces = document.createDocumentFragment();
            for (let face = 0; face < 12; face++) {
                const element = document.createElement('div');
                element.className = 'slot-face';
                element.style.setProperty('--angle', face * 30 + 'deg');
                element.innerHTML = '<svg aria-hidden="true" viewBox="0 0 92 82">' + parts[face % parts.length] + '</svg>';
                faces.append(element);
            }
            cylinder.append(faces);
            return { cylinder, angle: -90 };
        });
    }

    const rotation = angle => 'translateZ(calc(var(--face-height) * -1.866)) rotateX(' + angle + 'deg)';
    const modulo = (value, period) => (value % period + period) % period;
    const setPull = amount => lever.style.setProperty('--pull-angle', (10 + amount * 128) + 'deg');

    let pointer = null;
    let pullStart = 0;
    let pull = 0;
    lever.addEventListener('pointerdown', event => {
        if (event.button !== 0 || lever.disabled || pointer !== null) return;
        pointer = event.pointerId;
        pullStart = event.clientY;
        pull = 0;
        lever.setPointerCapture(pointer);
        lever.dataset.dragging = '';
    });
    lever.addEventListener('pointermove', event => {
        if (event.pointerId !== pointer) return;
        pull = Math.max(0, Math.min(1, (event.clientY - pullStart) / 63));
        setPull(pull);
        if (pull >= .75 && !lever.hasAttribute('data-ready')) {
            lever.dataset.ready = '';
            playTone(150);
        }
    });

    function finishPull(event) {
        if (event.pointerId !== pointer) return;
        const shouldSpin = event.type === 'pointerup' && pull >= .75;
        pointer = null;
        delete lever.dataset.dragging;
        delete lever.dataset.ready;
        setPull(0);
        if (shouldSpin) playSlots();
    }

    lever.addEventListener('pointerup', finishPull);
    lever.addEventListener('pointercancel', finishPull);
    lever.addEventListener('lostpointercapture', finishPull);
    lever.addEventListener('click', event => {
        if (event.detail === 0) playSlots();
    });
    spin.addEventListener('click', () => playSlots());

    window.slotCabinet = {
        prepare,
        async roll(symbols, won) {
            prepare();
            cabinet.dataset.result = 'rolling';
            lever.setAttribute('aria-busy', 'true');
            if (!reduced.matches) {
                setPull(.9);
                setTimeout(() => setPull(0), 145);
            }
            playTone(122);
            const ticks = reduced.matches ? 0 : setInterval(() => {
                if (!document.hidden) playTone(92);
            }, 145);
            try {
                await Promise.all(reels.map(async ({ cylinder, angle }, index) => {
                    const face = symbols[index];
                    const target = -face * 30;
                    const end = angle - (index + 4) * 360 - modulo(angle - target, 360);
                    const final = rotation(target);
                    let motion;
                    if (!reduced.matches && cylinder.animate) {
                        motion = cylinder.animate([
                            { transform: rotation(angle), easing: 'cubic-bezier(.42,0,.7,1)' },
                            { transform: rotation(angle - 130), offset: .12, easing: 'cubic-bezier(.16,.48,.26,1)' },
                            { transform: rotation(end) }
                        ], { duration: 1050 + 380 * index, fill: 'forwards' });
                        await motion.finished.catch(() => {});
                    }
                    cylinder.style.transform = final;
                    motion?.cancel();
                    reels[index].angle = target;
                    cylinder.parentElement.setAttribute('aria-label', tr(labels[face]));
                    playTone(170 + index * 36);
                }));
            } finally {
                clearInterval(ticks);
                delete cabinet.dataset.result;
                lever.removeAttribute('aria-busy');
            }
            if (won) {
                cabinet.dataset.result = 'win';
                playTone(523);
                setTimeout(() => playTone(659), 80);
                setTimeout(() => playTone(784), 165);
            }
        }
    };
})();
