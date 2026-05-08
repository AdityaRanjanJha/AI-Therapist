function makeReportTitle(report) {
  const session = report?.metadata?.sessionIdentifier;
  const date = new Date().toISOString().split('T')[0];
  return session
    ? `AI Therapist Screening Summary - ${session} - ${date}`
    : `AI Therapist Screening Summary - ${date}`;
}

export function exportClinicalReport(report) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  const previousTitle = document.title;
  const restoreTitle = () => {
    document.title = previousTitle;
    window.removeEventListener('afterprint', restoreTitle);
  };

  document.title = makeReportTitle(report);
  window.addEventListener('afterprint', restoreTitle, { once: true });

  window.requestAnimationFrame(() => {
    window.print();
  });

  return true;
}

export default exportClinicalReport;
