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
    priceShown: [
        /[€$£]\s?\d+([.,]\d{1,2})?/u,
        /\d+([.,]\d{1,2})?\s?(€|\$|£|(eur|euro|usd|gbp)\b)/u,
        /\b(da|a partire da|from|only|solo|desde|ab|dès|à partir de)\s\d+([.,]\d{1,2})?\s?(€|\$|£)/u,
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
        /\b(a|in|comode|piccole|\d+) rate\b(?! of)|tasso zero|interessi zero|paga in \d+|klarna|scalapay|afterpay|paypal in \d+/u,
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
    newArrival: [
        /\bnuov[aoie]\b|novità|appena arrivat\w*|in arrivo|lancio/u,
        /\bnew\b|just (dropped|landed|arrived)|introducing|now available|launch/u,
        /\bnuev[oa]s?\b|novedad/u,
        /\bneu(e|er|es|heit)?\b|jetzt erhältlich/u,
        /\bnouveau\b|\bnouvelle\b|nouveauté/u,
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
