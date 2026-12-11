import {parseScholarshipDate} from '../../functions/src/dateParsing';
export const parseDateTimestamp = parseScholarshipDate;
export function formatThaiDateTime(value?: string | null): string {
  const timestamp=parseScholarshipDate(value);
  if(!timestamp)return value?.trim()||'-';
  return new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(timestamp)+' น.';
}
export function formatThaiDateOnly(value?: string | null): string {
  const timestamp=parseScholarshipDate(value);
  return timestamp?new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',year:'numeric'}).format(timestamp):value?.trim()||'-';
}
