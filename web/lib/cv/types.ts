/** What the Writer, Critic and Interview agents return (see ai-service contracts). */

export interface SourcedLine {
  text: string;
  source_ids: string[];
}

export interface DraftResume {
  headline: SourcedLine | null;
  summary: SourcedLine | null;
  experience: {
    title: string | null;
    company: string | null;
    start_date: string | null;
    end_date: string | null;
    bullets: SourcedLine[];
  }[];
  education: {
    institution: string | null;
    degree: string | null;
    field_of_study: string | null;
    start_date: string | null;
    end_date: string | null;
  }[];
  projects: { name: string | null; bullets: SourcedLine[] }[];
  skills: { name: string }[];
  certifications: SourcedLine[];
  languages: SourcedLine[];
  changes: string[];
}

export interface Contact {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  linkedin_url?: string | null;
  github_url?: string | null;
  /** A square JPEG data URL. Browser only: see lib/cv/photo.ts. */
  photo?: string | null;
}

export interface CriticIssue {
  path: string;
  text: string;
  reason: string;
  found_by: "code" | "model";
}

export interface WrittenResume {
  contact: Contact;
  resume: DraftResume;
  rounds: number;
  removed: CriticIssue[];
  missing_skills: string[];
  quality_before: number | null;
  quality_after: number | null;
  writing_before?: number | null;
  writing_after?: number | null;
  match_before: number | null;
  match_after: number | null;
}

export type CompetencyKey = "communication" | "teamwork" | "problem_solving" | "leadership" | "adaptability";

export interface InterviewQuestion {
  text: string;
  kind: "fact" | "scenario";
  options: string[];
}

export interface InterviewAnswer {
  question: string;
  answer: string;
  kind: "fact" | "scenario";
}

export interface InterviewResult {
  proposed_competencies: { competency: CompetencyKey; evidence: string }[];
  next_questions: InterviewQuestion[];
  complete: boolean;
  notice: string;
}

export type ResumeSource = "created" | "uploaded" | "tailored";
