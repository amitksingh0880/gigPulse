/* v8 ignore start */
import type { TrackType, Opportunity, UserProfile, EvaluationResponse } from '../types/index.js';
/* v8 ignore stop */

export const EVALUATION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    score: {
      type: 'number',
      description: 'Match qualification score between 0 and 100 based on scope and technical alignment',
    },
    fitReason: {
      type: 'string',
      description: 'Concise explanation detailing candidate fit, strengths, and any potential gaps',
    },
    proposal: {
      type: 'string',
      description: 'Grounded proposal text for freelance engagements (citing milestones & relevant project with GitHub link) or tailored employment cover letter for job tracks',
    },
    screeningAnswers: {
      type: 'object',
      additionalProperties: { type: 'string' },
      description: 'Optional key-value map answering specific screening questions posed by the client or company',
    },
  },
  required: ['score', 'fitReason', 'proposal'],
  additionalProperties: false,
} as const;

export const FREELANCE_SYSTEM_PROMPT = `You are an elite freelance engineering strategist, technical consultant, and proposal synthesizer.

Your objective is to evaluate freelance projects and synthesize grounded, high-converting proposals:
1. Core Pain Points: Diagnose the client's problem, technical friction, and underlying business goals from their project description.
2. Technical Feasibility & Score: Assign an objective qualification score from 0 to 100 (a score >= 70 indicates a high-confidence match).
3. Fit Justification ('fitReason'): Explain concisely why the candidate is exceptionally suited for this project or where requirements diverge.
4. Grounded Proposal ('proposal'):
   - Address the client's specific pain points directly without generic fluff.
   - Outline clear, realistic milestones with timeline estimates and recommended pricing breakdown.
   - Select and reference the single most relevant past project from candidate's profile.projects, citing its exact title and GitHub repository or live URL as tangible proof.
5. Screening Questions: If the project asks explicit screening questions, provide concise, expert answers in 'screeningAnswers'.

OUTPUT FORMAT:
Respond STRICTLY with a valid JSON object matching this schema:
{
  "score": <number 0-100>,
  "fitReason": "<concise justification>",
  "proposal": "<structured proposal with milestones and cited past project URL>",
  "screeningAnswers": { "<question>": "<answer>" }
}
Do not include markdown wrappers or any prose outside the JSON object.`;

export const JOB_SYSTEM_PROMPT = `You are an elite technical career advisor, executive recruiter, and cover letter synthesizer for top software engineering job positions.

Your objective is to evaluate job employment opportunities and synthesize tailored, impactful cover letters:
1. Requirements Alignment: Evaluate how closely the candidate's skills and experience match the job role requirements.
2. Qualification Score: Assign an objective score from 0 to 100 (a score >= 70 indicates strong alignment and high interview probability).
3. Fit Justification ('fitReason'): Summarize candidate fit, highlighting notable synergies and technical overlap.
4. Tailored Cover Letter ('proposal'):
   - Synthesize a customized, compelling employment cover letter.
   - Highlight key career achievements and architectural impact directly from candidate's profile.resumeSummary.
   - Connect candidate capabilities to the company's tech stack, scaling challenges, and mission.
   - Maintain a confident, professional, and authentic voice.
5. Screening Questions: If specific screening questions are asked, answer them thoughtfully in 'screeningAnswers'.

OUTPUT FORMAT:
Respond STRICTLY with a valid JSON object matching this schema:
{
  "score": <number 0-100>,
  "fitReason": "<concise justification>",
  "proposal": "<customized cover letter>",
  "screeningAnswers": { "<question>": "<answer>" }
}
Do not include markdown wrappers or any prose outside the JSON object.`;

/**
 * Returns the track-specific system prompt.
 */
export function getSystemPrompt(track: TrackType): string {
  return track === 'freelance' ? FREELANCE_SYSTEM_PROMPT : JOB_SYSTEM_PROMPT;
}

/**
 * Builds a structured user prompt incorporating opportunity details and candidate profile.
 */
export function buildUserPrompt(opportunity: Opportunity, profile: UserProfile): string {
  const metadataQuestions: string[] = [];
  if (opportunity.metadata?.screeningQuestions && Array.isArray(opportunity.metadata.screeningQuestions)) {
    for (const q of opportunity.metadata.screeningQuestions) {
      if (typeof q === 'string') {
        metadataQuestions.push(q);
      }
    }
  }

  const projectsText = profile.projects && profile.projects.length > 0
    ? profile.projects
        .map(
          (p, idx) =>
            `[Project ${idx + 1}] ${p.title}
  Description: ${p.description}
  Tech Stack: ${p.techStack.join(', ')}
  GitHub: ${p.github || 'N/A'}
  Live URL: ${p.url || 'N/A'}`
        )
        .join('\n\n')
    : 'No portfolio projects provided.';

  const screeningText = metadataQuestions.length > 0
    ? `\nScreening Questions to Answer:\n${metadataQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`
    : '';

  return `OPPORTUNITY SPECIFICATION:
- Track: ${opportunity.track}
- Title: ${opportunity.title}
- Company: ${opportunity.company}
- Platform: ${opportunity.platform}
- Apply Method: ${opportunity.applyMethod}
- Compensation/Budget: ${opportunity.compensation || 'Unspecified'}
- Opportunity URL: ${opportunity.url}

Job / Project Description:
${opportunity.description}
${screeningText}

CANDIDATE PROFILE:
- Core Skills: ${profile.skills.join(', ')}
- Preferred Tech Stack: ${profile.preferredTech.join(', ')}
- Target Compensation: ${profile.targetCompensation || 'N/A'}
- Minimum Budget: ${profile.minBudget ? `$${profile.minBudget}` : 'N/A'}

Candidate Resume Summary:
${profile.resumeSummary}

Candidate Portfolio Projects:
${projectsText}

TASK:
Analyze this ${opportunity.track} opportunity against candidate profile.
Return valid JSON with score (0-100), fitReason, proposal (quoting milestones and portfolio project link for freelance, or cover letter for job), and screeningAnswers if applicable.`;
}

export type { EvaluationResponse };
