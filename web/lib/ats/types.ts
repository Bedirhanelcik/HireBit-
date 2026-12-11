/** The shapes /v1/run returns for the simulation, as far as the site reads them. */

export interface Factor {
  key: string;
  label: string;
  weight: number;
  raw_score: number;
  weighted_points: number;
  detail: string;
}

export type SkillStatus = "matched" | "missing" | "related" | string;

export interface SkillMatch {
  skill: string;
  required: boolean;
  status: SkillStatus;
  matched_by: string | null;
  resume_term: string | null;
  similarity: number | null;
}

export interface MatchScore {
  score: number;
  scoring_version: string;
  factors: Factor[];
  skills: SkillMatch[];
  penalty: number;
  stuffed_terms: string[];
  not_stated: string[];
}

export interface Company {
  slug: string;
  name: string;
  description: string;
  industry: string;
  employee_count: string;
  founded_year: number | null;
  location: string;
}

export interface StructuredJob {
  title: string;
  company: string | null;
  summary: string | null;
  required_skills: string[];
  preferred_skills: string[];
  responsibilities: string[];
  min_years_experience: number | null;
  education_level: string | null;
  education_fields: string[];
  location: string | null;
  employment_type: string | null;
}

export interface RankedJob {
  id: string;
  description: string;
  seniority: string | null;
  work_mode: string | null;
  company: Company;
  structured: StructuredJob;
  match: MatchScore;
}

export interface ResumeContact {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
}

export interface StructuredResume {
  contact: ResumeContact;
  summary: string | null;
  experience: { title: string | null; company: string | null; bullets: string[] }[];
  education: { institution: string | null; degree: string | null }[];
  projects: { name: string | null; bullets: string[] }[];
  skills: { name: string }[];
  [key: string]: unknown;
}

export interface ResumeAnalysis {
  is_resume: boolean;
  structured: StructuredResume;
  ats: { score: number; factors: Factor[] };
  text: string | null;
  page_count: number | null;
}

/** What the site keeps of a matched resume while the simulation runs. */
export interface AnalyzedResume {
  fileName: string | null;
  /** Set when the resume came from the saved list. */
  resumeId: string | null;
  versionId: string | null;
  structured: StructuredResume;
  text: string | null;
  pageCount: number | null;
  quality: number;
}

export interface ApplicationSummary {
  id: string;
  jobId: string;
  title: string;
  company: string;
  score: number | null;
  createdAt: string;
  advisorComment: string | null;
  breakdown: ApplicationBreakdown;
}

/** Stored in applications.breakdown: skills and factors, never resume text. */
export interface ApplicationBreakdown {
  matched?: string[];
  missing?: string[];
  factors?: { key: string; points: number; weight: number }[];
}

export interface SavedResume {
  id: string;
  title: string;
  createdAt: string;
  versionId: string | null;
  source?: "created" | "uploaded" | "tailored";
}
