export function applicationSaveError(error: unknown): string {
  const detail = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : '';
  return `บันทึกข้อมูลไม่สำเร็จ ${detail || 'กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่ ข้อมูลที่กรอกยังอยู่ครบ'}`;
}

// Preserve unchanged historical notes exactly; normalize only an edited value.
export function editedReviewerNotes(value: string | undefined, original: string | undefined): string | undefined {
  return (value ?? '') === (original ?? '') ? original : value?.trim() || undefined;
}
