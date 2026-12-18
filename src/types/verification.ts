export type VerdictType = 'TRUE' | 'MISLEADING' | 'FALSE' | 'INSUFFICIENT_EVIDENCE';

export type PageRoute =
  | 'home'
  | 'dashboard'
  | 'upload'
  | 'caption'
  | 'results'
  | 'history'
  | 'about'
  | 'help';

export interface VerificationListItem {
  id: number;
  originalFilename: string;
  caption: string;
  sourceType: string;
  status: string;
  createdAt: string;
  verdict: VerdictType | null;
  confidenceScore: number | null;
  summary: string | null;
  width?: number | null;
  height?: number | null;
  hasExif?: boolean | null;
}

export interface DashboardResponse {
  stats: {
    totalRequests: number;
    completedCount: number;
    trueCount: number;
    misleadingCount: number;
    falseCount: number;
    insufficientCount: number;
    averageConfidence: number;
  };
  recentVerifications: VerificationListItem[];
  recentActivity: Array<{
    id: number;
    verificationId: number;
    action: string;
    details: string;
    createdAt: string;
  }>;
}

export interface VerificationDetailResponse {
  record: {
    id: number;
    originalFilename: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Hash: string;
    perceptualHash: string;
    caption: string;
    sourceType: string;
    status: string;
    createdAt: string;
    expiresAt: string;
    imageUrl: string;
  };
  metadata: {
    width: number;
    height: number;
    format: string;
    hasExif: boolean;
    cameraMake: string | null;
    cameraModel: string | null;
    software: string | null;
    capturedAt: string | null;
    orientation: string | null;
    gpsLatitude: number | null;
    gpsLongitude: number | null;
    gpsSummary: string | null;
    forensicScore: number;
    forensicNotesJson: string[];
    duplicateCount: number;
    visionSummary: string;
    visionObjectsJson: string[];
    visionLandmarksJson: string[];
    ocrText: string;
    ocrConfidence: number;
    ocrRegionsJson: Array<{ text: string; region: string; confidence: number }>;
    rawExifJson: Record<string, unknown>;
  } | null;
  claims: Array<{
    id: number;
    claimText: string;
    isFactual: boolean;
    category: string;
    entitiesJson: {
      people: string[];
      places: string[];
      organizations: string[];
      dates: string[];
      numbers: string[];
      events: string[];
    };
    keywordsJson: string[];
    temporalMarkersJson: string[];
    locationMarkersJson: string[];
    claimStatus: string;
  }>;
  sources: Array<{
    id: number;
    title: string;
    url: string;
    domain: string;
    sourceCategory: string;
    publishedAt: string | null;
    snippet: string;
    stance: 'supporting' | 'contradicting' | 'neutral';
    credibilityScore: number;
    relevanceScore: number;
    retrievalMethod: string;
  }>;
  verdict: {
    verdict: VerdictType;
    confidenceScore: number;
    confidenceBreakdownJson: {
      evidenceQuality: number;
      sourceReliability: number;
      evidenceAgreement: number;
      visualTextConsistency: number;
      metadataAlignment: number;
      calibrationNote: string;
    };
    summary: string;
    temporalAnalysis: string;
    geographicalAnalysis: string;
    contextualAnalysis: string;
    visualTextConsistency: string;
    explanation: string;
    limitationsJson: string[];
    uncertaintiesJson: string[];
  } | null;
  history: Array<{
    id: number;
    action: string;
    details: string;
    createdAt: string;
  }>;
  reverseImageFallback: {
    available: boolean;
    note: string;
    manualLinks: Array<{ label: string; url: string }>;
  };
}

export interface CaptionAnalysisResponse {
  cleanedText: string;
  sentenceCount: number;
  sentences: string[];
  tokenCount: number;
  localEntities: {
    people: string[];
    places: string[];
    organizations: string[];
    dates: string[];
    numbers: string[];
  };
  keywords: string[];
  claims: Array<{
    claimText: string;
    isFactual: boolean;
    category: string;
    entities: {
      people: string[];
      places: string[];
      organizations: string[];
      dates: string[];
      numbers: string[];
      events: string[];
    };
    keywords: string[];
    temporalMarkers: string[];
    locationMarkers: string[];
  }>;
  opinionStatements: string[];
  searchQueries: string[];
}
