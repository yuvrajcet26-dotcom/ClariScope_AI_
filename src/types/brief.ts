export type ItemKind =
  | 'deliverable'
  | 'feature'
  | 'constraint'
  | 'date'
  | 'responsibility'
  | 'decision';

export type RequirementCategory =
  | 'project_objective'
  | 'deliverables'
  | 'pages_screens'
  | 'features'
  | 'design_style'
  | 'target_audience'
  | 'timeline'
  | 'budget'
  | 'content_assets'
  | 'responsibilities'
  | 'technical'
  | 'hosting_deployment'
  | 'definition_of_done';

export type ItemStatus = 'confirmed' | 'unclear' | 'missing';

export type ItemSource = 'request' | 'clarification' | 'client_reply' | 'answered';

export type QuestionTier = 'must_ask_first' | 'ask_this_week' | 'can_decide_later';

export type ProjectType = 'website' | 'mobile_app' | 'other';

export type ProjectPathway = 'new_project' | 'design_sketch' | 'improve_existing';

export interface Item {
  id: string;
  kind: ItemKind;
  category?: RequirementCategory;
  label: string;
  description?: string;
  status: ItemStatus;
  quote: string | null;
  start: number | null;
  end: number | null;
  source: ItemSource;
  evidenceText?: string;
  reason: string;
  priority?: QuestionTier;
  needsClarification?: boolean;
  options?: string[];
  readings?: [string, string];
}

export interface IndustrySuggestion {
  id: string;
  category: RequirementCategory;
  title: string;
  rationale: string;
}

export interface ClientQuestion {
  id: string;
  itemId: string;
  category?: RequirementCategory;
  tier: QuestionTier;
  question: string;
  reason: string;
}

export interface AnalysisNotice {
  level: 'info' | 'warning' | 'error';
  message: string;
}

export interface AnalysisResult {
  sourceText: string;
  projectType: ProjectType;
  pathway?: ProjectPathway;
  domain?: string;
  domainLabel?: string;
  domainSummary?: string;
  items: Item[];
  suggestions?: IndustrySuggestion[];
  questions: ClientQuestion[];
  rejectedCount: number;
  notice: AnalysisNotice | null;
}

export interface InlineRequirementUpdate {
  itemId: string;
  category: RequirementCategory;
  mode: 'clarify' | 'add_detail';
  text: string;
}

export interface Analyzer {
  analyze(text: string, options?: { urlContext?: string }): AnalysisResult;
}

export interface DiscoveryQuestion {
  id: string;
  itemId: string;
  category: RequirementCategory;
  tier: QuestionTier;
  prompt: string;
  helperText: string;
  quoteContext?: string;
  mode: 'single' | 'multi';
  options: string[];
  allowsDatePicker?: boolean;
  allowsUrlInput?: boolean;
  allowsCustomInput: boolean;
}

export interface ClarificationAnswer {
  questionId: string;
  itemId: string;
  category: RequirementCategory;
  selectedOptions: string[];
  customText?: string;
  dateValue?: string;
  urlValue?: string;
  skipped?: boolean;
  notDecided?: boolean;
  evidenceText: string;
}

export interface UploadedDesignAsset {
  name: string;
  sizeLabel: string;
  dataUrl: string;
  width?: number;
  height?: number;
  observedElements: string[];
}

export interface PathwayContext {
  pathway: ProjectPathway;
  existingUrl?: string;
  inspectedUrlSummary?: string;
  inspectedUrlTitle?: string;
  inspectedUrlHeadings?: string[];
  improvementGoals?: string;
  specificProblems?: string;
  expectedOutcome?: string;
  designAssets?: UploadedDesignAsset[];
}
