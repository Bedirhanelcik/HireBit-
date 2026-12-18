// GENERATED FILE -- do not edit by hand.
// Produced by `npm run db:types` from the live database schema.
// Regenerate after every migration.


export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "agent_steps": {
                  Row: {
                    "action": string,"agent": string,"ai_run_id": string,"capability": Database["public"]['Enums']["ai_capability"] | null,"created_at": string,"detail": string | null,"duration_ms": number | null,"id": string,"seq": number,"status": Database["public"]['Enums']["agent_step_status"],"tool": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"agent": string,"ai_run_id": string,"capability"?: Database["public"]['Enums']["ai_capability"] | null,"created_at"?: string,"detail"?: string | null,"duration_ms"?: number | null,"id"?: string,"seq": number,"status": Database["public"]['Enums']["agent_step_status"],"tool"?: string | null
                  }
                  Update: {
                    "action"?: string,"agent"?: string,"ai_run_id"?: string,"capability"?: Database["public"]['Enums']["ai_capability"] | null,"created_at"?: string,"detail"?: string | null,"duration_ms"?: number | null,"id"?: string,"seq"?: number,"status"?: Database["public"]['Enums']["agent_step_status"],"tool"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_steps_ai_run_id_fkey"
      columns: ["ai_run_id"]
isOneToOne: false
      referencedRelation: "ai_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_runs": {
                  Row: {
                    "created_at": string,"duration_ms": number | null,"error_code": string | null,"finished_at": string | null,"guest_token": string | null,"id": string,"input_tokens": number | null,"intent": string | null,"llm_call_count": number,"model": string | null,"output_tokens": number | null,"rejected_capabilities": (Database["public"]['Enums']["ai_capability"])[],"request_type": string,"retrieval_count": number,"routing_reason": string | null,"selected_capabilities": (Database["public"]['Enums']["ai_capability"])[],"status": Database["public"]['Enums']["ai_run_status"],"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"duration_ms"?: number | null,"error_code"?: string | null,"finished_at"?: string | null,"guest_token"?: string | null,"id"?: string,"input_tokens"?: number | null,"intent"?: string | null,"llm_call_count"?: number,"model"?: string | null,"output_tokens"?: number | null,"rejected_capabilities"?: (Database["public"]['Enums']["ai_capability"])[],"request_type": string,"retrieval_count"?: number,"routing_reason"?: string | null,"selected_capabilities"?: (Database["public"]['Enums']["ai_capability"])[],"status"?: Database["public"]['Enums']["ai_run_status"],"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"duration_ms"?: number | null,"error_code"?: string | null,"finished_at"?: string | null,"guest_token"?: string | null,"id"?: string,"input_tokens"?: number | null,"intent"?: string | null,"llm_call_count"?: number,"model"?: string | null,"output_tokens"?: number | null,"rejected_capabilities"?: (Database["public"]['Enums']["ai_capability"])[],"request_type"?: string,"retrieval_count"?: number,"routing_reason"?: string | null,"selected_capabilities"?: (Database["public"]['Enums']["ai_capability"])[],"status"?: Database["public"]['Enums']["ai_run_status"],"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_runs_guest_token_fkey"
      columns: ["guest_token"]
isOneToOne: false
      referencedRelation: "guest_sessions"
      referencedColumns: ["token"]
    }
                  ]
                },"application_events": {
                  Row: {
                    "actor_id": string | null,"application_id": string,"created_at": string,"from_status": Database["public"]['Enums']["application_status"] | null,"id": string,"note": string | null,"to_status": Database["public"]['Enums']["application_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"application_id": string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: string,"note"?: string | null,"to_status": Database["public"]['Enums']["application_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"application_id"?: string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: string,"note"?: string | null,"to_status"?: Database["public"]['Enums']["application_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_events_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id"]
    }
                  ]
                },"applications": {
                  Row: {
                    "advisor_comment": string | null,"ats_score": number | null,"breakdown": NonNullable<Json>,"cover_note": string | null,"created_at": string,"id": string,"job_id": string,"match_analysis_id": string | null,"resume_version_id": string | null,"status": Database["public"]['Enums']["application_status"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "advisor_comment"?: string | null,"ats_score"?: number | null,"breakdown"?: NonNullable<Json>,"cover_note"?: string | null,"created_at"?: string,"id"?: string,"job_id": string,"match_analysis_id"?: string | null,"resume_version_id"?: string | null,"status"?: Database["public"]['Enums']["application_status"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "advisor_comment"?: string | null,"ats_score"?: number | null,"breakdown"?: NonNullable<Json>,"cover_note"?: string | null,"created_at"?: string,"id"?: string,"job_id"?: string,"match_analysis_id"?: string | null,"resume_version_id"?: string | null,"status"?: Database["public"]['Enums']["application_status"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "applications_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "applications_match_analysis_id_fkey"
      columns: ["match_analysis_id"]
isOneToOne: false
      referencedRelation: "match_analyses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "applications_resume_version_id_fkey"
      columns: ["resume_version_id"]
isOneToOne: false
      referencedRelation: "resume_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"companies": {
                  Row: {
                    "created_at": string,"data_source": string,"description": string | null,"employee_count": string | null,"founded_year": number | null,"id": string,"industry": string | null,"is_demo": boolean,"linkedin_url": string | null,"location": string | null,"logo_url": string | null,"name": string,"slug": string,"updated_at": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"data_source"?: string,"description"?: string | null,"employee_count"?: string | null,"founded_year"?: number | null,"id"?: string,"industry"?: string | null,"is_demo"?: boolean,"linkedin_url"?: string | null,"location"?: string | null,"logo_url"?: string | null,"name": string,"slug": string,"updated_at"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"data_source"?: string,"description"?: string | null,"employee_count"?: string | null,"founded_year"?: number | null,"id"?: string,"industry"?: string | null,"is_demo"?: boolean,"linkedin_url"?: string | null,"location"?: string | null,"logo_url"?: string | null,"name"?: string,"slug"?: string,"updated_at"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"conversations": {
                  Row: {
                    "created_at": string,"id": string,"job_id": string | null,"resume_id": string | null,"scope": Database["public"]['Enums']["conversation_scope"],"title": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"job_id"?: string | null,"resume_id"?: string | null,"scope"?: Database["public"]['Enums']["conversation_scope"],"title"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"job_id"?: string | null,"resume_id"?: string | null,"scope"?: Database["public"]['Enums']["conversation_scope"],"title"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_resume_id_fkey"
      columns: ["resume_id"]
isOneToOne: false
      referencedRelation: "resumes"
      referencedColumns: ["id"]
    }
                  ]
                },"document_chunks": {
                  Row: {
                    "chunk_index": number,"content": string,"created_at": string,"document_id": string,"embedding": string | null,"fts": unknown,"id": string,"page_number": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_index": number,"content": string,"created_at"?: string,"document_id": string,"embedding"?: string | null,"fts"?: unknown,"id"?: string,"page_number"?: number | null
                  }
                  Update: {
                    "chunk_index"?: number,"content"?: string,"created_at"?: string,"document_id"?: string,"embedding"?: string | null,"fts"?: unknown,"id"?: string,"page_number"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_chunks_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "chunk_count": number,"created_at": string,"guest_token": string | null,"id": string,"is_demo": boolean,"kind": Database["public"]['Enums']["document_kind"],"language": string,"owner_user_id": string | null,"resume_version_id": string | null,"source_file": string | null,"storage_path": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_count"?: number,"created_at"?: string,"guest_token"?: string | null,"id"?: string,"is_demo"?: boolean,"kind": Database["public"]['Enums']["document_kind"],"language"?: string,"owner_user_id"?: string | null,"resume_version_id"?: string | null,"source_file"?: string | null,"storage_path"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "chunk_count"?: number,"created_at"?: string,"guest_token"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: Database["public"]['Enums']["document_kind"],"language"?: string,"owner_user_id"?: string | null,"resume_version_id"?: string | null,"source_file"?: string | null,"storage_path"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_guest_token_fkey"
      columns: ["guest_token"]
isOneToOne: false
      referencedRelation: "guest_sessions"
      referencedColumns: ["token"]
    },{
      foreignKeyName: "documents_resume_version_id_fkey"
      columns: ["resume_version_id"]
isOneToOne: false
      referencedRelation: "resume_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"employer_members": {
                  Row: {
                    "company_id": string,"created_at": string,"role": Database["public"]['Enums']["company_member_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"role"?: Database["public"]['Enums']["company_member_role"],"user_id": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"role"?: Database["public"]['Enums']["company_member_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "employer_members_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "comment": string | null,"created_at": string,"id": string,"rating": number,"target_id": string,"target_type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string | null,"created_at"?: string,"id"?: string,"rating": number,"target_id": string,"target_type": string,"user_id": string
                  }
                  Update: {
                    "comment"?: string | null,"created_at"?: string,"id"?: string,"rating"?: number,"target_id"?: string,"target_type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"guest_sessions": {
                  Row: {
                    "actions_used": NonNullable<Json>,"claimed_at": string | null,"claimed_by_user_id": string | null,"created_at": string,"expires_at": string,"last_seen_at": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actions_used"?: NonNullable<Json>,"claimed_at"?: string | null,"claimed_by_user_id"?: string | null,"created_at"?: string,"expires_at"?: string,"last_seen_at"?: string,"token"?: string
                  }
                  Update: {
                    "actions_used"?: NonNullable<Json>,"claimed_at"?: string | null,"claimed_by_user_id"?: string | null,"created_at"?: string,"expires_at"?: string,"last_seen_at"?: string,"token"?: string
                  }
                  Relationships: [
                    
                  ]
                },"job_skills": {
                  Row: {
                    "created_at": string,"evidence": string | null,"job_id": string,"requirement": Database["public"]['Enums']["skill_requirement"],"skill_id": string,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"evidence"?: string | null,"job_id": string,"requirement"?: Database["public"]['Enums']["skill_requirement"],"skill_id": string,"weight"?: number
                  }
                  Update: {
                    "created_at"?: string,"evidence"?: string | null,"job_id"?: string,"requirement"?: Database["public"]['Enums']["skill_requirement"],"skill_id"?: string,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_skills_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "job_skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "skills"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "analyzed_at": string | null,"closed_at": string | null,"company_id": string,"created_at": string,"created_by": string | null,"description": string,"employment_type": Database["public"]['Enums']["employment_type"] | null,"id": string,"is_demo": boolean,"location": string | null,"published_at": string | null,"requirements": string | null,"responsibilities": string | null,"salary_currency": string | null,"salary_max": number | null,"salary_min": number | null,"salary_period": string | null,"search_vector": unknown,"seniority": Database["public"]['Enums']["seniority_level"] | null,"status": Database["public"]['Enums']["job_status"],"structured": NonNullable<Json>,"title": string,"updated_at": string,"work_mode": Database["public"]['Enums']["work_mode"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "analyzed_at"?: string | null,"closed_at"?: string | null,"company_id": string,"created_at"?: string,"created_by"?: string | null,"description": string,"employment_type"?: Database["public"]['Enums']["employment_type"] | null,"id"?: string,"is_demo"?: boolean,"location"?: string | null,"published_at"?: string | null,"requirements"?: string | null,"responsibilities"?: string | null,"salary_currency"?: string | null,"salary_max"?: number | null,"salary_min"?: number | null,"salary_period"?: string | null,"search_vector"?: never,"seniority"?: Database["public"]['Enums']["seniority_level"] | null,"status"?: Database["public"]['Enums']["job_status"],"structured"?: NonNullable<Json>,"title": string,"updated_at"?: string,"work_mode"?: Database["public"]['Enums']["work_mode"] | null
                  }
                  Update: {
                    "analyzed_at"?: string | null,"closed_at"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"description"?: string,"employment_type"?: Database["public"]['Enums']["employment_type"] | null,"id"?: string,"is_demo"?: boolean,"location"?: string | null,"published_at"?: string | null,"requirements"?: string | null,"responsibilities"?: string | null,"salary_currency"?: string | null,"salary_max"?: number | null,"salary_min"?: number | null,"salary_period"?: string | null,"search_vector"?: never,"seniority"?: Database["public"]['Enums']["seniority_level"] | null,"status"?: Database["public"]['Enums']["job_status"],"structured"?: NonNullable<Json>,"title"?: string,"updated_at"?: string,"work_mode"?: Database["public"]['Enums']["work_mode"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"match_analyses": {
                  Row: {
                    "ai_run_id": string | null,"created_at": string,"factors": NonNullable<Json>,"id": string,"job_id": string,"matched_skills": NonNullable<Json>,"missing_skills": NonNullable<Json>,"overall_score": number,"partial_matches": NonNullable<Json>,"rationale": string | null,"resume_version_id": string,"scoring_version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_run_id"?: string | null,"created_at"?: string,"factors": NonNullable<Json>,"id"?: string,"job_id": string,"matched_skills"?: NonNullable<Json>,"missing_skills"?: NonNullable<Json>,"overall_score": number,"partial_matches"?: NonNullable<Json>,"rationale"?: string | null,"resume_version_id": string,"scoring_version": string
                  }
                  Update: {
                    "ai_run_id"?: string | null,"created_at"?: string,"factors"?: NonNullable<Json>,"id"?: string,"job_id"?: string,"matched_skills"?: NonNullable<Json>,"missing_skills"?: NonNullable<Json>,"overall_score"?: number,"partial_matches"?: NonNullable<Json>,"rationale"?: string | null,"resume_version_id"?: string,"scoring_version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_analyses_ai_run_fk"
      columns: ["ai_run_id"]
isOneToOne: false
      referencedRelation: "ai_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_analyses_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_analyses_resume_version_id_fkey"
      columns: ["resume_version_id"]
isOneToOne: false
      referencedRelation: "resume_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "ai_run_id": string | null,"citations": NonNullable<Json>,"content": string,"conversation_id": string,"created_at": string,"id": string,"role": Database["public"]['Enums']["message_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_run_id"?: string | null,"citations"?: NonNullable<Json>,"content": string,"conversation_id": string,"created_at"?: string,"id"?: string,"role": Database["public"]['Enums']["message_role"]
                  }
                  Update: {
                    "ai_run_id"?: string | null,"citations"?: NonNullable<Json>,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["message_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_ai_run_id_fkey"
      columns: ["ai_run_id"]
isOneToOne: false
      referencedRelation: "ai_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    }
                  ]
                },"ops_reports": {
                  Row: {
                    "created_at": string,"finding_count": number,"id": string,"report": NonNullable<Json>,"state": string,"window_hours": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"finding_count"?: number,"id"?: string,"report": NonNullable<Json>,"state": string,"window_hours": number
                  }
                  Update: {
                    "created_at"?: string,"finding_count"?: number,"id"?: string,"report"?: NonNullable<Json>,"state"?: string,"window_hours"?: number
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"bio": string | null,"city": string | null,"consent_at": string | null,"created_at": string,"display_name": string | null,"email": string | null,"first_name": string | null,"github_url": string | null,"headline": string | null,"id": string,"last_name": string | null,"last_seen_at": string,"linkedin_url": string | null,"location": string | null,"onboarded_at": string | null,"phone": string | null,"role": Database["public"]['Enums']["user_role"],"updated_at": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"bio"?: string | null,"city"?: string | null,"consent_at"?: string | null,"created_at"?: string,"display_name"?: string | null,"email"?: string | null,"first_name"?: string | null,"github_url"?: string | null,"headline"?: string | null,"id": string,"last_name"?: string | null,"last_seen_at"?: string,"linkedin_url"?: string | null,"location"?: string | null,"onboarded_at"?: string | null,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "avatar_url"?: string | null,"bio"?: string | null,"city"?: string | null,"consent_at"?: string | null,"created_at"?: string,"display_name"?: string | null,"email"?: string | null,"first_name"?: string | null,"github_url"?: string | null,"headline"?: string | null,"id"?: string,"last_name"?: string | null,"last_seen_at"?: string,"linkedin_url"?: string | null,"location"?: string | null,"onboarded_at"?: string | null,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"prompt_versions": {
                  Row: {
                    "agent": string,"content": string,"created_at": string,"eval_metrics": NonNullable<Json>,"is_active": boolean,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": string,"content": string,"created_at"?: string,"eval_metrics"?: NonNullable<Json>,"is_active"?: boolean,"version": string
                  }
                  Update: {
                    "agent"?: string,"content"?: string,"created_at"?: string,"eval_metrics"?: NonNullable<Json>,"is_active"?: boolean,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"resume_analyses": {
                  Row: {
                    "ai_run_id": string | null,"ats_score": number,"created_at": string,"factors": NonNullable<Json>,"id": string,"job_id": string | null,"missing_keywords": NonNullable<Json>,"recommendations": NonNullable<Json>,"resume_version_id": string,"scoring_version": string,"strengths": NonNullable<Json>,"weaknesses": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_run_id"?: string | null,"ats_score": number,"created_at"?: string,"factors": NonNullable<Json>,"id"?: string,"job_id"?: string | null,"missing_keywords"?: NonNullable<Json>,"recommendations"?: NonNullable<Json>,"resume_version_id": string,"scoring_version": string,"strengths"?: NonNullable<Json>,"weaknesses"?: NonNullable<Json>
                  }
                  Update: {
                    "ai_run_id"?: string | null,"ats_score"?: number,"created_at"?: string,"factors"?: NonNullable<Json>,"id"?: string,"job_id"?: string | null,"missing_keywords"?: NonNullable<Json>,"recommendations"?: NonNullable<Json>,"resume_version_id"?: string,"scoring_version"?: string,"strengths"?: NonNullable<Json>,"weaknesses"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "resume_analyses_ai_run_fk"
      columns: ["ai_run_id"]
isOneToOne: false
      referencedRelation: "ai_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resume_analyses_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resume_analyses_resume_version_id_fkey"
      columns: ["resume_version_id"]
isOneToOne: false
      referencedRelation: "resume_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"resume_skills": {
                  Row: {
                    "created_at": string,"evidence": string | null,"proficiency": Database["public"]['Enums']["proficiency"] | null,"resume_version_id": string,"skill_id": string,"years_experience": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"evidence"?: string | null,"proficiency"?: Database["public"]['Enums']["proficiency"] | null,"resume_version_id": string,"skill_id": string,"years_experience"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"evidence"?: string | null,"proficiency"?: Database["public"]['Enums']["proficiency"] | null,"resume_version_id"?: string,"skill_id"?: string,"years_experience"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "resume_skills_resume_version_id_fkey"
      columns: ["resume_version_id"]
isOneToOne: false
      referencedRelation: "resume_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resume_skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "skills"
      referencedColumns: ["id"]
    }
                  ]
                },"resume_versions": {
                  Row: {
                    "created_at": string,"extracted_text": string,"id": string,"label": string | null,"origin": Database["public"]['Enums']["resume_version_origin"],"page_count": number | null,"parent_version_id": string | null,"resume_id": string,"structured": NonNullable<Json>,"target_job_id": string | null,"version_no": number,"word_count": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"extracted_text"?: string,"id"?: string,"label"?: string | null,"origin": Database["public"]['Enums']["resume_version_origin"],"page_count"?: number | null,"parent_version_id"?: string | null,"resume_id": string,"structured"?: NonNullable<Json>,"target_job_id"?: string | null,"version_no": number,"word_count"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"extracted_text"?: string,"id"?: string,"label"?: string | null,"origin"?: Database["public"]['Enums']["resume_version_origin"],"page_count"?: number | null,"parent_version_id"?: string | null,"resume_id"?: string,"structured"?: NonNullable<Json>,"target_job_id"?: string | null,"version_no"?: number,"word_count"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "resume_versions_parent_version_id_fkey"
      columns: ["parent_version_id"]
isOneToOne: false
      referencedRelation: "resume_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resume_versions_resume_id_fkey"
      columns: ["resume_id"]
isOneToOne: false
      referencedRelation: "resumes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resume_versions_target_job_id_fkey"
      columns: ["target_job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"resumes": {
                  Row: {
                    "created_at": string,"current_version_id": string | null,"guest_token": string | null,"id": string,"is_archived": boolean,"source": string,"source_file_name": string | null,"storage_path": string | null,"title": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"current_version_id"?: string | null,"guest_token"?: string | null,"id"?: string,"is_archived"?: boolean,"source"?: string,"source_file_name"?: string | null,"storage_path"?: string | null,"title"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"current_version_id"?: string | null,"guest_token"?: string | null,"id"?: string,"is_archived"?: boolean,"source"?: string,"source_file_name"?: string | null,"storage_path"?: string | null,"title"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "resumes_current_version_fk"
      columns: ["current_version_id"]
isOneToOne: false
      referencedRelation: "resume_versions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resumes_guest_token_fkey"
      columns: ["guest_token"]
isOneToOne: false
      referencedRelation: "guest_sessions"
      referencedColumns: ["token"]
    }
                  ]
                },"run_quality": {
                  Row: {
                    "ai_run_id": string,"created_at": string,"failed_agents": NonNullable<Json>,"quality": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_run_id": string,"created_at"?: string,"failed_agents"?: NonNullable<Json>,"quality"?: NonNullable<Json>
                  }
                  Update: {
                    "ai_run_id"?: string,"created_at"?: string,"failed_agents"?: NonNullable<Json>,"quality"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "run_quality_ai_run_id_fkey"
      columns: ["ai_run_id"]
isOneToOne: true
      referencedRelation: "ai_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_jobs": {
                  Row: {
                    "created_at": string,"job_id": string,"note": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"job_id": string,"note"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"job_id"?: string,"note"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_jobs_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"skills": {
                  Row: {
                    "aliases": (string)[],"category": string | null,"created_at": string,"id": string,"name": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aliases"?: (string)[],"category"?: string | null,"created_at"?: string,"id"?: string,"name": string,"slug": string
                  }
                  Update: {
                    "aliases"?: (string)[],"category"?: string | null,"created_at"?: string,"id"?: string,"name"?: string,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "create_company_with_owner":
{ Args: { "p_description"?: string,"p_employee_count"?: string,"p_industry"?: string,"p_linkedin_url"?: string,"p_location"?: string,"p_logo_url"?: string,"p_name": string,"p_slug": string,"p_website_url"?: string }; Returns: {
              "created_at": string,
"data_source": string,
"description": string | null,
"employee_count": string | null,
"founded_year": number | null,
"id": string,
"industry": string | null,
"is_demo": boolean,
"linkedin_url": string | null,
"location": string | null,
"logo_url": string | null,
"name": string,
"slug": string,
"updated_at": string,
"website_url": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "companies"
        isOneToOne: true
        isSetofReturn: false
      } },
"employer_may_read_resume_version":
{ Args: { "target_version_id": string }; Returns: boolean
                           },
"is_company_admin":
{ Args: { "target_company_id": string }; Returns: boolean
                           },
"is_company_member":
{ Args: { "target_company_id": string }; Returns: boolean
                           },
"owns_resume_version":
{ Args: { "target_version_id": string }; Returns: boolean
                           },
"search_chunks_keyword":
{ Args: { "p_document_ids"?: (string)[],"p_guest_token"?: string,"p_kinds"?: (Database["public"]['Enums']["document_kind"])[],"p_match_count"?: number,"p_owner_user_id"?: string,"p_query": string }; Returns: {
              "chunk_id": string,"score": number
            }[]
                           },
"search_chunks_vector":
{ Args: { "p_document_ids"?: (string)[],"p_guest_token"?: string,"p_kinds"?: (Database["public"]['Enums']["document_kind"])[],"p_match_count"?: number,"p_owner_user_id"?: string,"p_query_embedding": string }; Returns: {
              "chunk_id": string,"score": number
            }[]
                           }
          }
          Enums: {
            "agent_step_status": "ok"|"empty"|"failed"|"skipped","ai_capability": "resume_analysis"|"job_analysis"|"skill_matching"|"rag_search"|"document_search"|"job_search"|"company_analysis"|"career_recommendation"|"application_analysis"|"resume_optimization"|"competency_interview"|"resume_creation","ai_run_status": "running"|"succeeded"|"failed"|"rejected","application_status": "applied"|"reviewing"|"shortlisted"|"interview"|"offer"|"rejected"|"withdrawn","company_member_role": "owner"|"admin"|"recruiter","conversation_scope": "general"|"job"|"resume","document_kind": "knowledge"|"user_upload"|"resume_source","employment_type": "full_time"|"part_time"|"contract"|"internship"|"temporary","job_status": "draft"|"published"|"closed","message_role": "user"|"assistant","proficiency": "exposure"|"working"|"proficient"|"expert","resume_version_origin": "upload"|"manual_edit"|"optimization"|"tailored"|"created","seniority_level": "intern"|"junior"|"mid"|"senior"|"lead"|"principal"|"director","skill_requirement": "required"|"preferred","user_role": "candidate"|"employer","work_mode": "onsite"|"hybrid"|"remote"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "agent_step_status": ["ok", "empty", "failed", "skipped"],"ai_capability": ["resume_analysis", "job_analysis", "skill_matching", "rag_search", "document_search", "job_search", "company_analysis", "career_recommendation", "application_analysis", "resume_optimization", "competency_interview", "resume_creation"],"ai_run_status": ["running", "succeeded", "failed", "rejected"],"application_status": ["applied", "reviewing", "shortlisted", "interview", "offer", "rejected", "withdrawn"],"company_member_role": ["owner", "admin", "recruiter"],"conversation_scope": ["general", "job", "resume"],"document_kind": ["knowledge", "user_upload", "resume_source"],"employment_type": ["full_time", "part_time", "contract", "internship", "temporary"],"job_status": ["draft", "published", "closed"],"message_role": ["user", "assistant"],"proficiency": ["exposure", "working", "proficient", "expert"],"resume_version_origin": ["upload", "manual_edit", "optimization", "tailored", "created"],"seniority_level": ["intern", "junior", "mid", "senior", "lead", "principal", "director"],"skill_requirement": ["required", "preferred"],"user_role": ["candidate", "employer"],"work_mode": ["onsite", "hybrid", "remote"]
          }
        }
} as const
