-- ============================================================================
-- 0009_seed_skills
--
-- The canonical skill taxonomy. Reference data rather than demo data, so it
-- ships as a migration: the Resume Agent and Job Agent both resolve free text
-- against this table, and matching is only meaningful when both sides resolve
-- to the same rows.
--
-- `aliases` carries the surface forms that should collapse onto one skill.
-- Without it "JS", "Javascript" and "ECMAScript" are three unrelated strings
-- and a resume that says one never matches a posting that says another.
--
-- The list is intentionally finite and curated. When an agent meets a skill
-- that is not here it is recorded as an unresolved term rather than silently
-- invented, so the taxonomy grows by review instead of by drift.
-- ============================================================================

insert into public.skills (slug, name, category, aliases) values
  -- Languages
  ('javascript', 'JavaScript', 'language', array['js','ecmascript','java script']),
  ('typescript', 'TypeScript', 'language', array['ts']),
  ('python', 'Python', 'language', array['py','python3']),
  ('java', 'Java', 'language', array['java se','core java']),
  ('csharp', 'C#', 'language', array['c sharp','c-sharp','dotnet c#']),
  ('cpp', 'C++', 'language', array['cplusplus','c plus plus']),
  ('c', 'C', 'language', array[]::text[]),
  ('go', 'Go', 'language', array['golang']),
  ('rust', 'Rust', 'language', array[]::text[]),
  ('php', 'PHP', 'language', array[]::text[]),
  ('ruby', 'Ruby', 'language', array[]::text[]),
  ('kotlin', 'Kotlin', 'language', array[]::text[]),
  ('swift', 'Swift', 'language', array[]::text[]),
  ('scala', 'Scala', 'language', array[]::text[]),
  ('r', 'R', 'language', array[]::text[]),
  ('sql', 'SQL', 'language', array['structured query language']),
  ('bash', 'Bash', 'language', array['shell','shell scripting','zsh']),
  ('html', 'HTML', 'language', array['html5']),
  ('css', 'CSS', 'language', array['css3']),

  -- Frontend
  ('react', 'React', 'framework', array['react.js','reactjs']),
  ('nextjs', 'Next.js', 'framework', array['next','next js','nextjs']),
  ('vue', 'Vue.js', 'framework', array['vue','vuejs','vue 3']),
  ('angular', 'Angular', 'framework', array['angular 2+','angularjs']),
  ('svelte', 'Svelte', 'framework', array['sveltekit']),
  ('tailwind', 'Tailwind CSS', 'framework', array['tailwindcss','tailwind']),
  ('redux', 'Redux', 'framework', array['redux toolkit','rtk']),
  ('react-native', 'React Native', 'framework', array['rn']),
  ('webpack', 'Webpack', 'tooling', array[]::text[]),
  ('vite', 'Vite', 'tooling', array[]::text[]),
  ('accessibility', 'Web Accessibility', 'practice', array['a11y','wcag','aria']),
  ('responsive-design', 'Responsive Design', 'practice', array['mobile first','adaptive design']),

  -- Backend
  ('nodejs', 'Node.js', 'framework', array['node','node js']),
  ('express', 'Express.js', 'framework', array['express','expressjs']),
  ('nestjs', 'NestJS', 'framework', array['nest']),
  ('django', 'Django', 'framework', array[]::text[]),
  ('flask', 'Flask', 'framework', array[]::text[]),
  ('fastapi', 'FastAPI', 'framework', array['fast api']),
  ('spring-boot', 'Spring Boot', 'framework', array['spring','springboot']),
  ('dotnet', '.NET', 'framework', array['dotnet core','.net core','asp.net','aspnet']),
  ('laravel', 'Laravel', 'framework', array[]::text[]),
  ('rails', 'Ruby on Rails', 'framework', array['rails','ror']),
  ('graphql', 'GraphQL', 'framework', array['apollo','gql']),
  ('rest-api', 'REST APIs', 'practice', array['rest','restful','restful api','http api']),
  ('grpc', 'gRPC', 'framework', array[]::text[]),
  ('websockets', 'WebSockets', 'practice', array['websocket','socket.io']),
  ('microservices', 'Microservices', 'practice', array['micro services','service oriented architecture','soa']),

  -- Data stores
  ('postgresql', 'PostgreSQL', 'database', array['postgres','psql','pg']),
  ('mysql', 'MySQL', 'database', array['mariadb']),
  ('mongodb', 'MongoDB', 'database', array['mongo']),
  ('redis', 'Redis', 'database', array[]::text[]),
  ('elasticsearch', 'Elasticsearch', 'database', array['elastic','opensearch']),
  ('sqlite', 'SQLite', 'database', array[]::text[]),
  ('dynamodb', 'DynamoDB', 'database', array[]::text[]),
  ('supabase', 'Supabase', 'database', array[]::text[]),
  ('firebase', 'Firebase', 'database', array['firestore']),
  ('pgvector', 'pgvector', 'database', array['vector database','vector store']),

  -- Cloud and infrastructure
  ('aws', 'AWS', 'cloud', array['amazon web services','ec2','s3','lambda']),
  ('azure', 'Microsoft Azure', 'cloud', array['azure']),
  ('gcp', 'Google Cloud Platform', 'cloud', array['google cloud','gcp']),
  ('docker', 'Docker', 'devops', array['containers','containerisation','containerization']),
  ('kubernetes', 'Kubernetes', 'devops', array['k8s','eks','aks','gke']),
  ('terraform', 'Terraform', 'devops', array['infrastructure as code','iac']),
  ('ci-cd', 'CI/CD', 'devops', array['continuous integration','continuous delivery','continuous deployment']),
  ('github-actions', 'GitHub Actions', 'devops', array['gh actions']),
  ('jenkins', 'Jenkins', 'devops', array[]::text[]),
  ('nginx', 'Nginx', 'devops', array[]::text[]),
  ('linux', 'Linux', 'devops', array['unix','ubuntu','debian']),
  ('observability', 'Observability', 'devops', array['monitoring','logging','tracing','prometheus','grafana','datadog']),
  ('vercel', 'Vercel', 'cloud', array[]::text[]),

  -- Data and ML
  ('pandas', 'pandas', 'data', array[]::text[]),
  ('numpy', 'NumPy', 'data', array[]::text[]),
  ('scikit-learn', 'scikit-learn', 'data', array['sklearn']),
  ('pytorch', 'PyTorch', 'data', array['torch']),
  ('tensorflow', 'TensorFlow', 'data', array['tf','keras']),
  ('spark', 'Apache Spark', 'data', array['pyspark','spark']),
  ('airflow', 'Apache Airflow', 'data', array['airflow']),
  ('dbt', 'dbt', 'data', array['data build tool']),
  ('snowflake', 'Snowflake', 'data', array[]::text[]),
  ('bigquery', 'BigQuery', 'data', array[]::text[]),
  ('tableau', 'Tableau', 'data', array[]::text[]),
  ('power-bi', 'Power BI', 'data', array['powerbi']),
  ('etl', 'ETL', 'data', array['elt','data pipelines','data pipeline']),
  ('data-modeling', 'Data Modeling', 'data', array['data modelling','dimensional modeling','star schema']),
  ('statistics', 'Statistics', 'data', array['statistical analysis','hypothesis testing']),
  ('machine-learning', 'Machine Learning', 'data', array['ml','predictive modeling','predictive modelling']),
  ('nlp', 'Natural Language Processing', 'data', array['nlp','text mining']),
  ('llm', 'Large Language Models', 'data', array['llms','genai','generative ai','gpt','prompt engineering']),
  ('rag', 'Retrieval-Augmented Generation', 'data', array['rag','retrieval augmented generation']),
  ('computer-vision', 'Computer Vision', 'data', array['cv','image processing']),

  -- Mobile
  ('ios', 'iOS Development', 'mobile', array['swiftui','uikit']),
  ('android', 'Android Development', 'mobile', array['jetpack compose']),
  ('flutter', 'Flutter', 'mobile', array['dart']),

  -- Quality
  ('testing', 'Automated Testing', 'practice', array['unit testing','integration testing','test automation']),
  ('tdd', 'Test-Driven Development', 'practice', array['tdd']),
  ('jest', 'Jest', 'tooling', array[]::text[]),
  ('pytest', 'pytest', 'tooling', array[]::text[]),
  ('playwright', 'Playwright', 'tooling', array[]::text[]),
  ('cypress', 'Cypress', 'tooling', array[]::text[]),
  ('code-review', 'Code Review', 'practice', array['peer review','pull request review']),

  -- Security
  ('security', 'Application Security', 'practice', array['appsec','secure coding','owasp']),
  ('authentication', 'Authentication & Authorization', 'practice', array['oauth','oauth2','sso','jwt','rbac']),
  ('cryptography', 'Cryptography', 'practice', array['encryption','tls','pki']),

  -- Design
  ('figma', 'Figma', 'design', array[]::text[]),
  ('ui-design', 'UI Design', 'design', array['interface design','visual design']),
  ('ux-research', 'UX Research', 'design', array['user research','usability testing']),
  ('design-systems', 'Design Systems', 'design', array['design system','component library']),
  ('prototyping', 'Prototyping', 'design', array['wireframing','wireframes']),

  -- Product and process
  ('agile', 'Agile', 'process', array['scrum','kanban','sprint planning']),
  ('product-management', 'Product Management', 'process', array['product owner','roadmapping']),
  ('stakeholder-management', 'Stakeholder Management', 'soft', array['stakeholder communication']),
  ('requirements-analysis', 'Requirements Analysis', 'process', array['business analysis','requirements gathering']),
  ('project-management', 'Project Management', 'process', array['jira','delivery management']),
  ('technical-writing', 'Technical Writing', 'soft', array['documentation','docs']),
  ('mentoring', 'Mentoring', 'soft', array['coaching','onboarding engineers']),
  ('communication', 'Communication', 'soft', array['written communication','verbal communication']),
  ('problem-solving', 'Problem Solving', 'soft', array['analytical thinking','critical thinking']),
  ('collaboration', 'Collaboration', 'soft', array['teamwork','cross-functional collaboration']),
  ('leadership', 'Leadership', 'soft', array['team leadership','tech lead']),
  ('git', 'Git', 'tooling', array['github','gitlab','version control']),
  ('system-design', 'System Design', 'practice', array['software architecture','architecture design','distributed systems']),
  ('performance-optimization', 'Performance Optimization', 'practice', array['performance tuning','profiling','optimisation'])
on conflict (slug) do nothing;
