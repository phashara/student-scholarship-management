export const OFFICIAL_DEPARTMENTS = [
  'จิตวิทยา',
  'ประวัติศาสตร์',
  'รัฐศาสตร์และรัฐประศาสนศาสตร์',
  'สังคมวิทยาและมานุษยวิทยา',
  'สถานประชาคมอาเซียนศึกษา',
];
export function canonicalDepartment(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/^ภาควิชา\s*/, '').trim() : '';
}
export function departmentLabel(value: unknown): string {
  const department = canonicalDepartment(value);
  return OFFICIAL_DEPARTMENTS.includes(department) && !department.startsWith('สถาน') ? `ภาควิชา${department}` : department;
}
