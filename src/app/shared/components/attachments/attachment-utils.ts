/** Helpers za pamoja za attachments (icon, aina ya preview, ukubwa wa faili). */

export function attachmentKind(a: any): 'image' | 'pdf' | 'other' {
  if (!a) return 'other';
  const t = String(a.mimeType || '').toLowerCase();
  const ext = String(a.fileName || '').split('.').pop()?.toLowerCase() || '';
  if (t === 'application/pdf' || ext === 'pdf') return 'pdf';
  if ((t.startsWith('image/') && t !== 'image/heic') || ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return 'image';
  return 'other';
}

export function attachmentIcon(a: any): string {
  const t = String(a?.mimeType || '').toLowerCase();
  const ext = String(a?.fileName || '').split('.').pop()?.toLowerCase() || '';
  if (t === 'application/pdf' || ext === 'pdf') return 'fa-file-pdf';
  if (t.startsWith('image/')) return 'fa-file-image';
  if (t.includes('word') || ['doc', 'docx'].includes(ext)) return 'fa-file-word';
  if (t.includes('sheet') || t.includes('excel') || ['xls', 'xlsx', 'csv'].includes(ext)) return 'fa-file-excel';
  if (t.includes('zip') || ext === 'zip') return 'fa-file-archive';
  return 'fa-file';
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return '—';
  const u = ['B', 'KB', 'MB', 'GB'];
  let s = bytes;
  let i = 0;
  while (s >= 1024 && i < u.length - 1) {
    s /= 1024;
    i++;
  }
  return `${s.toFixed(s < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}
