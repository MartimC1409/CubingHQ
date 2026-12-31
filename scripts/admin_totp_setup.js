/* Makes the two secrets the admin panel needs, on this computer.

   Prints them and forgets them: nothing is written to disk and nothing
   is sent anywhere. Without a terminal, /admin/ itself makes the same
   two in the browser while the panel is not set up yet.

   Run: node scripts/admin_totp_setup.js */
'use strict';

const crypto = require('crypto');
const { encodeBase32 } = require('../api/admin/_lib/totp.js');

function make() {
    const totp = encodeBase32(crypto.randomBytes(20));
    return {
        totp,
        session: crypto.randomBytes(32).toString('hex'),
        link: `otpauth://totp/CubingHQ:admin?secret=${totp}&issuer=CubingHQ&algorithm=SHA1&digits=6&period=30`,
    };
}

if (require.main === module) {
    const { totp, session, link } = make();
    console.log(`
Segredos do painel do CubingHQ. Não os mostres nem os envies a ninguém.

1. Na aplicação de autenticação do telemóvel, adiciona uma conta à mão:
   Nome:   CubingHQ
   Chave:  ${totp.match(/.{4}/g).join(' ')}
   Tipo:   baseada no tempo

   Ou abre este endereço no telemóvel:
   ${link}

2. Na Vercel, cria estas duas variáveis, só no ambiente Production:
   ADMIN_TOTP_SECRET     ${totp}
   ADMIN_SESSION_SECRET  ${session}

3. Publica de novo na Vercel e limpa este ecrã.
`);
}

module.exports = { make };
