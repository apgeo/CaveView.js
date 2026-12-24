import type { CameraStore } from '@shared/utils/cameraStore'
import { Vector3 } from 'three';

export type ViewPreset = 'top' | 'bottom' | 'front' | 'east' | 'back' | 'side' | 'iso'

export interface Vec3 { x: number; y: number; z: number; relHeight?: number }

export interface Station {
  id: number;
  surveyId: number;
  name: string;
  coords: Vector3;
  type: number;
  comment?: string | null;
}

export interface Shot {
  from: Station;
  to: Station;
  type: number;
  surveyId: number;
}

export interface Lrud {
  l: number;
  r: number;
  u: number;
  d: number;
}

export interface Xsect {
  fromId: number;
  toId: number;
  start: Station;
  end: Station;
  fromLRUD: Lrud;
  lrud: Lrud;
  survey: number;
  type: number;
}

export interface Scrap {
  vertices: Vec3[]
  faces: number[][]
  survey?: number
}

export interface Segment {
  from: Vec3
  to: Vec3
  type: 'cave' | 'splay' | 'surface' | 'duplicate'
  fromLrud?: Lrud
  toLrud?: Lrud
  /** The survey the leg was measured in: an index into `ParsedCave.surveys`, where the format keeps one. */
  survey?: number
  /** The stations at its two ends: indexes into `ParsedCave.stations`, where the reader knows them. */
  fromStation?: number
  toStation?: number
  /**
   * Whether CaveView.js takes it for a passage leg, set by the `.lox` and `.3d` readers: the legs a
   * host is told of. Not every leg drawn as one is: CaveView takes a `.lox` shot flagged as not
   * visible or as having no passage dimensions for a splay, and a `.3d` duplicate leg for a leg of
   * its own kind.
   */
  passage?: boolean
}

/**
 * A survey of the file. `path` names it as a station's path names it: the surveys from the
 * outermost, the file's root left out (the root's own path is empty). `parent` is the index of the
 * survey it lies in, or -1 for the root.
 */
export interface SurveyRecord {
  path: string[]
  parent: number
}

/** Per-station metadata for label display */
export interface StationLabel {
  pos: Vec3        // centered survey XYZ, Z-up (scene uses X, Z, -Y)
  name: string     // station name from file
  altitude: number // original Z (metres above sea level, before centering)
  isEntrance?: boolean // true if identified as an entrance
  isFixed?: boolean
  fullLabel?: string   // more descriptive name (e.g. from comments)
  qualifiedName?: string // station@survey hierarchy, when preserved by the format
  /** The surveys the station lies in, from the outermost, then its own name, where the format keeps them. */
  path?: string[]
  /** The survey the station lies in: an index into `ParsedCave.surveys`, where the format keeps one. */
  survey?: number
  /** Whether the file itself flags the station as an entrance (`isEntrance` also guesses from its name). */
  fileEntrance?: boolean
  /** The surveyors' comment on the station, where the file has one. */
  comment?: string
  /**
   * Whether the station is one of those a host is given (`getStations()`, picks, legs, focus).
   * Set by the `.lox` and `.3d` readers to the stations CaveView.js lists for the same file — a
   * station that ends at least one passage leg, and in a `.3d` file the first label at a place that
   * is not surface-only — because every name a host stores was handed out by CaveView. Left unset
   * by the other readers: every named station.
   */
  listed?: boolean
  gps?: { lat: number; lon: number; zone?: number; epsg?: string } | null
}

/** What a hidden survey takes off the screen: 1 for each leg, station and scrap that is hidden. */
export interface SectionMask {
  segments: Uint8Array
  stations: Uint8Array
  scraps: Uint8Array
}

/** Calibration matrix that maps DTM grid (col i, row j) → world X/Y */
export interface Calibration {
  xOrigin: number; yOrigin: number
  xx: number; xy: number; yx: number; yy: number
}

/** Parsed terrain surface (LOX type 5 + type 6) */
export interface CaveSurface {
  /** True for surfaces built from a GeoTIFF/DMR raster (enables the terrain shading selector) */
  isGeoTiff?: boolean
  /** Explicit projected CRS, when preserved from the source. Never infer it silently on export. */
  epsg?: number
  /** Width × Height elevation grid in metres (Float64, row-major) */
  dtm: { data: Float64Array; samples: number; lines: number; calib: Calibration; noDataMask?: Uint8Array }
  /** Raw bitmap data if extracted from file */
  bitmapData?: Uint8Array | null
  /** MIME type of bitmapData */
  bitmapMimeType?: string | null
  /** JPEG or PNG data-URL for the overlay texture (created in main thread), or null */
  bitmapUrl: string | null
  /** Optional calibration for the bitmap, if different from DTM */
  bitmapCalib?: Calibration | null
  /** Real-world S-JTSK bounding box for WMS fetching */
  sjtskBbox?: string
  /** Coordinate source used to derive sjtskBbox */
  sjtskBboxSource?: 'EPSG:5514' | 'UTM'
  /** Aspect ratio of the S-JTSK bounding box */
  sjtskAspect?: number
  /** Same centering offset as applied to all cave coords */
  centerOffset: Vec3
  /** Real-world bounds of the terrain data (provided by tiffParser) */
  bounds?: {
    minZ: number;
    maxZ: number;
    width: number;
    height: number;
  }
  /** Vertical reference system used for heights ('bpv' = Baltic sea level altitude, 'etrs89' = GRS80 ellipsoid) */
  heightSystem?: 'bpv' | 'etrs89'
  /** Quasigeoid undulation offset applied to convert ETRS89 ellipsoidal to Bpv (in metres) */
  quasigeoidUndulation?: number
}

export interface SurfaceTextureCalibrationPoint {
  /** Image pixel X coordinate, or 0 for bbox-based calibration */
  x: number
  /** Image pixel Y coordinate, or 0 for bbox-based calibration */
  y: number
  /** Surface/map X coordinate in the surface's native CRS */
  mx: number
  /** Surface/map Y coordinate in the surface's native CRS */
  my: number
  /** Optional WGS84 latitude for Therion calibration files */
  lat?: number
  /** Optional WGS84 longitude for Therion calibration files */
  lon?: number
}

export interface SurfaceTextureCalibration {
  source?: 'therion' | 'sjtsk-bbox'
  p1: SurfaceTextureCalibrationPoint
  p2: SurfaceTextureCalibrationPoint
}

export interface PrebuiltScrapBuffers {
  positions: Float32Array
  uvs: Float32Array
  relHeights: Float32Array
  colors: Float32Array
  normals: Float32Array
  indices: Uint32Array
  vertexCount: number
  faceCount: number
  /** For each scrap, in the file's order: where its triangles end in `indices`, and the survey it lies in. */
  scrapEnds: Uint32Array
  scrapSurveys: Int32Array
  minZ: number
  maxZ: number
}

export interface ParsedCave {
  segments:      Segment[]
  stations:      Vec3[]
  stationLabels: StationLabel[]
  /** The file's surveys, where the format keeps them: the first is the root. */
  surveys?:      SurveyRecord[]
  scraps:        Scrap[]
  prebuiltScrapBuffers?: PrebuiltScrapBuffers
  surfaces:      CaveSurface[]
  bounds: { min: Vec3; max: Vec3; center: Vec3; size: Vec3 }
  centerOffset:  Vec3        // offset applied when centering the model
  stationCount:  number
  segmentCount:  number
  scrapCount:    number
  pointCount:    number      // Added for point clouds
  hasSurface:    boolean
  points?:       Float32Array // Points as [x, y, z, ...]
  pointColors?:  Float32Array // Points as [r, g, b, ...] (0-1)
  hasPointColors?: boolean // True when source data declared real point colors
  hasUsablePointColors?: boolean // True when source colors are visually useful, not white/black placeholders
  pointNormals?: Float32Array // Points as [nx, ny, nz, ...]
  hasPointNormals?: boolean // True when source data declared real point normals
  pointIntensity?: Float32Array // Intensity values
  pointClassification?: Uint8Array // Classification codes
  isLiDAR?:      boolean      // Added for point clouds
  pointCloudUrl?: string      // URL for streaming point cloud
}

export interface ViewerCameraSnapshot {
  dist: number
  fov: number
  width: number
  height: number
  aspect: number
  near: number
  far: number
  position: [number, number, number]
  quaternion: [number, number, number, number]
  target: [number, number, number]
}

export interface SurveyData {
  stations: Station[];
  shots: Shot[];
  xsects: Xsect[];
  scraps: Scrap[];
  limits: {
    min: Vector3;
    max: Vector3;
  };
}

// ─── ViewerOptions ────────────────────────────────────────────────────────────
/** The ways the legs can be coloured: by height, in one colour, by survey, by length, by inclination, by depth. */
export type LegShading = 'height' | 'single' | 'survey' | 'length' | 'inclination' | 'depth'

export type PointCloudShape = 'square' | 'sphere' | 'diamond' | 'hex' | 'surfel'

export interface ViewerOptions {
  showCenterline?: boolean
  showFixedStations?: boolean
  stationLabelMode?: 'off' | 'short' | 'full' | 'altitude' | 'gps'
  // Engine selection
  engine:              'v1' | 'v2'
  // Advanced rendering toggles
  enableScrapsBatching?: boolean
  enableSplayWalls?: boolean
  splayVoxelSize?: number
  splaySmoothK?: number
  splayCapsuleRadius?: number
  splayAltitude?: boolean
  enableEDL?: boolean
  // Survey
  showSplay:           boolean
  // Stations
  showStations:        boolean
  showStationNames:    boolean
  showStationAlt:      boolean
  showEntrances:       boolean
  showEntranceLabels:  boolean
  // Grid
  showGrid:            boolean
  colorGrid:           string
  colorBoundingBox:    string
  showBoundingBox:     boolean
  // Cave scraps (walls)
  showScraps:          boolean
  scrapsOpacity:       number
  scrapsSolid:         boolean
  scrapsWireframe:     boolean
  scrapsAltitude:      boolean
  scrapsIntensity:     boolean
  scrapsClassification: boolean
  scrapsRelief:        number
  scrapsViewMode:      'all' | 'floor' | 'ceiling' | 'section'
  scrapsHeightThreshold: number
  scrapsAngleThreshold: number
  scrapsSectionWidth:  number
  smoothScraps:        boolean
  accurateScraps:      boolean
  showRenderCave:      boolean
  caveTexture:         'limestone' | 'dolomite' | 'grey_limestone' | 'technical'
  renderOpacity:       number
  organicLevel:        number
  organicVoxelSize:     number   // Debug / Tuning: veľkosť voxlu
  organicDilation:      number   // Debug / Tuning: sila dilatácie (bulge)
  // Cave traverse
  showTraverse:        boolean
  traverseRadius:      number
  traverseAltitude:    boolean
  /**
   * How the legs are coloured, where it was chosen as one of the colourings rather than by the
   * height switch (`traverseAltitude`), which decides between height and one colour otherwise.
   */
  legShading?:         LegShading
  /** The colour of the passage tubes in one colour, where it is not the viewer's own light blue. */
  colorTraverseTube?:  string
  /** Legs measured on the surface. */
  showSurfaceLegs?:    boolean
  /** Compass, scale bar, colour legend and axis gizmo. */
  showHud?:            boolean
  /** The size of the station labels, as a multiple of their usual size. */
  stationLabelScale?:  number
  /** Whether only the entrances the file itself flags are marked (not also stations named like one). */
  entrancesFromFile?:  boolean
  // Terrain surface
  showSurfaceMesh:     boolean
  showSurfaceMeshWire: boolean
  showSurfaceTexture:  boolean
  surfaceTextureSource: 'custom' | 'wms-orto' | 'wms-orto-freemap' | 'wms-geology' | 'wms-shadow' | 'none'
  surfaceTextureUrl?:  string | null
  showSurfaceNetwork:  boolean
  showContours:        boolean
  showContourLabels:  boolean
  contourColor:        string
  contourColor10:      string
  surfaceOpacity:      number
  surfaceColor:        string
  /** Shaded-model look for GeoTIFF/DMR surfaces ('original3d' keeps the lit solid mesh) */
  terrainShading:      'slope' | 'original3d' | 'classic' | 'multidirectional' | 'altitude' | 'sky' | 'swiss' | 'composite'
  // LiDAR Layers
  showVegetation:      boolean
  showGround:          boolean
  showCaveLiDAR:       boolean
  // Mapbox Terrain
  showMapboxTerrain:   boolean
  mapboxToken:         string
  mapboxZoom:          number
  mapboxRadius:        number
  mapboxOpacity:       number
  // LiDAR V2 specific
  pointCloudSize:      number
  edlStrength:         number
  edlRadius:           number
  pointCloudBrightness: number
  pointCloudColorMode: 'original' | 'elevation' | 'natural'
  pointCloudCustomColor: string
  pointCloudPlasticity: number
  pointCloudShape: PointCloudShape
  pointCloudViewMode: 'all' | 'floor' | 'ceiling' | 'contour' | 'heatmap'
  pointCloudHeightThreshold: number
  pointCloudAngleThreshold: number
  
  surfaceTextureOpacity: number
  surfaceWmsResolution: number
  surfaceTextureOffset: { x: number, y: number }
  surfaceTextureScale:  { x: number, y: number }
  surfaceOffset:        { x: number, y: number, z: number }
  surfaceTextureCalibration?: SurfaceTextureCalibration | null
  placedCaver:         { pos: [number, number, number], pose: 'standing' | 'crawling' } | null
  // Colors
  colorBackground:   string
  colorBackground2?:  string
  colorSplay:          string
  colorTraverse:       string
  colorScraps:         string
  colorScrapsWire:     string
  colorStations:       string
  colorStationNames:   string
  colorStationAlt:     string
  colorTerrainWire:    string
  // Clipping
  showClipping:        boolean
  clippingHeight:      number
  showProfileClipping: boolean
  profileClipFlip:     boolean
  profileClipOffset:   number
  showClippingEdges:   boolean
  showSurfaceClippingEdges: boolean
  colorClippingEdges:  string
  colorSurfaceClippingEdges: string
  useSurfaceNet:       boolean
  clippingPlanes?:     any[]
  showGizmo:           boolean

  // Floor Map
  floorMapSvg:         string | null
  floorMapTh2:         any | null  // Parsed Th2Scrap[]
  floorMapOpacity:     number
  manualMatches:       { src: { x: number; y: number }; dst: { x: number; y: number } }[] | null
  
  // Cinematic
  autoRotate:          boolean
  autoRotateSpeed:     number
  cinematicMode:       boolean
  recordingDuration:   number
  excludeModelFromClipping: boolean
  caveCalibrationOffset: { x: number, y: number, z: number }
  terrainCalibrationMode: boolean
  cameraProjection: 'perspective' | 'orthographic'
  altitudeMode?: 'absolute' | 'relative'
}

export interface LiDARWorkerMessage {
  type: 'POINTCLOUD_CHUNK' | 'DONE' | 'ERROR';
  id?: string;
  bounds?: {
    min: Vec3;
    max: Vec3;
  };
  points?: Float32Array;
  colors?: Float32Array;
  normals?: Float32Array;
  intensity?: Float32Array;
  relHeight?: Float32Array;
  vertexCount?: number;
  error?: string;
}

export interface CaveViewerNextGenProps {
  cave: ParsedCave;
  options: ViewerOptions;
  onStationClick?: (idx: number, screenX: number, screenY: number, ctrlKey: boolean, point?: Vec3, pointer?: string) => void;
  /** Told where the camera is. */
  cameraStore: CameraStore;
  onStatusChange?: (status: { msg: string, type: 'info' | 'error' | 'success' | 'progress', progress?: number } | null) => void;
  fitTrigger?: number;
  selectedStations?: any[];
  activeProfilePoints?: any[] | null;
  isMeasuringMode: boolean;
  manualConnection?: { p1: Vec3, p2: Vec3 } | null;
  anomalies?: any[];
  activeAnomalyId?: string | null;
  onSurfaceOffsetChange?: (offset: Vec3) => void;
  lang?: string;
  /** Whether the canvas keeps its pixels after a frame; read once, when the canvas is made. */
  preserveDrawingBuffer?: boolean;
  onContextLost?: () => void;
  /** Given where code driving the viewer reaches the camera. */
  cameraLink?: import('@shared/components/HostCamera').CameraLink;
  /** The highest pixel ratio the view is drawn at, and the graphics processor asked for. */
  pixelRatioCap?: number;
  powerPreference?: WebGLPowerPreference;
}
