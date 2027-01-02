/**
 * TypeScript Declarations for Nazzem Spatial Engine v3.1 (`FairMapEngine` / `NazzemSpatialEngine`)
 * Compatible with `Arrays-sa/naz-front` and standalone TypeScript host applications.
 */

export type VenueType =
  | 'exhibition'
  | 'mall'
  | 'hospital'
  | 'airport'
  | 'university'
  | 'museum'
  | 'hotel'
  | 'office'
  | 'convention'
  | 'warehouse';

export type MapViewMode = '2d' | '3d';
export type LanguageCode = 'ar' | 'en';
export type GraphicsQualityMode = 'auto' | 'low' | 'medium' | 'high' | 'ultra';

export interface AnalyticsRecord {
  event: string;
  timestamp: number;
  [key: string]: unknown;
}

export interface SpatialEngineOptions {
  venueId?: 'riyadh' | 'mall' | 'hospital' | 'office' | string;
  apiUrl?: string;
  venueData?: Record<string, unknown>;
  booksEndpoint?: string | null;
  aiEndpoint?: string | null;
  publishEndpoint?: string | null;
  adminToken?: string | null;
  force2DFallback?: boolean;
  allowedParentOrigins?: string[];
  onAnalytics?: (record: AnalyticsRecord) => void;
}

export interface RouteOptions {
  accessibleOnly?: boolean;
  walkingSpeedMpm?: number;
  closedEdges?: Set<string> | string[];
}

export interface RouteStep {
  text: string;
  pt: [number, number, string];
  kind?: string;
  stopNum?: number;
}

export interface RouteTurnMarker {
  x: number;
  y: number;
  floorId: string;
  headingRad: number;
  angleDeg: number;
  angleRad: number;
}

export interface CalculatedRoute {
  from: ResolvedTarget;
  to: ResolvedTarget;
  points: Array<[number, number, string]>;
  steps: RouteStep[];
  distance: number;
  minutes: number;
  accessibleOnly: boolean;
  geometryValid: boolean;
  coordinateScale?: number;
  transitions: Array<{ fromFloor: string; toFloor: string; type: string; x: number; y: number }>;
  turnMarkers: RouteTurnMarker[];
  isMultiStop?: boolean;
}

export interface ResolvedTarget {
  kind: 'booth' | 'facility' | 'zone' | 'point';
  id: string;
  item: Record<string, unknown>;
}

export interface GeneratedQRResult {
  url: string;
  format: 'svg' | 'png';
  data: string;
}

export type SpatialEngineEventMap = {
  'map.ready': CustomEvent<{ venueId: string; venueType: VenueType; floors: number; entities: number; view: MapViewMode; webglAvailable: boolean; revision: number }>;
  'entity.selected': CustomEvent<{ kind: string; id: string; entity: Record<string, unknown> }>;
  'route.calculated': CustomEvent<{ fromId: string | null; toId: string | null; distance: number; minutes: number; accessibleOnly: boolean; isMultiStop: boolean }>;
  'route.failed': CustomEvent<{ fromId: string | null; toId: string | null; reason: string }>;
  'floor.changed': CustomEvent<{ floorId: string; prevFloor?: string }>;
  'view.changed': CustomEvent<{ view: MapViewMode; prevView?: MapViewMode }>;
  'navigation.started': CustomEvent<{ distance?: number; minutes?: number; mode?: string }>;
  'navigation.completed': CustomEvent<{ mode: string }>;
  'qr.generated': CustomEvent<{ url?: string; format?: string; entityId?: string | null; isCheckpoint?: boolean; qrRendered?: boolean; bulk?: boolean }>;
  'studio.changed': CustomEvent<{ action: string; [key: string]: unknown }>;
};

export declare class NazzemSpatialEngine {
  static create(options?: SpatialEngineOptions): Promise<NazzemSpatialEngine>;
  static initialize(options?: SpatialEngineOptions): Promise<NazzemSpatialEngine>;

  readonly webglAvailable: boolean;
  data: Record<string, unknown>;

  constructor(options?: SpatialEngineOptions);

  initialize(options?: SpatialEngineOptions): Promise<this>;
  /** Retained v2 initialization alias */
  init(): Promise<this>;

  loadVenue(venuePayloadOrOptions: string | SpatialEngineOptions | Record<string, unknown>): Promise<Record<string, unknown> | null>;
  switchVenue(venueId: string): Promise<Record<string, unknown> | null>;
  switchFloor(floorId: string): string;
  selectEntity(entityIdOrCode: string, focusCamera?: boolean): ResolvedTarget | null;
  /** Retained v2 booth selection alias */
  selectBooth(codeOrId: string, focusCamera?: boolean): ResolvedTarget | null;
  focusEntity(entityIdOrCode: string, distance?: number): ResolvedTarget | null;
  calculateRoute(fromId: string | null, toId: string, options?: RouteOptions): CalculatedRoute | null;
  /** Retained v2 navigation alias */
  navigate(fromId: string | null, toId: string, options?: RouteOptions): CalculatedRoute | null;
  startNavigation(options?: { guidedTour?: boolean; speakDirections?: boolean }): boolean;
  setOrigin(originIdOrCoords: string | [number, number], floorId?: string): ResolvedTarget | null;
  clearRoute(): void;
  generateShareLink(overrides?: { venueId?: string; floorId?: string; entityId?: string; fromId?: string; toId?: string; checkpointId?: string; qrId?: string }): string;
  generateQRCode(urlOrOverrides?: string | Record<string, unknown>, options?: { format?: 'svg' | 'png'; size?: number }): Promise<GeneratedQRResult>;
  updateEntity(entityId: string, patch: Record<string, unknown>): boolean;
  updateVenue(venuePatch: Record<string, unknown>): Record<string, unknown>;
  ingestFloorPlan(input: { fileName: string; content: string | ArrayBuffer; venueType?: VenueType; calibratedWidthMeters?: number }): Promise<Record<string, unknown>>;
  setView(view: MapViewMode): void;
  setFloor(floorId: string): void;
  setLanguage(lang: LanguageCode): void;
  setQuality(mode: GraphicsQualityMode): void;
  getTelemetry(): Record<string, unknown>;

  on<K extends keyof SpatialEngineEventMap>(event: K | string, handler: (ev: SpatialEngineEventMap[K]) => void): void;
  off<K extends keyof SpatialEngineEventMap>(event: K | string, handler: (ev: SpatialEngineEventMap[K]) => void): void;
  destroy(): void;
}

export { NazzemSpatialEngine as FairMapEngine };
