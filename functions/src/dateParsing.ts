const buddhistYear = (year: number) => year > 3000 ? year-1086 : year >= 2400 ? year-543 : year;
function localTimestamp(year: number, month: number, day: number, hour=0, minute=0, second=0): number {
  year=buddhistYear(year);
  if (year<100 || month<1 || month>12 || day<1 || day>31 || hour<0 || hour>23 || minute<0 || minute>59 || second<0 || second>59) return 0;
  const utc=Date.UTC(year,month-1,day,hour,minute,second);const check=new Date(utc);
  if(check.getUTCFullYear()!==year||check.getUTCMonth()!==month-1||check.getUTCDate()!==day)return 0;
  return utc-7*60*60*1000;
}
/** Legacy numeric dates belong to the scholarship's Bangkok timezone. */
export function parseScholarshipDate(value: unknown): number {
  if(typeof value!=='string'||!value.trim())return 0;
  const text=value.trim().replace(/[๐-๙]/g,digit=>String(digit.charCodeAt(0)-0x0e50));
  const dmy=text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\s]+(\d{1,2})[:.](\d{1,2})(?::(\d{1,2}))?)?(?:\s*น\.?)?$/);
  if(dmy)return localTimestamp(Number(dmy[3]),Number(dmy[2]),Number(dmy[1]),Number(dmy[4]??0),Number(dmy[5]??0),Number(dmy[6]??0));
  // A numeric day/month prefix that failed validation must not reach the
  // browser-dependent Date parser and silently become another calendar day.
  if(/^\d{1,2}[/-]\d{1,2}[/-]\d{4}/.test(text))return 0;
  const localIso=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if(localIso)return localTimestamp(Number(localIso[1]),Number(localIso[2]),Number(localIso[3]),Number(localIso[4]??0),Number(localIso[5]??0),Number(localIso[6]??0));
  const normalized=text.replace(/^(\d{4})(?=-\d{2}-\d{2}T)/,year=>String(buddhistYear(Number(year))));
  const timestamp=Date.parse(normalized);return Number.isFinite(timestamp)?timestamp:0;
}
