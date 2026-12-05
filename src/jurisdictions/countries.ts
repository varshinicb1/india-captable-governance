/**
 * Every country a company can pick at sign-up, with its default currency. Names come from Intl so they follow
 * the browser's language; the table only stores ISO 3166-1 alpha-2 -> ISO 4217.
 *
 * Countries with their own pack (India today; US, UK and Canada in progress) are listed in registry.ts. Every
 * other country gets the basic pack (basic/index.ts): its currency and date format, generic cap table and
 * equity-plan tracking, no statutory filings.
 */
const CURRENCY_TABLE =
  "AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN " +
  "BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:EUR BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL BS:BSD " +
  "BT:BTN BW:BWP BY:BYN BZ:BZD CA:CAD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP CM:XAF CN:CNY CO:COP CR:CRC " +
  "CU:CUP CV:CVE CW:XCG CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD EC:USD EE:EUR EG:EGP ER:ERN ES:EUR " +
  "ET:ETB FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK " +
  "GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GT:GTQ GU:USD GW:XOF GY:GYD HK:HKD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR " +
  "IL:ILS IM:GBP IN:INR IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF " +
  "KN:XCD KP:KPW KR:KRW KW:KWD KY:KYD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR " +
  "LY:LYD MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MP:USD MQ:EUR MR:MRU " +
  "MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NC:XPF NE:XOF NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR " +
  "NR:AUD NZ:NZD OM:OMR PA:PAB PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PR:USD PS:ILS PT:EUR PW:USD PY:PYG " +
  "QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG SE:SEK SG:SGD SH:SHP SI:EUR SK:EUR SL:SLE " +
  "SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SX:XCG SY:SYP SZ:SZL TC:USD TD:XAF TG:XOF TH:THB TJ:TJS TL:USD " +
  "TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES " +
  "VG:USD VI:USD VN:VND VU:VUV WF:XPF WS:WST XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:ZWG";

export const COUNTRY_CURRENCY: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(CURRENCY_TABLE.split(" ").map((p) => p.split(":") as [string, string])),
);

/** Countries that write dates month-first. Everyone else in the basic pack gets day-first or the Intl default. */
const MONTH_FIRST = new Set(["US", "PH", "FM", "MH", "PW", "AS", "GU", "MP", "PR", "VI", "UM"]);
/** Countries that write dates year-first. */
const YEAR_FIRST = new Set(["CN", "JP", "KR", "TW", "HU", "LT", "MN", "KP", "IR", "BT"]);

export function isCountryCode(code: unknown): code is string {
  return typeof code === "string" && /^[A-Z]{2}$/.test(code) && code in COUNTRY_CURRENCY;
}

export function currencyFor(country: string): string {
  return COUNTRY_CURRENCY[country.toUpperCase()] ?? "USD";
}

export function dateOrderFor(country: string): "dmy" | "mdy" | "ymd" {
  const c = country.toUpperCase();
  if (MONTH_FIRST.has(c)) return "mdy";
  if (YEAR_FIRST.has(c)) return "ymd";
  return "dmy";
}

/** English locale for the country if Intl knows one, else plain "en". Used by the basic pack. */
export function localeFor(country: string): string {
  const tag = `en-${country.toUpperCase()}`;
  try {
    return Intl.NumberFormat.supportedLocalesOf([tag]).length ? tag : "en";
  } catch {
    return "en";
  }
}

/**
 * Names that differ between ICU builds (Node and Workers say "Hong Kong SAR China", Chrome says "Hong Kong").
 * Pinned so the server-rendered picker matches the browser and React does not throw a hydration error.
 */
const NAME_OVERRIDES: Readonly<Record<string, string>> = {
  FK: "Falkland Islands",
  HK: "Hong Kong",
  MO: "Macao",
  PS: "Palestine",
};

let names: Intl.DisplayNames | null = null;
/** Country name in English ("United Kingdom"). */
export function countryName(country: string): string {
  const code = country.toUpperCase();
  if (NAME_OVERRIDES[code]) return NAME_OVERRIDES[code];
  try {
    names ??= new Intl.DisplayNames(["en"], { type: "region" });
    return names.of(code) ?? country;
  } catch {
    return country;
  }
}

/** All countries, sorted by English name, for the picker. */
export function countryList(): { code: string; name: string; currency: string }[] {
  return Object.keys(COUNTRY_CURRENCY)
    .map((code) => ({ code, name: countryName(code), currency: COUNTRY_CURRENCY[code]! }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
