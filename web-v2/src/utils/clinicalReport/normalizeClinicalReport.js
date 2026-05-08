import questionsData from '@/data/questions.json';
import { summarizeFacialSignals } from '@/utils/emotionAnalysis';
import { computeIntegratedRisk } from '@/utils/symptomScoring';

const QUESTION_INDEX = questionsData.reduce((acc, question) => {
  acc[question.id] = question;
  return acc;
}, {});

const DOMAIN_DEFINITIONS = [
  {
    id: 'anxiety',
    label: 'Anxiety symptoms',
    questionIds: [1, 2, 3, 4, 5],
    present: 'Anxiety-related symptoms were endorsed.',
    absent: 'No prominent anxiety-related questionnaire symptoms were endorsed.',
  },
  {
    id: 'depressive',
    label: 'Mood and depressive symptoms',
    questionIds: [6, 7, 9, 10, 11],
    present: 'Mood-related or depressive symptoms were endorsed.',
    absent: 'No prominent mood-related questionnaire symptoms were endorsed.',
  },
  {
    id: 'sleep',
    label: 'Sleep and energy',
    questionIds: [8, 9, 18],
    present: 'Sleep disturbance or low-energy symptoms were reported.',
    absent: 'No prominent sleep or energy disturbance was endorsed.',
  },
  {
    id: 'cognitive',
    label: 'Concentration and psychomotor change',
    questionIds: [12, 13, 14],
    present: 'Concentration difficulty or psychomotor change was noted.',
    absent: 'No prominent concentration or psychomotor symptoms were endorsed.',
  },
  {
    id: 'functional',
    label: 'Functional impact and support',
    questionIds: [15, 16, 17],
    present: 'Functional interference, stress, or limited support indicators were present.',
    absent: 'No prominent functional interference or support concern was endorsed.',
  },
];

const RESPONSE_HIGHLIGHTS = {
  1: { Yes: 'Feeling nervous, anxious, or on edge was endorsed.', Unsure: 'Anxiety or feeling on edge was uncertain.' },
  2: { Yes: 'Difficulty controlling worry was endorsed.', Unsure: 'Control over worry was uncertain.' },
  3: { Yes: 'Excessive worry across different topics was endorsed.' },
  4: { Yes: 'Trouble relaxing was endorsed.' },
  5: { Yes: 'Restlessness or difficulty sitting still was endorsed.' },
  6: { Yes: 'Reduced interest or pleasure was endorsed.' },
  7: { Yes: 'Low mood, depressed mood, or hopelessness was endorsed.', Unsure: 'Mood-related distress was uncertain.' },
  8: { Yes: 'Difficulty with sleep onset, sleep maintenance, or oversleeping was endorsed.' },
  9: { Yes: 'Fatigue or low energy was endorsed.' },
  10: { Yes: 'Appetite disturbance was endorsed.' },
  11: { Yes: 'Negative self-appraisal or feelings of failure were endorsed.' },
  12: { Yes: 'Difficulty concentrating was endorsed.' },
  13: { Yes: 'Slowed movement or speech was endorsed.' },
  14: { Yes: 'Fidgetiness or increased restlessness was endorsed.' },
  15: { Yes: 'Clinically relevant functional interference was reported.', Unsure: 'Functional interference was uncertain.' },
  16: { No: 'Limited perceived support from family or friends was reported.', Unsure: 'Availability of family or friend support was uncertain.' },
  17: { Yes: 'Feeling overwhelmed by stress was endorsed.' },
  18: { Yes: 'Significant changes in sleep patterns were reported.' },
};

const HIGH_VALUE_QUESTION_IDS = [7, 15, 2, 6, 8, 12, 16, 17, 18, 1, 4, 9, 11];

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function getAnswerById(answers, questionId) {
  return answers.find((answer) => Number(answer.questionId) === Number(questionId));
}

function responseForQuestion(answers, questionId) {
  const answer = getAnswerById(answers, questionId);
  if (!answer) return null;

  return {
    questionId,
    questionText: answer.questionText || QUESTION_INDEX[questionId]?.text || '',
    answer: answer.answer,
  };
}

function isEndorsedConcern(response) {
  if (!response) return false;
  if (response.questionId === 16) return response.answer === 'No';
  return response.answer === 'Yes';
}

function yesRatio(answers) {
  if (!answers.length) return 0;
  return answers.filter((answer) => answer.answer === 'Yes').length / answers.length;
}

function makeSessionId(rawReport, generatedAt) {
  const explicitId = rawReport?.sessionId || rawReport?.patientMeta?.sessionId || rawReport?.patientMeta?.screeningId;
  if (explicitId) return String(explicitId);

  const date = new Date(rawReport?.timestamp || generatedAt);
  const safeTimestamp = Number.isNaN(date.getTime())
    ? generatedAt.replace(/[-:.TZ]/g, '').slice(0, 14)
    : date.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);

  return `local-${safeTimestamp}`;
}

function buildSymptomSummaries(answers, voiceSymptomResults) {
  const questionnaireSummaries = DOMAIN_DEFINITIONS.map((domain) => {
    const domainResponses = domain.questionIds
      .map((questionId) => responseForQuestion(answers, questionId))
      .filter(Boolean);
    const endorsed = domainResponses.filter(isEndorsedConcern);
    const uncertain = domainResponses.filter((response) => response.answer === 'Unsure');
    const relevant = [...endorsed, ...uncertain];

    let status = 'Not prominent';
    if (endorsed.length >= 2 || (endorsed.length >= 1 && domain.questionIds.length <= 3)) {
      status = 'Present';
    } else if (endorsed.length === 1 || uncertain.length > 0) {
      status = 'Possible';
    }

    return {
      id: domain.id,
      label: domain.label,
      status,
      endorsedCount: endorsed.length,
      uncertainCount: uncertain.length,
      totalScreened: domainResponses.length,
      summary: relevant.length > 0 ? domain.present : domain.absent,
      observations: relevant.slice(0, 3).map((response) => (
        RESPONSE_HIGHLIGHTS[response.questionId]?.[response.answer] ||
        `${domain.label} item was marked ${response.answer}.`
      )),
    };
  });

  const voiceSummaries = asArray(voiceSymptomResults)
    .filter((result) => Number(result.score || 0) >= 2 || result.safetyFlag)
    .map((result) => ({
      id: `voice-${result.domain || result.label}`,
      label: `${result.label || result.domain || 'Voice symptom'} voice screen`,
      status: result.safetyFlag ? 'Safety flag' : result.dsmLabel || 'Present',
      endorsedCount: 1,
      uncertainCount: 0,
      totalScreened: 1,
      summary: result.safetyFlag
        ? 'Safety-related language was detected in the structured voice screen.'
        : `${result.label || result.domain || 'A symptom domain'} was rated ${result.dsmLabel || result.score}/4 from speech-derived screening.`,
      observations: [result.reasoning || 'Speech-derived symptom screen contributed to the integrated report.'],
      source: 'structured_voice',
    }));

  return [...questionnaireSummaries, ...voiceSummaries];
}

function buildQuestionnaireHighlights(answers) {
  const highlights = [];

  HIGH_VALUE_QUESTION_IDS.forEach((questionId) => {
    const answer = getAnswerById(answers, questionId);
    const summary = RESPONSE_HIGHLIGHTS[questionId]?.[answer?.answer];
    if (summary) {
      highlights.push({
        questionId,
        category: QUESTION_INDEX[questionId]?.category || 'questionnaire',
        responseType: answer.answer,
        summary,
      });
    }
  });

  if (highlights.length > 0) return highlights.slice(0, 8);

  return [{
    questionId: null,
    category: 'questionnaire',
    responseType: 'summary',
    summary: answers.length > 0
      ? `No major symptom endorsements were highlighted across ${answers.length} questionnaire item(s).`
      : 'No questionnaire responses were available for summarization.',
  }];
}

function buildFunctionalImpactSummary(answers, freeSpeechResults, voiceSymptomResults) {
  const observations = [];
  const functionalAnswer = getAnswerById(answers, 15);
  const supportAnswer = getAnswerById(answers, 16);
  const stressAnswer = getAnswerById(answers, 17);

  if (functionalAnswer?.answer === 'Yes') {
    observations.push('Daily activity interference was reported on questionnaire screening.');
  } else if (functionalAnswer?.answer === 'Unsure') {
    observations.push('Daily activity interference was uncertain and may need clinician clarification.');
  }

  if (supportAnswer?.answer === 'No') {
    observations.push('Patient reported limited adequate support from family or friends.');
  } else if (supportAnswer?.answer === 'Unsure') {
    observations.push('Support availability was uncertain.');
  } else if (supportAnswer?.answer === 'Yes') {
    observations.push('Adequate family or friend support was reported.');
  }

  if (stressAnswer?.answer === 'Yes') {
    observations.push('Overwhelming stress was endorsed.');
  }

  const highVoiceDomain = asArray(voiceSymptomResults).find((result) => Number(result.score || 0) >= 3);
  if (highVoiceDomain) {
    observations.push(`${highVoiceDomain.label || highVoiceDomain.domain} voice-screen severity may warrant focused functional assessment.`);
  }

  if (freeSpeechResults?.wordsPerMinute && freeSpeechResults.wordsPerMinute < 90) {
    observations.push('Speech rate was below typical conversational range, which may merit contextual review.');
  }

  if (observations.length === 0) {
    observations.push('No prominent functional interference signal was identified from available screening inputs.');
  }

  return {
    summary: observations[0],
    observations,
  };
}

function buildBehavioralObservations(freeSpeechResults, voiceSymptomResults, behavioralSession) {
  const observations = [];

  if (!freeSpeechResults) {
    observations.push('Free-speech sample was skipped or unavailable.');
  } else {
    const wpm = Number(freeSpeechResults.wordsPerMinute || 0);
    if (wpm > 0 && wpm < 90) {
      observations.push(`Speech rate was low at approximately ${Math.round(wpm)} words per minute.`);
    } else if (wpm > 180) {
      observations.push(`Speech rate was elevated at approximately ${Math.round(wpm)} words per minute.`);
    } else if (wpm > 0) {
      observations.push(`Speech rate was within a typical conversational range at approximately ${Math.round(wpm)} words per minute.`);
    }

    if (freeSpeechResults.sentiment?.label) {
      observations.push(`Free-speech sentiment was summarized as ${freeSpeechResults.sentiment.label.toLowerCase()}.`);
    }
  }

  const behavioralQualitative = behavioralSession?.qualitative;
  if (behavioralQualitative) {
    observations.push(`Expression variability was ${behavioralQualitative.variability}.`);
    observations.push(`Gaze pattern was ${behavioralQualitative.gaze}.`);

    if (behavioralQualitative.movement && behavioralQualitative.movement !== 'still') {
      observations.push(`Observed movement pattern was ${behavioralQualitative.movement}.`);
    }
  }

  if (behavioralSession?.composite?.label && behavioralSession.composite.confidence >= 0.5) {
    observations.push(`Composite behavioral state was summarized as ${behavioralSession.composite.label.toLowerCase()} with limited-to-moderate confidence.`);
  }

  asArray(voiceSymptomResults)
    .filter((result) => Number(result.score || 0) >= 3 || result.safetyFlag)
    .slice(0, 4)
    .forEach((result) => {
      observations.push(
        result.safetyFlag
          ? 'Structured voice screen contained safety-related language and should be reviewed promptly.'
          : `${result.label || result.domain} voice screen suggested ${result.dsmLabel || 'clinically relevant'} severity.`
      );
    });

  if (observations.length === 0) {
    observations.push('No prominent behavioral observation was generated from available inputs.');
  }

  return observations;
}

function qualityLabel(facialSummary, behavioralSession) {
  if (facialSummary.available && facialSummary.quality === 'good' && facialSummary.averageConfidence >= 0.45) {
    return 'Moderate';
  }

  if (facialSummary.available || behavioralSession?.frames > 0 || behavioralSession?.frameCount > 0) {
    return 'Limited';
  }

  return 'Insufficient';
}

function buildFacialEmotionSummary(answers, photoAnalysisResults, behavioralSession) {
  const facialSummary = summarizeFacialSignals(answers, photoAnalysisResults);
  const observations = [];

  if (!facialSummary.available && !behavioralSession) {
    observations.push('Facial/emotion analysis was unavailable or insufficient for reliable inference.');
    observations.push('Clinical interpretation should rely primarily on questionnaire and speech data.');
  } else if (facialSummary.available) {
    observations.push(`Facial analysis incorporated ${facialSummary.sampleCount} sample(s) with ${qualityLabel(facialSummary, behavioralSession).toLowerCase()} confidence.`);

    if (facialSummary.volatility < 0.15) {
      observations.push('Low expression variability was observed across available facial samples.');
    } else if (facialSummary.volatility > 0.45) {
      observations.push('Higher expression variability was observed across available facial samples.');
    }

    if (facialSummary.negativeAffectRatio >= 0.35) {
      observations.push('Negative-affect indicators were present in the facial-signal summary.');
    } else if (facialSummary.neutralRatio >= 0.55) {
      observations.push('Neutral affect predominated in the facial-signal summary.');
    }
  }

  if (behavioralSession?.qualitative?.gaze) {
    observations.push(`Behavioral gaze stability was summarized as ${behavioralSession.qualitative.gaze}.`);
  }

  if (behavioralSession?.qualitative?.variability) {
    observations.push(`Behavioral expression variability was summarized as ${behavioralSession.qualitative.variability}.`);
  }

  if (facialSummary.averageConfidence < 0.35 || facialSummary.quality !== 'good') {
    observations.push('Emotion inference confidence was limited; avoid over-weighting this modality.');
  }

  return {
    available: facialSummary.available || Boolean(behavioralSession),
    confidenceLabel: qualityLabel(facialSummary, behavioralSession),
    sampleCount: facialSummary.sampleCount,
    dominantPattern: facialSummary.available ? facialSummary.dominantEmotion : 'insufficient data',
    observations,
  };
}

function buildRiskNarrative(integratedRisk, symptomSummaries, answers) {
  const presentDomains = symptomSummaries
    .filter((summary) => ['Present', 'Safety flag'].includes(summary.status))
    .map((summary) => summary.label.toLowerCase().replace(' voice screen', ''))
    .slice(0, 3);

  if (integratedRisk.safetyOverride) {
    return 'Integrated screening includes a safety-related indicator. This is not diagnostic, but it warrants prompt clinical safety review.';
  }

  if (integratedRisk.level === 'Low') {
    return 'Integrated screening suggests low overall psychological distress indicators based on the available questionnaire, speech, and facial-signal inputs.';
  }

  if (presentDomains.length > 0) {
    return `Integrated screening suggests ${integratedRisk.level.toLowerCase()} psychological distress indicators primarily associated with ${presentDomains.join(', ')}.`;
  }

  if (yesRatio(answers) >= 0.5) {
    return 'Integrated screening suggests elevated psychological distress indicators based primarily on self-reported symptom endorsement.';
  }

  return `Integrated screening suggests ${integratedRisk.level.toLowerCase()} concern. Findings should be interpreted as screening signals rather than diagnosis.`;
}

function buildClinicianNotes(integratedRisk, facialEmotionSummary, rawReport) {
  const notes = [
    'This report is a screening summary only and is not a diagnosis or a substitute for clinical evaluation.',
    'Findings should be interpreted alongside patient history, mental status examination, validated scales, and clinician judgment.',
  ];

  if (integratedRisk.level !== 'Low' || integratedRisk.safetyOverride) {
    notes.push('Follow-up assessment is recommended because one or more screening signals exceeded low concern thresholds.');
  }

  if (facialEmotionSummary.confidenceLabel !== 'Moderate') {
    notes.push('Facial, emotion, and behavioral observations have limited confidence and should not be used as standalone clinical evidence.');
  }

  if (!rawReport?.aiReport) {
    notes.push('No external generative narrative was included; this report uses local screening summaries where available.');
  }

  return notes;
}

function buildRecommendations(integratedRisk, answers, voiceSymptomResults) {
  const recommendations = [
    'Review findings with a qualified clinician or therapist for contextual assessment.',
    'Consider validated PHQ-9 and GAD-7 administration to corroborate depression and anxiety screening signals.',
  ];

  const hasSleep = [8, 18].some((questionId) => getAnswerById(answers, questionId)?.answer === 'Yes');
  const hasFunctionalImpact = getAnswerById(answers, 15)?.answer === 'Yes';
  const hasLimitedSupport = getAnswerById(answers, 16)?.answer === 'No';
  const hasSafetyFlag = integratedRisk.safetyOverride || asArray(voiceSymptomResults).some((result) => result.safetyFlag);

  if (hasSafetyFlag) {
    recommendations.unshift('Perform a timely safety assessment, including direct evaluation of self-harm or harm-to-others risk.');
  }

  if (integratedRisk.level === 'Elevated' || integratedRisk.level === 'High') {
    recommendations.push('Arrange follow-up clinical evaluation to clarify severity, duration, impairment, and risk factors.');
  }

  if (hasSleep) {
    recommendations.push('Assess sleep pattern, insomnia or hypersomnia, fatigue, and contributing medical or behavioral factors.');
  }

  if (hasFunctionalImpact) {
    recommendations.push('Evaluate occupational, academic, social, and daily living impact in more detail.');
  }

  if (hasLimitedSupport) {
    recommendations.push('Explore social support, crisis contacts, and practical support planning.');
  }

  return Array.from(new Set(recommendations));
}

export function normalizeClinicalReport(rawReport = {}) {
  const generatedAt = new Date().toISOString();
  const answers = asArray(rawReport.answers);
  const photoAnalysisResults = asArray(rawReport.photoAnalysisResults);
  const freeSpeechResults = rawReport.freeSpeechResults || null;
  const voiceSymptomResults = asArray(rawReport.voiceSymptomResults);
  const behavioralSession = rawReport.behavioralSession || null;
  const patientMeta = rawReport.patientMeta || {};
  const uhid = patientMeta.uhid || null;
  const uhidSkipped = Boolean(patientMeta.uhidSkipped || patientMeta.skipped || !uhid);

  const integratedRisk = computeIntegratedRisk({
    voiceSymptomResults,
    freeSpeechResults,
    answers,
    photoAnalysisResults,
  });
  const symptomSummaries = buildSymptomSummaries(answers, voiceSymptomResults);
  const facialEmotionSummary = buildFacialEmotionSummary(answers, photoAnalysisResults, behavioralSession);
  const functionalImpactSummary = buildFunctionalImpactSummary(answers, freeSpeechResults, voiceSymptomResults);
  const behavioralObservations = buildBehavioralObservations(freeSpeechResults, voiceSymptomResults, behavioralSession);
  const questionnaireHighlights = buildQuestionnaireHighlights(answers);
  const narrativeSummary = buildRiskNarrative(integratedRisk, symptomSummaries, answers);

  return {
    reportType: 'clinician',
    title: 'AI Therapist Screening Summary',
    generatedAt,
    metadata: {
      generatedTimestamp: generatedAt,
      sourceTimestamp: rawReport.timestamp || null,
      sessionIdentifier: makeSessionId(rawReport, generatedAt),
      uhid,
      uhidSkipped,
      storage: patientMeta.storage || 'not persisted by this app',
      storageDisclosure: uhidSkipped
        ? 'UHID was skipped or unavailable. Screening data is not persisted by this app and remains session/local export only.'
        : 'UHID was entered for this local report. Screening data is not persisted by this app and remains session/local export only.',
      totalQuestions: rawReport.totalQuestions || questionsData.length,
      answeredQuestions: answers.length,
    },
    integratedRisk: {
      score: integratedRisk.score,
      severityLabel: integratedRisk.level,
      severityText: `${integratedRisk.level} screening concern`,
      safetyOverride: integratedRisk.safetyOverride,
      rationale: integratedRisk.rationale,
      narrativeSummary,
    },
    symptomSummaries,
    behavioralObservations,
    facialEmotionSummary,
    functionalImpactSummary,
    clinicianNotes: buildClinicianNotes(integratedRisk, facialEmotionSummary, rawReport),
    recommendations: buildRecommendations(integratedRisk, answers, voiceSymptomResults),
    questionnaireHighlights,
  };
}

export default normalizeClinicalReport;
