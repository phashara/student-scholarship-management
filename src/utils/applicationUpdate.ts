import type { ScholarshipApplication, ApplicationUpdateRequest } from '../types';
import { EDITABLE_APPLICATION_FIELDS, CLEARABLE_APPLICATION_FIELDS } from '../../functions/src/applicationFields';

export function buildApplicationUpdate(app: ScholarshipApplication, original?: ScholarshipApplication): ApplicationUpdateRequest {
  const current = app as unknown as Record<string, unknown>;
  const previous = original as unknown as Record<string, unknown> | undefined;
  const changes: Record<string, unknown> = {};
  const requestedClears = new Set<string>();
  for (const key of EDITABLE_APPLICATION_FIELDS) {
    if (!Object.hasOwn(current, key)) continue;
    const value = current[key];
    if ((CLEARABLE_APPLICATION_FIELDS as readonly string[]).includes(key) &&
        (value === undefined || (key === 'reviewerNotes' && value === ''))) {
      if (!previous || previous[key] !== undefined || Object.hasOwn(previous, key)) requestedClears.add(key);
      continue;
    }
    if (value === undefined || (previous && JSON.stringify(value) === JSON.stringify(previous[key]))) continue;
    changes[key] = value;
  }
  return {
    applicationId: app.id,
    expectedStudentId: original?.studentId ?? app.studentId,
    changes,
    clearFields: CLEARABLE_APPLICATION_FIELDS.filter(key => requestedClears.has(key)),
  };
}
