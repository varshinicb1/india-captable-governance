/**
 * Every country a company can pick at sign-up, with its default currency (ISO 3166-1 alpha-2 -> ISO 4217) and
 * its English name.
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
 * English names, fixed here rather than taken from Intl: Node and each browser ship different ICU data (Node says
 * "Hong Kong SAR China", Chrome "Hong Kong"), so Intl names made the server-rendered sign-up form differ from the
 * browser's and React had to throw the page away and render it again.
 */
const NAME_TABLE =
  "AD=Andorra|AE=United Arab Emirates|AF=Afghanistan|AG=Antigua & Barbuda|AI=Anguilla|AL=Albania|AM=Armenia|" +
  "AO=Angola|AR=Argentina|AS=American Samoa|AT=Austria|AU=Australia|AW=Aruba|AX=\u00c5land Islands|AZ=Azerbaijan|" +
  "BA=Bosnia & Herzegovina|BB=Barbados|BD=Bangladesh|BE=Belgium|BF=Burkina Faso|BG=Bulgaria|BH=Bahrain|" +
  "BI=Burundi|BJ=Benin|BL=St. Barth\u00e9lemy|BM=Bermuda|BN=Brunei|BO=Bolivia|BQ=Caribbean Netherlands|BR=Brazil|" +
  "BS=Bahamas|BT=Bhutan|BW=Botswana|BY=Belarus|BZ=Belize|CA=Canada|CD=Congo - Kinshasa|" +
  "CF=Central African Republic|CG=Congo - Brazzaville|CH=Switzerland|CI=C\u00f4te d\u2019Ivoire|CK=Cook Islands|CL=Chile|" +
  "CM=Cameroon|CN=China|CO=Colombia|CR=Costa Rica|CU=Cuba|CV=Cape Verde|CW=Cura\u00e7ao|CY=Cyprus|CZ=Czechia|" +
  "DE=Germany|DJ=Djibouti|DK=Denmark|DM=Dominica|DO=Dominican Republic|DZ=Algeria|EC=Ecuador|EE=Estonia|EG=Egypt|" +
  "ER=Eritrea|ES=Spain|ET=Ethiopia|FI=Finland|FJ=Fiji|FK=Falkland Islands|FM=Micronesia|FO=Faroe Islands|" +
  "FR=France|GA=Gabon|GB=United Kingdom|GD=Grenada|GE=Georgia|GF=French Guiana|GG=Guernsey|GH=Ghana|GI=Gibraltar|" +
  "GL=Greenland|GM=Gambia|GN=Guinea|GP=Guadeloupe|GQ=Equatorial Guinea|GR=Greece|GT=Guatemala|GU=Guam|" +
  "GW=Guinea-Bissau|GY=Guyana|HK=Hong Kong|HN=Honduras|HR=Croatia|HT=Haiti|HU=Hungary|ID=Indonesia|IE=Ireland|" +
  "IL=Israel|IM=Isle of Man|IN=India|IQ=Iraq|IR=Iran|IS=Iceland|IT=Italy|JE=Jersey|JM=Jamaica|JO=Jordan|JP=Japan|" +
  "KE=Kenya|KG=Kyrgyzstan|KH=Cambodia|KI=Kiribati|KM=Comoros|KN=St. Kitts & Nevis|KP=North Korea|KR=South Korea|" +
  "KW=Kuwait|KY=Cayman Islands|KZ=Kazakhstan|LA=Laos|LB=Lebanon|LC=St. Lucia|LI=Liechtenstein|LK=Sri Lanka|" +
  "LR=Liberia|LS=Lesotho|LT=Lithuania|LU=Luxembourg|LV=Latvia|LY=Libya|MA=Morocco|MC=Monaco|MD=Moldova|" +
  "ME=Montenegro|MF=St. Martin|MG=Madagascar|MH=Marshall Islands|MK=North Macedonia|ML=Mali|MM=Myanmar (Burma)|" +
  "MN=Mongolia|MO=Macao|MP=Northern Mariana Islands|MQ=Martinique|MR=Mauritania|MS=Montserrat|MT=Malta|" +
  "MU=Mauritius|MV=Maldives|MW=Malawi|MX=Mexico|MY=Malaysia|MZ=Mozambique|NA=Namibia|NC=New Caledonia|NE=Niger|" +
  "NG=Nigeria|NI=Nicaragua|NL=Netherlands|NO=Norway|NP=Nepal|NR=Nauru|NZ=New Zealand|OM=Oman|PA=Panama|PE=Peru|" +
  "PF=French Polynesia|PG=Papua New Guinea|PH=Philippines|PK=Pakistan|PL=Poland|PM=St. Pierre & Miquelon|" +
  "PR=Puerto Rico|PS=Palestine|PT=Portugal|PW=Palau|PY=Paraguay|QA=Qatar|RE=R\u00e9union|RO=Romania|RS=Serbia|" +
  "RU=Russia|RW=Rwanda|SA=Saudi Arabia|SB=Solomon Islands|SC=Seychelles|SD=Sudan|SE=Sweden|SG=Singapore|" +
  "SH=St. Helena|SI=Slovenia|SK=Slovakia|SL=Sierra Leone|SM=San Marino|SN=Senegal|SO=Somalia|SR=Suriname|" +
  "SS=South Sudan|ST=S\u00e3o Tom\u00e9 & Pr\u00edncipe|SV=El Salvador|SX=Sint Maarten|SY=Syria|SZ=Eswatini|" +
  "TC=Turks & Caicos Islands|TD=Chad|TG=Togo|TH=Thailand|TJ=Tajikistan|TL=Timor-Leste|TM=Turkmenistan|TN=Tunisia|" +
  "TO=Tonga|TR=T\u00fcrkiye|TT=Trinidad & Tobago|TV=Tuvalu|TW=Taiwan|TZ=Tanzania|UA=Ukraine|UG=Uganda|" +
  "US=United States|UY=Uruguay|UZ=Uzbekistan|VA=Vatican City|VC=St. Vincent & Grenadines|VE=Venezuela|" +
  "VG=British Virgin Islands|VI=U.S. Virgin Islands|VN=Vietnam|VU=Vanuatu|WF=Wallis & Futuna|WS=Samoa|XK=Kosovo|" +
  "YE=Yemen|YT=Mayotte|ZA=South Africa|ZM=Zambia|ZW=Zimbabwe|";
const NAMES: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    NAME_TABLE.split("|")
      .filter(Boolean)
      .map((p) => p.split("=") as [string, string]),
  ),
);

export function countryName(country: string): string {
  return NAMES[country.toUpperCase()] ?? country;
}

export function countryList(): { code: string; name: string; currency: string }[] {
  return Object.keys(COUNTRY_CURRENCY)
    .map((code) => ({ code, name: countryName(code), currency: COUNTRY_CURRENCY[code]! }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
