(() => {
    const cabinet = document.querySelector('.slot-cabinet');
    const lever = document.getElementById('slot-lever');
    const spin = document.getElementById('sl-btn');
    const parts = [
        '<path d="M24 29c9-7 16-4 21-14M45 15q4 14 16 17" fill="none" stroke="#447640" stroke-width="6" stroke-linecap="round"/><circle cx="25" cy="42" r="14" fill="#bd254d"/><circle cx="62" cy="42" r="14" fill="#dc365f"/><path d="M21 35h2m35 0h2" stroke="#ffd6b1" stroke-width="4" stroke-linecap="round"/>',
        '<path d="M64 15c-16-10-39 1-50 14-11 13-9 32 4 39 14 8 38-1 49-17 9-12 7-28-3-36Z" fill="#e8a42c" stroke="#a56a27" stroke-width="3"/><path d="M20 30q16-18 35-16" fill="none" stroke="#fff3a6" stroke-width="6" stroke-linecap="round"/><path d="M46 17q7-15 24-13-2 14-24 13" fill="#658842"/>',
        '<path d="m11 33 14-17h42l14 17-35 41z" fill="#578795" stroke="#34566a" stroke-width="3" stroke-linejoin="round"/><path d="M11 33h70m-56-17 9 17 12 41 12-41 9-17M34 33l12-17 12 17" fill="none" stroke="#c0f1e8" stroke-width="3" stroke-linejoin="round"/>',
        '<path d="M23 18h48v10c-19 18-24 34-24 44H28c2-14 9-31 21-42H35v9H21Z" fill="#b52f52" stroke="#792f46" stroke-width="3" stroke-linejoin="round"/><path d="M29 22h34" stroke="#ffdba2" stroke-width="3" stroke-linecap="round"/>'
    ];
    const labels = ['Вишни', 'Лимон', 'Алмаз', 'Семёрка'];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const reels = Array.from(document.querySelectorAll('.slot-cylinder'), cylinder => {
        for (let face = 0; face < 12; face++) {
            const element = document.createElement('div');
            element.className = 'slot-face';
            element.style.setProperty('--angle', face * 30 + 'deg');
            element.innerHTML = '<svg aria-hidden="true" viewBox="0 0 92 82">' + parts[face % parts.length] + '</svg>';
            cylinder.append(element);
        }
        return { cylinder, angle: -90 };
    });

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
        async roll(symbols, won) {
            cabinet.dataset.result = 'rolling';
            lever.setAttribute('aria-busy', 'true');
            if (!reduced.matches) {
                setPull(.9);
                setTimeout(() => setPull(0), 145);
            }
            playTone(122);
            const ticks = reduced.matches ? 0 : setInterval(() => playTone(92), 145);
            try {
                await Promise.all(reels.map(async ({ cylinder, angle }, index) => {
                    const face = symbols[index];
                    const target = -face * 30;
                    const end = angle - (index + 4) * 360 - modulo(angle - target, 360);
                    const final = rotation(target);
                    let motion;
                    if (!reduced.matches && cylinder.animate) {
                        motion = cylinder.animate([
                            { transform: rotation(angle) },
                            { transform: rotation(angle - 130), offset: .12, easing: 'cubic-bezier(.14,.54,.24,1)' },
                            { transform: rotation(end) }
                        ], { duration: 1050 + 380 * index, fill: 'forwards' });
                        await motion.finished.catch(() => {});
                    }
                    cylinder.style.transform = final;
                    motion?.cancel();
                    reels[index].angle = target;
                    cylinder.parentElement.setAttribute('aria-label', labels[face]);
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
