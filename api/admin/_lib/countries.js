/* Admin panel — countries by the three letters Search Console uses (ISO 3166-1).
   The names come from the language data that is already in Node, which only
   knows the two-letter codes: each entry is the three letters and then the two. */
'use strict';

const CODES = new Map(`
abwaw afgaf agoao aiaai alaax albal andad areae argar armam asmas ataaq atftf atgag ausau autat azeaz bdibi belbe benbj besbq bfabf bgdbd bgrbg bhrbh
bhsbs bihba blmbl blrby blzbz bmubm bolbo brabr brbbb brnbn btnbt bvtbv bwabw cafcf canca cckcc chech chlcl chncn civci cmrcm codcd cogcg cokck colco
comkm cpvcv cricr cubcu cuwcw cxrcx cymky cypcy czecz deude djidj dmadm dnkdk domdo dzadz ecuec egyeg erier esheh espes estee ethet finfi fjifj flkfk
frafr frofo fsmfm gabga gbrgb geoge ggygg ghagh gibgi gingn glpgp gmbgm gnbgw gnqgq grcgr grdgd grlgl gtmgt gufgf gumgu guygy hkghk hmdhm hndhn hrvhr
htiht hunhu idnid imnim indin iotio irlie irnir irqiq islis isril itait jamjm jeyje jorjo jpnjp kazkz kenke kgzkg khmkh kirki knakn korkr kwtkw laola
lbnlb lbrlr lbyly lcalc lieli lkalk lsols ltult luxlu lvalv macmo mafmf marma mcomc mdamd mdgmg mdvmv mexmx mhlmh mkdmk mliml mltmt mmrmm mneme mngmn
mnpmp mozmz mrtmr msrms mtqmq musmu mwimw mysmy mytyt namna nclnc nerne nfknf ngang nicni niunu nldnl norno nplnp nrunr nzlnz omnom pakpk panpa pcnpn
perpe phlph plwpw pngpg polpl pripr prkkp prtpt prypy pseps pyfpf qatqa reure rouro rusru rwarw sausa sdnsd sensn sgpsg sgsgs shnsh sjmsj slbsb slesl
slvsv smrsm somso spmpm srbrs ssdss stpst sursr svksk svnsi swese swzsz sxmsx sycsc syrsy tcatc tcdtd tgotg thath tjktj tkltk tkmtm tlstl tonto ttott
tuntn turtr tuvtv twntw tzatz ugaug ukrua umium uryuy usaus uzbuz vatva vctvc venve vgbvg virvi vnmvn vutvu wlfwf wsmws yemye zafza zmbzm zwezw xkkxk
`.trim().split(/\s+/).map(pair => [pair.slice(0, 3), pair.slice(3).toUpperCase()]));
const names = new Intl.DisplayNames(['pt-PT'], { type: 'region' });

const KNOWN = new Set(CODES.values());
/** “Portugal” for 'PT', or null for two letters that are no country. */
const nameOf = (two) => (KNOWN.has(two) ? names.of(two) : null);

/** “Portugal” for 'prt'. Google says 'zzz' when it does not know. */
const countryName = (code) => { const two = CODES.get(String(code).toLowerCase()); return two ? names.of(two) : 'Desconhecido'; };

module.exports = { countryName, nameOf };
