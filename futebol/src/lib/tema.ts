/** Chave e script do tema (módulo simples: usado no servidor e no cliente). */
export const THEME_KEY = "relvado:tema";
export const TIME_ZONE_COOKIE = "relvado-fuso";

/** Corre antes da primeira pintura, para não piscar o tema errado. */
export const THEME_BOOTSTRAP = `(function(){try{var p=JSON.parse(localStorage.getItem("${THEME_KEY}")||'"auto"');var d=p==="escuro"||(p==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){}})();`;
