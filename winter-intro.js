(() => {
    const intro = document.getElementById('winter-intro');
    const scene = intro.querySelector('.intro-scene');
    const copy = intro.querySelector('.intro-copy');
    const tree = intro.querySelector('.intro-tree');
    const canvas = tree.querySelector('canvas');
    const context = canvas.getContext('2d');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');

    const flakes = intro.querySelector('.intro-snow');
    for (let index = 0; index < 34; index++) {
        const flake = document.createElement('span');
        flake.textContent = ['✦', '❄', '·', '✧'][index % 4];
        flake.style.setProperty('--left', (index * 67 % 99) + '%');
        flake.style.setProperty('--top', (index * 41 % 97) + '%');
        flake.style.setProperty('--size', (8 + index * 13 % 17) + 'px');
        flakes.append(flake);
    }

    // Five irregular rings form each skirt. Their facets turn as one mesh.
    const mesh = [];
    const ornaments = [];
    const sides = 13;
    const TAU = Math.PI * 2;
    for (let layer = 0; layer < 8; layer++) {
        const base = .88 - layer * .193;
        const radius = .67 * (1 - layer * .105);
        const phase = layer * .51;
        const rings = [[0, .67], [.11, 1], [.42, .72], [.78, .33], [1, .035]].map(([height, width], ring) =>
            Array.from({ length: sides }, (_, side) => {
                const angle = side * TAU / sides + phase + ring * .13;
                const spread = radius * width * (1 + .1 * Math.sin(side * 9 + ring));
                return [spread * Math.cos(angle), base - height * .43 + .032 * Math.sin(side * 7 + ring), spread * Math.sin(angle)];
            }));
        for (let ring = 0; ring < rings.length - 1; ring++) {
            for (let side = 0; side < sides; side++) {
                const next = (side + 1) % sides;
                mesh.push({
                    vertices: [rings[ring][side], rings[ring][next], rings[ring + 1][next], rings[ring + 1][side]],
                    angle: side * TAU / sides + phase,
                    light: ring * 4 + (side * 11 + layer * 7) % 13
                });
            }
        }
        for (let index = 0; index < 8; index++) {
            const angle = index * TAU / 8 + phase * 2;
            const spread = radius * (.75 + .17 * Math.sin(index * 3));
            ornaments.push({
                point: [spread * Math.cos(angle), base - .073 + .054 * Math.sin(angle * 4), spread * Math.sin(angle)],
                color: ['#ffd48b', '#ffc1db', '#a8e7ff', '#eaffbf'][(index + layer) % 4],
                star: (index + layer) % 3 === 0
            });
        }
    }

    let width = 0;
    let height = 0;
    let sceneHeight = 1;
    let scrollRange = 1;
    let introTop = 0;
    let frame = 0;
    let previousDraw = -Infinity;
    let active = false;
    let treeVisible = false;
    let scrollDirty = true;
    let angle = .42;
    const clamp = value => Math.max(0, Math.min(1, value));

    function resize() {
        if (intro.hidden) return;
        const bounds = canvas.getBoundingClientRect();
        const ratio = Math.min(devicePixelRatio || 1, 1.5);
        width = bounds.width;
        height = bounds.height;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        sceneHeight = scene.offsetHeight;
        scrollRange = Math.max(1, intro.offsetHeight - sceneHeight);
        introTop = intro.getBoundingClientRect().top + scrollY;
        scrollDirty = true;
        if (motion.matches) drawTree();
        schedule();
    }

    function drawTree() {
        if (!width || !height) return;
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        const scale = Math.min(width * .6, height * .43);
        function project([x, y, z]) {
            const depth = x * sine + z * cosine;
            const perspective = 3.4 / (3.4 - depth);
            return [width / 2 + (x * cosine - z * sine) * scale * perspective,
                height * .49 + (y + depth * .11) * scale * perspective, depth];
        }

        context.clearRect(0, 0, width, height);
        const ground = height * .49 + scale * 1.03;
        const glow = context.createRadialGradient(width / 2, ground, 0, width / 2, ground, scale * .87);
        glow.addColorStop(0, '#86ffe03d');
        glow.addColorStop(1, '#86ffe000');
        context.save();
        context.translate(0, ground * .69);
        context.scale(1, .31);
        context.fillStyle = glow;
        // The gradient is centered in the scaled coordinate system.
        context.fillRect(width / 2 - scale, ground - scale, scale * 2, scale * 2);
        context.restore();
        context.fillStyle = '#9f7252';
        context.fillRect(width / 2 - scale * .059, ground - scale * .30, scale * .118, scale * .31);
        const shapes = mesh.map(face => {
            const points = face.vertices.map(project);
            return { points, depth: points.reduce((sum, point) => sum + point[2], 0) / points.length, face };
        });
        for (const ornament of ornaments) {
            const point = project(ornament.point);
            shapes.push({ point, depth: point[2] + .026, ornament });
        }
        shapes.sort((left, right) => left.depth - right.depth);
        for (const shape of shapes) {
            if (shape.ornament) {
                const [x, y] = shape.point;
                const size = scale * (.012 + .006 * (shape.depth + .6));
                context.fillStyle = shape.ornament.color;
                context.globalAlpha = .33;
                context.beginPath();
                context.arc(x, y, size * 1.8, 0, TAU);
                context.fill();
                context.globalAlpha = 1;
                if (shape.ornament.star) {
                    context.font = Math.max(10, size * 3.1) + 'px sans-serif';
                    context.textAlign = 'center';
                    context.textBaseline = 'middle';
                    context.fillText('✦', x, y);
                } else {
                    context.beginPath();
                    context.arc(x, y, size, 0, TAU);
                    context.fill();
                }
                continue;
            }
            const light = 15 + shape.face.light + Math.cos(shape.face.angle + angle + .82) * 9;
            context.fillStyle = 'hsl(' + (156 + shape.face.light * .61) + ' 53% ' + light + '%)';
            context.beginPath();
            context.moveTo(shape.points[0][0], shape.points[0][1]);
            for (let index = 1; index < shape.points.length; index++) context.lineTo(shape.points[index][0], shape.points[index][1]);
            context.closePath();
            context.fill();
            context.strokeStyle = '#a0f8d72c';
            context.lineWidth = .64;
            context.stroke();
        }
        const tip = project([0, -.90, 0]);
        tree.style.setProperty('--star-top', (tip[1] / height * 100) + '%');
    }

    function render(time) {
        frame = 0;
        if (!active || document.hidden) return;
        if (scrollDirty) {
            scrollDirty = false;
            const progress = clamp((scrollY - introTop) / scrollRange);
            const lift = (1 - clamp(progress / .88)) ** 2;
            intro.style.setProperty('--copy-opacity', 1 - clamp(progress / .55));
            intro.style.setProperty('--copy-lift', (-progress * 105) + 'px');
            intro.style.setProperty('--tree-opacity', clamp((progress - .10) / .4));
            intro.style.setProperty('--tree-lift', (sceneHeight * .67 * lift) + 'px');
            copy.inert = !motion.matches && progress >= .53;
            treeVisible = motion.matches || progress >= .15;
            tree.inert = !motion.matches && progress < .49;
            if (!treeVisible) previousDraw = -Infinity;
        }
        if (treeVisible && time - previousDraw >= 33) {
            if (!motion.matches && Number.isFinite(previousDraw)) {
                angle = (angle + Math.min(70, time - previousDraw) * .00032) % TAU;
            }
            previousDraw = time;
            drawTree();
        }
        if (treeVisible && !motion.matches) schedule();
    }

    function schedule() {
        if (!frame && active && !document.hidden) frame = requestAnimationFrame(render);
    }

    const observer = new IntersectionObserver(([entry]) => {
        active = entry.isIntersecting && !intro.hidden;
        scrollDirty = true;
        previousDraw = -Infinity;
        if (active) schedule();
        else if (frame) {
            cancelAnimationFrame(frame);
            frame = 0;
        }
    });
    observer.observe(intro);
    new ResizeObserver(resize).observe(scene);
    window.addEventListener('scroll', () => {
        if (!active) return;
        scrollDirty = true;
        schedule();
    }, { passive: true });
    document.addEventListener('visibilitychange', () => {
        previousDraw = -Infinity;
        scrollDirty = true;
        schedule();
    });
    motion.addEventListener('change', resize);

    intro.querySelector('.tree-gifts').addEventListener('click', event => {
        const gift = event.target.closest('[data-day]');
        if (!gift) return;
        event.preventDefault();
        const day = Number(gift.dataset.day);
        const calendar = document.getElementById('pass-calendar');
        const column = calendar.querySelector('thead th:nth-child(' + (day + 1) + ')');
        const scrollTo = calendar.scrollLeft + column.getBoundingClientRect().left -
            calendar.getBoundingClientRect().left - calendar.querySelector('th[scope=row]').offsetWidth - 8;
        calendar.scrollLeft = scrollTo;
        const selection = document.getElementById('pass-selection');
        selection.textContent = 'Подарок №' + day + ' · ' + (day + 14) + ' декабря. Выбери доступный подарок в календаре.';
        selection.focus();
        selection.scrollIntoView({ block: 'center' });
    });
    resize();
})();
