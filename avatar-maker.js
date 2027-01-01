/* ============================================================
   CubingHQ — make an avatar
   ------------------------------------------------------------
   Account → "Create avatar": a cube with a face, for who would rather
   not put a photo up. Five choices (cube, eyes, mouth, accessory and
   background), all drawn here as SVG. Saving turns the drawing into a
   256px JPEG on the device and sends it the way a photo goes
   (app.js, /api/auth/avatar): the server only ever takes photo formats.

   The choices stay on this device, so the avatar can be edited later.
   ============================================================ */
(function (root) {
    'use strict';

    const KEY = 'chq_avatar_parts';
    const PX = 256;
    const QUALITY = 0.9;
    const INK = '#1b2130';

    /* ----- The pieces -----
       Everything is drawn in a 256 x 256 box, and has to sit inside the
       circle the site cuts pictures to. The front of the cube is the
       square from (50, 84) to (182, 216). */

    // front, the gaps between its stickers, top, side
    const CUBES = {
        green: ['#35c46a', '#27a355', '#ffffff', '#f0424f'],
        blue: ['#4a9bff', '#3580e0', '#ffd93b', '#f0424f'],
        red: ['#ff6b64', '#e04e49', '#ffffff', '#3f8cf5'],
        orange: ['#ff9a3d', '#e67e22', '#ffffff', '#2fb862'],
        yellow: ['#ffd93b', '#e8bb1c', '#4a9bff', '#ff8a2b'],
        white: ['#ffffff', '#d5dbe6', '#35c46a', '#f0424f'],
    };

    const star = (x, y, r, fill) => {
        const at = Array.from({ length: 10 }, (_, i) => {
            const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.48 : r;
            return `${(x + d * Math.cos(a)).toFixed(1)},${(y + d * Math.sin(a)).toFixed(1)}`;
        });
        return `<polygon points="${at.join(' ')}" fill="${fill}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
    };
    const line = (d, width) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width || 8}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const openEye = (x, y) => `<circle cx="${x}" cy="${y}" r="18" fill="#fff" stroke="${INK}" stroke-width="5"/><circle cx="${x + 2}" cy="${y + 2}" r="9.5" fill="${INK}"/><circle cx="${x + 6}" cy="${y - 2}" r="3.5" fill="#fff"/>`;
    const dots = (list, r) => list.map(([x, y, fill]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`).join('');

    const EYES = {
        round: openEye(88, 134) + openEye(144, 134),
        happy: line('M72 140q16-22 32 0M128 140q16-22 32 0', 9),
        wink: openEye(88, 134) + line('M128 138q16-16 32 0', 9),
        sleepy: [88, 144].map(x => `<circle cx="${x}" cy="134" r="18" fill="#fff" stroke="${INK}" stroke-width="5"/><circle cx="${x}" cy="141" r="8" fill="${INK}"/><path d="M${x - 18} 134a18 18 0 0 1 36 0z" fill="#8f9bb3" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`).join(''),
        stars: star(88, 134, 22, '#ffe45c') + star(144, 134, 22, '#ffe45c'),
        focused: openEye(88, 137) + openEye(144, 137) + line('M68 112l36 11M164 112l-36 11', 9),
    };

    const MOUTHS = {
        smile: line('M94 174q22 24 44 0'),
        laugh: `<path d="M90 170h52q-2 32-26 32t-26-32z" fill="#7a1f33" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><path d="M94 173h44l-2 8h-40z" fill="#fff"/><path d="M103 196q13-12 26 0q-13 7-26 0z" fill="#ff7f94"/>`,
        surprised: `<ellipse cx="116" cy="183" rx="12" ry="15" fill="#7a1f33" stroke="${INK}" stroke-width="6"/>`,
        tongue: `<path d="M108 182h24v10a12 12 0 0 1-24 0z" fill="#ff7f94" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>` + line('M92 174q24 16 48 0'),
        cat: line('M92 174q3 13 13 13t11-11q1 11 11 11t13-13', 7),
        smirk: line('M98 184q24 2 38-14'),
    };

    const ACCESSORIES = {
        none: '',
        cap: `<path d="M68 76q0-46 58-46t60 46z" fill="#7c5cff" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><path d="M126 31q-22 14-22 45" fill="none" stroke="#5b3fd6" stroke-width="5"/><circle cx="126" cy="30" r="6" fill="#5b3fd6" stroke="${INK}" stroke-width="5"/><path d="M34 86q4-16 32-16h120q6 0 6 8t-8 8z" fill="#5b3fd6" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`,
        crown: `<path d="M78 76l-8-46 28 20 28-32 28 32 28-20-8 46z" fill="#ffc928" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>${dots([[104, 63, '#f0424f'], [126, 63, '#4a9bff'], [148, 63, '#f0424f']], 5.5)}`,
        headphones: `<path d="M42 146V112Q42 34 122 34T200 112V136" fill="none" stroke="${INK}" stroke-width="20" stroke-linecap="round"/><path d="M42 146V112Q42 34 122 34T200 112V136" fill="none" stroke="#ff5d8f" stroke-width="9" stroke-linecap="round"/><rect x="25" y="124" width="30" height="52" rx="13" fill="#ff5d8f" stroke="${INK}" stroke-width="6"/><rect x="188" y="112" width="28" height="52" rx="13" fill="#ff5d8f" stroke="${INK}" stroke-width="6"/>`,
        bow: `<path d="M126 58L84 32q-10 26 0 52zM126 58l42-26q10 26 0 52z" fill="#ff5d8f" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><rect x="113" y="45" width="26" height="26" rx="9" fill="#ff86ad" stroke="${INK}" stroke-width="6"/>`,
        glasses: `<path d="M36 124h20M176 124h16l16-12" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>${[62, 120].map(x => `<rect x="${x}" y="110" width="50" height="46" rx="15" fill="#fff" fill-opacity=".16" stroke="${INK}" stroke-width="7"/>`).join('')}<path d="M112 128q4-5 8 0" fill="none" stroke="${INK}" stroke-width="7"/>`,
        party: `<path d="M90 76l38-62 34 62z" fill="#21b8c7" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>${dots([[118, 62, '#ffd93b'], [140, 64, '#ff5d8f'], [128, 42, '#fff']], 5.5)}<circle cx="128" cy="16" r="10" fill="#ffd93b" stroke="${INK}" stroke-width="5"/>`,
    };

    const sky = fill => `<path d="M0 0h256v256H0z" fill="${fill}"/>`;
    const BACKGROUNDS = {
        mint: `${sky('#a8ecd0')}<circle cx="128" cy="128" r="104" fill="#c9f5e2"/>`,
        sky: `${sky('#8fd0ff')}<path d="M0 206q36-34 76-12 30-30 72-6 40-26 108 12v56H0z" fill="#e3f4ff"/><path d="M6 92q4-18 24-14 10-16 28-4 18 0 16 18z" fill="#e3f4ff"/>`,
        sunset: `${sky('#ff9f7a')}<path d="M0 0h256v92H0z" fill="#ff7f8e"/><circle cx="128" cy="132" r="106" fill="#ffd27a"/><path d="M0 196h256v60H0z" fill="#8a5bb8"/>`,
        night: `${sky('#28306b')}<path d="M0 200q128-50 256 0v56H0z" fill="#3b4594"/>${dots([[28, 92, '#fff'], [224, 92, '#fff'], [196, 32, '#ffe9a8'], [30, 150, '#ffe9a8'], [232, 158, '#fff']], 4.5)}<circle cx="62" cy="48" r="17" fill="#ffe9a8"/>`,
        stripes: `${sky('#ffc2dc')}<path d="M-40 90L90-40M-40 180L180-40M-40 270L270-40M20 300L300 20M110 300L300 110M200 300L300 200" fill="none" stroke="#ffdcea" stroke-width="30"/>`,
        confetti: `${sky('#fff0c7')}${dots([[34, 70, '#ff6b64'], [72, 28, '#4a9bff'], [196, 30, '#35c46a'], [232, 92, '#ff9a3d'], [22, 132, '#35c46a'], [236, 152, '#ff5d8f'], [36, 196, '#4a9bff'], [222, 208, '#4a9bff'], [88, 238, '#ff9a3d'], [158, 240, '#35c46a']], 9)}`,
    };

    const PARTS = { cube: CUBES, eyes: EYES, mouth: MOUTHS, accessory: ACCESSORIES, background: BACKGROUNDS };
    const GROUPS = Object.keys(PARTS);
    const idsOf = group => Object.keys(PARTS[group]);

    /** The bare cube: three stickers on top, three at the side, nine in front. */
    function cubeSvg(id) {
        const [front, gap, top, side] = CUBES[id];
        let out = `<path d="M50 84l28-28h132v132l-28 28H50z" fill="${INK}" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/>`;
        for (let i = 0; i < 3; i++) {
            const x = 52 + i * 44, y = 86 + i * 44;
            out += `<path d="M${x + 3} 79l20-20h36l-20 20z" fill="${top}" stroke="${top}" stroke-width="3" stroke-linejoin="round"/>`;
            out += `<path d="M187 ${y - 3}l20-20v36l-20 20z" fill="${side}" stroke="${side}" stroke-width="3" stroke-linejoin="round"/>`;
        }
        out += `<rect x="50" y="84" width="132" height="132" rx="10" fill="${gap}"/>`;
        for (let i = 0; i < 9; i++) out += `<rect x="${53 + (i % 3) * 43}" y="${87 + Math.floor(i / 3) * 43}" width="40" height="40" rx="8" fill="${front}"/>`;
        return out;
    }

    const wrap = (body, box) => `<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PX}" viewBox="${box || '0 0 256 256'}">${body}</svg>`;

    /** The whole avatar. Every part is looked up by its id: nothing typed or stored is ever written into the drawing. */
    function draw(parts) {
        const p = valid(parts);
        return wrap(BACKGROUNDS[p.background] + cubeSvg(p.cube) + EYES[p.eyes] + MOUTHS[p.mouth] + ACCESSORIES[p.accessory]);
    }

    /** One choice as its button shows it: close up, on the cube chosen so far. */
    function drawChoice(parts, group, id) {
        const p = valid(Object.assign({}, parts, { [group]: id }));
        if (group === 'background') return wrap(BACKGROUNDS[p.background]);
        if (group === 'cube') return wrap(cubeSvg(p.cube), '34 40 192 192');
        if (group === 'eyes') return wrap(cubeSvg(p.cube) + EYES[p.eyes], '58 76 116 116');
        if (group === 'mouth') return wrap(cubeSvg(p.cube) + MOUTHS[p.mouth], '72 140 88 88');
        return wrap(cubeSvg(p.cube) + EYES[p.eyes] + ACCESSORIES[p.accessory], '18 2 204 204');
    }

    /** The same choices, with the first piece in place of any that does not exist. */
    function valid(parts) {
        return Object.fromEntries(GROUPS.map((g) => {
            const id = parts && parts[g];
            return [g, idsOf(g).includes(id) ? id : idsOf(g)[0]];
        }));
    }

    /** Another avatar, never the one on show. */
    function random(not, rnd) {
        const next = Object.fromEntries(GROUPS.map(g => [g, idsOf(g)[Math.floor((rnd || Math.random)() * idsOf(g).length)]]));
        if (!not || GROUPS.some(g => next[g] !== not[g])) return next;
        const ids = idsOf('cube');
        return Object.assign(next, { cube: ids[(ids.indexOf(next.cube) + 1) % ids.length] });
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { KEY, PARTS, GROUPS, idsOf, draw, drawChoice, valid, random };
        return;
    }

    /* ----- The dialog ----- */
    const T = (k, f) => (root.AppI18N ? root.AppI18N.t(k, f) : f);
    const $ = id => document.getElementById(id);
    // The English of each choice, until the dictionary answers.
    const nameOf = (group, id) => T(`avm.${group}.${id}`, id);

    let parts = null;
    let visit = 0;       // changes when the dialog closes: an answer that comes later is not for it
    let saving = false;

    const myUid = () => { const p = root.CubingHQApp.profile(); return p && p.uid; };

    /** What this account chose last on this device, or null. */
    function recall() {
        try {
            const kept = JSON.parse(localStorage.getItem(KEY));
            return kept && kept.uid === myUid() ? valid(kept.parts) : null;
        } catch (e) { return null; }
    }
    function remember(uid, chosen) {
        try { localStorage.setItem(KEY, JSON.stringify({ uid, parts: chosen })); } catch (e) { /* private mode */ }
    }

    function say(text, bad) {
        $('avm-msg').textContent = text;
        $('avm-msg').classList.toggle('is-bad', !!bad);
    }

    function build() {
        $('avm-groups').innerHTML = GROUPS.map(g => `<fieldset class="avm-group" data-group="${g}">
            <legend>${T(`avm.${g}`, g)}</legend>
            <div class="avm-choices">${idsOf(g).map(id => `<label class="avm-choice" title="${nameOf(g, id)}"><input type="radio" name="avm-${g}" value="${id}" aria-label="${nameOf(g, id)}"><span aria-hidden="true"></span></label>`).join('')}</div>
        </fieldset>`).join('');
    }

    /** Redraws in place: the radio that has the focus keeps it. */
    function paint() {
        $('avm-preview').innerHTML = draw(parts);
        $('avm-groups').querySelectorAll('input').forEach((input) => {
            const g = input.name.slice(4);
            input.checked = parts[g] === input.value;
            input.nextElementSibling.innerHTML = drawChoice(parts, g, input.value);
        });
        $('avm-preview').setAttribute('aria-label', GROUPS.map(g => nameOf(g, parts[g])).join(', '));
    }

    function open() {
        parts = recall() || random();
        build();
        paint();
        say('');
        // In place of the account panel, which comes back on closing.
        $('account-modal').style.display = 'none';
        $('avatar-modal').style.display = 'flex';
        $('avatar-modal').querySelector('.lu-dialog').scrollTop = 0;
        $('avatar-modal').querySelector('.lu-dialog').focus();
    }

    const isOpen = () => $('avatar-modal').style.display !== 'none';

    function close() {
        visit++;
        saving = false;
        $('avatar-modal').style.display = 'none';
        $('account-modal').style.display = 'flex';
        $('account-avatar-make').focus();
    }

    function toJpeg(svg) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = canvas.height = PX;
                    canvas.getContext('2d').drawImage(img, 0, 0, PX, PX);
                    resolve(canvas.toDataURL('image/jpeg', QUALITY));
                } catch (e) { reject(e); }
            };
            img.onerror = () => reject(new Error('the drawing did not load'));
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        });
    }

    async function save() {
        if (saving) return;
        saving = true;
        const mine = visit, uid = myUid(), chosen = parts;
        say(T('avm.saving', 'Saving…'));
        let ok = false;
        try { ok = await root.CubingHQApp.saveAvatar(await toJpeg(draw(chosen))); } catch (e) { console.error('[avatar] saving failed', e); }
        if (ok) remember(uid, chosen);
        if (mine !== visit) return;
        saving = false;
        if (!ok) { say(T('avm.failed', "The avatar couldn't be saved. Try again shortly."), true); return; }
        close();
        root.CubingHQApp.toast(T('avm.saved', 'Avatar saved.'), 'success');
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (!$('avatar-modal') || !$('account-avatar-make')) return;
        $('account-avatar-make').addEventListener('click', open);
        $('avm-close').addEventListener('click', close);
        $('avm-cancel').addEventListener('click', close);
        $('avm-save').addEventListener('click', save);
        $('avm-random').addEventListener('click', () => {
            parts = random(parts);
            paint();
            // For who cannot see the preview change.
            say($('avm-preview').getAttribute('aria-label'));
        });
        $('avm-groups').addEventListener('change', (e) => {
            parts = Object.assign({}, parts, { [e.target.name.slice(4)]: e.target.value });
            paint();
            say('');
        });
        $('avatar-modal').addEventListener('click', (e) => { if (e.target === $('avatar-modal')) close(); });
        // First, and alone: app.js closes the account panel on Escape,
        // and by then it would be the one on show.
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape' || !isOpen()) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            close();
        }, true);
    });
})(typeof window !== 'undefined' ? window : globalThis);
