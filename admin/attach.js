/* ============================================================
   Admin panel — files that go with what is asked of an agent
   ------------------------------------------------------------
   Chosen, pasted or dropped. They stay in the page until the form is
   sent, and then go one by one, before the run is started.
   ============================================================ */
(function () {
    'use strict';

    const { el, icon, api, announce, plural } = window.Panel;

    // The server has the last word (api/admin/_lib/attachments.js).
    const MAX = { count: 6, each: 3 * 1024 * 1024, total: 12 * 1024 * 1024 };
    const sizeOf = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

    /** A name the agent can use as it is, different from those in `taken`. */
    function nameFor(original, taken) {
        const clean = original.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
        const [, stem, end] = /^(.*?)(\.[A-Za-z0-9]{1,10})?$/.exec(clean);
        let name, n = 1;
        do { name = `${(stem || 'ficheiro').slice(0, 80)}${n > 1 ? `-${n}` : ''}${end || ''}`; n++; } while (taken.includes(name));
        return name;
    }

    const base64 = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
        reader.onerror = () => reject(new Error(`Não consegui ler ${file.name}. Tira-o e anexa-o outra vez.`));
        reader.readAsDataURL(file);
    });

    /**
     * @returns { node, listen, names, send }: what to draw, what makes a form take
     *          pasted and dropped files, and what to do when it is sent
     */
    function attachments() {
        let files = [];
        const input = el('input', { type: 'file', multiple: true, onchange: () => { add([...input.files]); input.value = ''; } });
        // A button of its own: on the field itself, Enter would not open the files.
        const pick = el('button', { type: 'button', class: 'btn', 'aria-describedby': 'attach-hint', onclick: () => input.click() }, icon('plus'), 'Anexar imagens ou ficheiros');
        const list = el('ul', { class: 'attached', hidden: true }), wrong = el('p', { class: 'problem', role: 'alert' });
        const node = el('div', { class: 'attach' }, pick, el('label', { hidden: true }, 'Ficheiros', input), list, wrong,
            el('p', { class: 'hint', id: 'attach-hint' }, `Até ${MAX.count} ficheiros, com 3 MB cada e 12 MB no total. Também podes colar uma imagem na caixa ou arrastar ficheiros para aqui.`));

        function add(chosen) {
            const refused = [];
            for (const file of chosen) {
                const total = files.reduce((sum, one) => sum + one.file.size, 0);
                const why = !file.size ? 'está vazio' : file.size > MAX.each ? 'tem mais de 3 MB' : files.length >= MAX.count ? `já tens ${MAX.count} ficheiros` : total + file.size > MAX.total ? 'passava dos 12 MB no total' : null;
                if (why) refused.push(`${file.name}: ${why}.`);
                else files.push({ file, name: nameFor(file.name, files.map(one => one.name)), sent: false });
            }
            wrong.textContent = refused.length ? `Não foi anexado. ${refused.join(' ')}` : '';
            draw();
        }
        function draw() {
            list.replaceChildren(...files.map(one => el('li', {}, el('span', { class: 'attached-name' }, one.name), el('span', { class: 'soft' }, sizeOf(one.file.size)),
                el('button', { type: 'button', class: 'btn round', title: 'Tirar', 'aria-label': `Tirar ${one.name}`, onclick: () => { files = files.filter(other => other !== one); draw(); pick.focus(); } }, icon('close')))));
            list.hidden = !files.length;
            announce(files.length ? plural(files.length, 'ficheiro anexado', 'ficheiros anexados') : 'Sem ficheiros anexados');
        }

        function listen(form) {
            form.addEventListener('paste', (event) => {
                const { files: pasted, types } = event.clipboardData;
                // Text copied from a document can bring a picture of itself along.
                if (!pasted.length || types.includes('text/plain')) return;
                event.preventDefault();
                add([...pasted]);
            });
            const over = (event) => {
                const some = event.dataTransfer.types.includes('Files');
                if (some) event.preventDefault();
                form.classList.toggle('is-over', some);
            };
            form.addEventListener('dragenter', over);
            form.addEventListener('dragover', over);
            form.addEventListener('dragleave', (event) => { if (!form.contains(event.relatedTarget)) form.classList.remove('is-over'); });
            form.addEventListener('drop', (event) => {
                form.classList.remove('is-over');
                if (!event.dataTransfer.types.includes('Files')) return;
                event.preventDefault();
                add([...event.dataTransfer.files]);
            });
            return form;
        }

        /** Sends what has not been sent yet: after a failure, only the rest. */
        async function send(key) {
            let one;
            while ((one = files.find(file => !file.sent))) {
                announce(`A enviar ${one.name}`);
                await api('run-attach', { method: 'POST', body: { key, name: one.name, data: await base64(one.file) } });
                one.sent = true;
            }
        }
        return { node, listen, names: () => files.map(one => one.name), send };
    }

    Object.assign(window.Panel, { attachments, sizeOf });
})();
