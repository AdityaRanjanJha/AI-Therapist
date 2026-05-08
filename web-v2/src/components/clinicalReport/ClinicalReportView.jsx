import { Fragment } from 'react';

export const CLINICAL_REPORT_PRINT_ROOT_ID = 'clinical-report-print-root';

const PRINT_STYLES = `
  @media print {
    @page {
      size: A4;
      margin: 12mm;
    }

    body {
      background: #ffffff !important;
    }

    body * {
      visibility: hidden !important;
    }

    #${CLINICAL_REPORT_PRINT_ROOT_ID},
    #${CLINICAL_REPORT_PRINT_ROOT_ID} * {
      visibility: visible !important;
    }

    #${CLINICAL_REPORT_PRINT_ROOT_ID} {
      display: block !important;
      position: absolute !important;
      inset: 0 auto auto 0 !important;
      width: 100% !important;
      background: #ffffff !important;
      color: #1f2a29 !important;
    }

    .clinical-report-page {
      box-shadow: none !important;
      margin: 0 !important;
      max-width: none !important;
      min-height: auto !important;
      padding: 0 !important;
    }

    .clinical-report-section,
    .clinical-report-card,
    .clinical-report-signature {
      break-inside: avoid;
      page-break-inside: avoid;
    }
  }
`;

const RISK_PRINT_COLORS = {
  Low: '#4a9d7c',
  Moderate: '#b7791f',
  Elevated: '#dc7a45',
  High: '#c2453f',
};

function formatDateTime(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function riskColor(severityLabel) {
  return RISK_PRINT_COLORS[severityLabel] || RISK_PRINT_COLORS.Low;
}

function Badge({ children, color = '#4a9d7c' }) {
  return (
    <span
      className="inline-flex items-center rounded-full border bg-white px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.08em]"
      style={{ borderColor: color, color }}
    >
      {children}
    </span>
  );
}

function Section({ title, children }) {
  return (
    <section className="clinical-report-section mt-5">
      <h2 className="mb-2.5 border-b border-[#d9e7e4] pb-1.5 text-[15px] font-extrabold uppercase tracking-[0.04em] text-[#1f2a29]">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Card({ children, className = '' }) {
  return (
    <div className={`clinical-report-card border border-[#d9e7e4] bg-white p-3 ${className}`}>
      {children}
    </div>
  );
}

function BulletList({ items, fallback }) {
  const safeItems = Array.isArray(items) && items.length > 0 ? items : [fallback];
  return (
    <ul className="m-0 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-[#344642]">
      {safeItems.map((item, index) => (
        <li key={`${String(item)}-${index}`}>{item}</li>
      ))}
    </ul>
  );
}

export function ClinicalReportView({ report }) {
  if (!report) return null;

  const metadata = report.metadata || {};
  const risk = report.integratedRisk || {};
  const facialSummary = report.facialEmotionSummary || {};
  const color = riskColor(risk.severityLabel);

  return (
    <Fragment>
      <style>{PRINT_STYLES}</style>
      <div id={CLINICAL_REPORT_PRINT_ROOT_ID} className="hidden" aria-hidden="true">
        <article className="clinical-report-page mx-auto min-h-[297mm] max-w-[210mm] bg-white px-[16mm] py-[18mm] font-sans text-[12.5px] leading-relaxed text-[#1f2a29]">
          <header className="mb-5 border-b-2 border-[#3fa89a] pb-4">
            <div className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#338d80]">
              Clinician Screening Report
            </div>
            <h1 className="m-0 text-[26px] font-extrabold leading-tight text-[#1f2a29]">
              {report.title || 'AI Therapist Screening Summary'}
            </h1>
            <p className="mt-2 max-w-[680px] text-[12.5px] text-[#5c6b68]">
              Non-diagnostic screening summary generated from questionnaire, speech, behavioral, and optional
              facial/emotion signals.
            </p>

            <div className="mt-4 grid grid-cols-4 gap-2.5">
              <MetaItem label="Generated" value={formatDateTime(report.generatedAt || metadata.generatedTimestamp)} />
              <MetaItem label="Session ID" value={metadata.sessionIdentifier || 'Not available'} />
              <MetaItem label="UHID" value={metadata.uhid || 'Skipped / unavailable'} />
              <MetaItem
                label="Items Answered"
                value={`${metadata.answeredQuestions ?? 0} / ${metadata.totalQuestions ?? 'N/A'}`}
              />
            </div>

            <div className="mt-3 border border-[#d9e7e4] border-l-4 border-l-[#3fa89a] bg-[#fbfdfc] px-3 py-2 text-[#41545b]">
              {metadata.storageDisclosure}
            </div>
          </header>

          <Section title="Integrated Risk Overview">
            <div className="grid grid-cols-[120px_1fr] gap-4 border border-[#cfe3df] bg-[#f8fbfa] p-4">
              <div className="flex min-h-[100px] flex-col items-center justify-center border bg-white" style={{ borderColor: color }}>
                <div className="text-[34px] font-extrabold leading-none" style={{ color }}>
                  {risk.score ?? 0}
                </div>
                <div className="mt-1.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#5c6b68]">
                  Score / 100
                </div>
              </div>
              <div>
                <Badge color={color}>{risk.severityText || 'Screening concern'}</Badge>
                <p className="mt-2.5 text-[13px] leading-relaxed text-[#25343a]">
                  {risk.narrativeSummary}
                </p>
                {risk.safetyOverride && (
                  <p className="mt-2 text-[13px] font-semibold leading-relaxed text-[#991b1b]">
                    Safety-related screening signal present. Prompt clinical review is recommended.
                  </p>
                )}
              </div>
            </div>
          </Section>

          <Section title="Symptom Domains">
            <div className="grid grid-cols-2 gap-2.5">
              {(report.symptomSummaries || []).map((summary) => (
                <Card key={summary.id}>
                  <div className="mb-1.5 flex items-start justify-between gap-2">
                    <h3 className="m-0 text-[12.5px] font-extrabold text-[#1f2a29]">{summary.label}</h3>
                    <Badge color={summary.status === 'Present' || summary.status === 'Safety flag' ? color : '#64748b'}>
                      {summary.status}
                    </Badge>
                  </div>
                  <p className="m-0 text-[12px] leading-relaxed text-[#41545b]">{summary.summary}</p>
                  {summary.observations?.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-[#41545b]">
                      {summary.observations.map((observation, index) => (
                        <li key={`${summary.id}-${index}`}>{observation}</li>
                      ))}
                    </ul>
                  )}
                </Card>
              ))}
            </div>
          </Section>

          <Section title="Behavioral & Facial Analysis Summary">
            <div className="grid grid-cols-2 gap-2.5">
              <Card>
                <h3 className="m-0 mb-2 text-[12.5px] font-extrabold text-[#1f2a29]">Behavioral Observations</h3>
                <BulletList
                  items={report.behavioralObservations}
                  fallback="No prominent behavioral observations were generated."
                />
              </Card>
              <Card>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <h3 className="m-0 text-[12.5px] font-extrabold text-[#1f2a29]">Facial / Emotion Signals</h3>
                  <Badge color="#64748b">{facialSummary.confidenceLabel || 'Insufficient'}</Badge>
                </div>
                <p className="m-0 mb-2 text-[12px] leading-relaxed text-[#41545b]">
                  {facialSummary.available
                    ? `${facialSummary.sampleCount || 0} sample(s); dominant pattern: ${facialSummary.dominantPattern || 'not available'}.`
                    : 'No reliable facial/emotion signal available.'}
                </p>
                <BulletList
                  items={facialSummary.observations}
                  fallback="No facial/emotion observations were generated."
                />
              </Card>
            </div>
          </Section>

          <Section title="Functional Impact Summary">
            <Card>
              <p className="m-0 mb-2 text-[12.5px] leading-relaxed text-[#41545b]">
                {report.functionalImpactSummary?.summary}
              </p>
              <BulletList
                items={report.functionalImpactSummary?.observations}
                fallback="No functional impact observations were generated."
              />
            </Card>
          </Section>

          <Section title="Key Response Highlights">
            <BulletList
              items={(report.questionnaireHighlights || []).map((highlight) => highlight.summary)}
              fallback="No questionnaire highlights were available."
            />
          </Section>

          <Section title="Clinical Notes">
            <BulletList items={report.clinicianNotes} fallback="Clinical notes were unavailable." />
          </Section>

          <Section title="Recommendations">
            <BulletList items={report.recommendations} fallback="No recommendations were generated." />
          </Section>

          <section className="clinical-report-signature mt-6 grid grid-cols-2 gap-5">
            <div className="border-t border-[#9fb9b4] pt-2 text-[11px] text-[#41545b]">Clinician name / signature</div>
            <div className="border-t border-[#9fb9b4] pt-2 text-[11px] text-[#41545b]">Date / time reviewed</div>
          </section>

          <footer className="mt-6 border-t border-[#d9e7e4] pt-3 text-[10.5px] leading-relaxed text-[#5c6b68]">
            This report is generated by AI Therapist as a screening aid only. It is not a diagnosis, medical
            device output, or replacement for clinician judgment. If acute safety concerns are present, follow
            local emergency and crisis protocols.
          </footer>
        </article>
      </div>
    </Fragment>
  );
}

function MetaItem({ label, value }) {
  return (
    <div className="min-w-0 border border-[#d9e7e4] bg-[#f8fbfa] px-2.5 py-2">
      <div className="mb-0.5 text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-[#61737a]">
        {label}
      </div>
      <div className="break-words text-[12px] font-bold text-[#1f2a29]">{value}</div>
    </div>
  );
}

export default ClinicalReportView;
