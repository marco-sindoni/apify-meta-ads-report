import type { AngleCode, OfferCode } from './types.js';

/**
 * Offers and message angles recognized in ad texts with patterns in Italian, English, Spanish, German and French
 * (spec 001 FR-015, research R9). Code only, no LLM (principle I). An ad can have several of each.
 * Patterns are matched on lower-cased text with accents kept.
 */

type Patterns = readonly RegExp[];

const OFFER_PATTERNS: Record<OfferCode, Patterns> = {
    percentDiscount: [
        /-\s?\d{1,2}\s?%/u,
        /\d{1,2}\s?%\s?(off|di sconto|sconto|de descuento|descuento|rabatt|de réduction|de remise|reduction|réduction)/u,
        /(sconto|sconti|off|descuento|rabatt|réduction|remise|save|risparmi\w*)\s(del\s|de\s|up to\s|fino al\s|bis zu\s|jusqu'à\s)?\d{1,2}\s?%/u,
        /\bup to \d{1,2}\s?%/u,
        /\d{1,2}\s?% del prezzo|metà prezzo|half price/u,
    ],
    // A price, not an amount off ("save $50", "$50 off") nor an order threshold ("free shipping over $75").
    priceShown: [
        /(?<!\b(?:save|over|above|spend|risparmi\w*|oltre|sopra|spendi|ahorra|spare|ab einem wert von)\s(?:up to\s|fino a\s|i\s)?)(?<![\d.,])[€$£]\s?\d[\d.,]*(?![\d.,]*(?:\+|\s?(?:off\b|discount|credit|di sconto|de descuento|rabatt|de réduction|orders?\b)))/u,
        /(?<!\b(?:save|over|above|spend|risparmi\w*|oltre|sopra|i|spendi|ahorra|spare)\s(?:up to\s|fino a\s|i\s)?)(?<![\d.,])\d[\d.,]*\s?(€|\$(?!\d)|£(?!\d)|(eur|euro|usd|gbp)\b)(?!\s?(?:off\b|di sconto|de descuento|rabatt|de réduction|di spesa))/u,
    ],
    freeShipping: [
        /spedizion[ei] gratu\w*/u,
        /consegna gratu\w*/u,
        /free (shipping|delivery)/u,
        /envío gratis|envio gratis|envíos gratis/u,
        /kostenlose?r? (versand|lieferung)|versandkostenfrei/u,
        /livraison (gratuite|offerte)/u,
    ],
    freeTrial: [
        /prova gratu\w*|reso gratu\w*|resi gratu\w*|\d+ notti di prova|soddisfatt\w* o rimborsat\w*/u,
        /free (trial|returns?)|risk[- ]free|money[- ]back/u,
        /prueba gratis|devoluci[oó]n gratis|devoluciones gratis/u,
        /kostenlos(e|er)? (test|rückversand|testen)|gratis testen|geld[- ]zurück/u,
        /essai gratuit|retours? gratuits?|satisfait ou rembours/u,
    ],
    installments: [
        /\b(a|in|comode|piccole|due|tre|quattro|\d+) rate\b(?! of)|tasso zero|interessi zero|paga in \d+|klarna|scalapay|afterpay|paypal in \d+/u,
        /installments?|pay in \d+|buy now,? pay later|0% apr|financing/u,
        /a plazos|sin intereses|en \d+ cuotas/u,
        /ratenzahlung|in raten|0 ?% finanzierung/u,
        /en \d+ fois|paiement en \d+|sans frais/u,
    ],
    promoCode: [
        /codice (sconto|promo)|\b(con|usa|inserisci) (il )?codice\b|\bcodice:/u,
        /\b(use|with) code\b|\bpromo code\b|\bdiscount code\b|\bcoupon\b/u,
        /c[oó]digo (de descuento|promocional)|\b(con|usa) el c[oó]digo\b/u,
        /\bgutschein|rabattcode|\bmit (dem )?code\b|\bcode:/u,
        /code promo|code de réduction/u,
    ],
    limitedTime: [
        /solo (oggi|per pochi giorni|fino a|per un tempo limitato)|ultim[ie] giorn\w*|tempo limitato|\bscade\b|fino al \d{1,2}(?!\d|\s?%)|black friday|cyber monday|saldi/u,
        /limited time|today only|ends (soon|tonight|today|sunday|monday)|last chance|while stocks last|black friday|cyber monday|flash sale/u,
        /tiempo limitado|solo hoy|últimos días|rebajas/u,
        /nur (heute|für kurze zeit|bis)|begrenzte zeit|letzte chance|sale endet/u,
        /durée limitée|aujourd'hui seulement|derniers jours|soldes|dernière chance/u,
    ],
    // Words that present something new; "new" alone is everywhere ("your new favorite", "New York").
    newArrival: [
        /\bnuov[aoie] (arriv\w*|collezion\w*|modell\w*|line[ae]|gamma|versione|prodott\w*|gust\w*|color\w*|edizione|apertur\w*)|novità|appena arrivat\w*|in arrivo\b|\bnuov[aoie]\s?[!:]/u,
        /^[^\p{L}\d]*new (?!to\b|york\b|jersey\b|zealand\b|year|here\b|customers?\b)/mu,
        /\b(brand[- ]|all[- ])new\b|\bnew\s?[!:]|\bnew[- ]?(arrivals?|in\b|collections?|season|range|line|drops?|releases?|launch\w*|products?|models?|version|flavou?rs?|colou?rs?|styles?|designs?|edition|formula|scents?)|just (dropped|landed|arrived|launched)|\bintroducing\b|now available|we('ve| have)? (just )?launch(ed|ing)/u,
        /\bnuev[oa]s? (colecci[oó]n|modelos?|productos?|l[ií]nea|gama|color\w*|versi[oó]n)|novedad|reci[eé]n llegad\w*/u,
        /\bneu\s?[!:]|\bjetzt neu\b|\bneu (im|in|bei|eingetroffen)\b|\bneue[rsn]? (kollektion|modelle?|produkte?|farben?|linie|version|laufschuhe?)|neuheit\w*|jetzt erhältlich/u,
        /\bnouve(au|aux|lle|lles) (collection|modèles?|produits?|gamme|coloris|version|arrivages?)|nouveauté|vient d'arriver/u,
    ],
    gift: [
        /in regalo|omaggio|\bregalo\b|gratis con/u,
        /free gift|gift with purchase|bonus gift|\bfree\b.{0,20}\bwith\b/u,
        /de regalo|gratis con/u,
        /geschenk|gratis dazu/u,
        /cadeau offert|offert pour/u,
    ],
    guarantee: [
        /garanzia|garantit\w*/u,
        /guarantee|warranty|guaranteed/u,
        /garant[ií]a|garantizad\w*/u,
        /garantie|garantiert/u,
        /garantie|garanti\w*/u,
    ],
};

const ANGLE_PATTERNS: Record<AngleCode, Patterns> = {
    quality: [
        /qualità|artigian\w*|made in italy|premium|materiali|certificat\w*|ortopedic\w*|eccellenz\w*/u,
        /quality|premium|crafted|handmade|certified|best[- ]in[- ]class|award[- ]winning|durable/u,
        /calidad|artesan\w*|certificad\w*/u,
        /qualität|hochwertig|handgemacht|zertifiziert/u,
        /qualité|artisanal|certifié/u,
    ],
    price: [
        /prezz\w*|risparmi\w*|conveni\w*|economic\w*|offert\w*|metà prezzo|sottocosto|\bpromo\b/u,
        /\bprices?\b|\bsav(e|ing|ings)\b|affordable|cheap|\bdeals?\b|bargain|half price|\bsale\b/u,
        /precio|ahorra|barato|oferta/u,
        /preis|spar(en|e)|günstig|angebot/u,
        /prix|économis\w*|pas cher|promo/u,
    ],
    convenience: [
        /comod\w*|facil\w*|veloce|in pochi (click|minuti)|a casa tua|consegna in \d+|pronto in/u,
        /\beasy\b|convenient|\bfast\b|\bquick(ly)?\b|in minutes|at home|delivered in|hassle[- ]free|effortless/u,
        /fácil|cómod\w*|rápid\w*|en casa/u,
        /einfach|bequem|schnell|zu hause/u,
        /facile|pratique|rapide|chez vous/u,
    ],
    socialProof: [
        /recension\w*|clienti soddisfatt\w*|\d+[.,]?\d*\s?(mila|k)?\s?clienti|i più venduti|best ?seller|stelle|★/u,
        /\breviews?\b|customers|\b(top|highly|best)[- ]rated\b|best ?seller|bestselling|loved by|\d+\s?k\+? (happy|people|sold|orders)|5[- ]star|★|trusted by/u,
        /reseñas|clientes|más vendid\w*/u,
        /bewertungen|kunden|bestseller/u,
        /\bavis\b|clients satisfaits|meilleure vente/u,
    ],
    urgency: [
        /affrettati|\bcorri (a|in|da)\b|non perdere|ultim[ie]|esauriment\w*|pochi pezzi|ora o mai più|subito/u,
        /hurry|don'?t miss|last chance|selling fast|almost gone|limited stock|act now|now or never/u,
        /date prisa|no te lo pierdas|últimas unidades/u,
        /schnell sein|nicht verpassen|nur noch|solange der vorrat/u,
        /dépêchez|ne manquez pas|derniers|stock limité/u,
    ],
    sustainability: [
        /sostenibil\w*|riciclat\w*|\beco\b|ecologic\w*|biologic\w*|plastic free|ambiente/u,
        /sustainab\w*|recycled|eco[- ]friendly|organic|planet|carbon|plastic[- ]free|vegan/u,
        /sostenible|reciclad\w*|ecológic\w*|orgánic\w*/u,
        /nachhaltig|recycelt|umweltfreundlich|\bbio[- ]?(baumwolle|qualität|zertifi)|vegan/u,
        /développement durable|recyclé|écologique|\bcoton bio\b/u,
    ],
};

function matching<C extends string>(text: string, table: Record<C, Patterns>): C[] {
    const lower = text.toLowerCase();
    return (Object.keys(table) as C[]).filter((code) => table[code].some((re) => re.test(lower)));
}

export function detectOffers(text: string): OfferCode[] {
    return matching(text, OFFER_PATTERNS);
}

export function detectAngles(text: string): AngleCode[] {
    return matching(text, ANGLE_PATTERNS);
}
