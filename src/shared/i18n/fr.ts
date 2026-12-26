export const fr = {
  compact: {
    title: "Commandes de la vue",
    layers: "Calques",
    views: "Vues",
    stations: "Stations",
    stationLabels: "Noms des stations",
    splays: "Visées rayonnantes",
    walls: "Parois des galeries d'après la topographie",
    scraps: "Parois dessinées",
    entrances: "Entrées",
    viewPlan: "Plan",
    viewNorth: "Coupe regardant vers le nord",
    viewEast: "Coupe regardant vers l'est",
    viewSouth: "Coupe regardant vers le sud",
    viewWest: "Coupe regardant vers l'ouest",
    projection: "Projection orthographique",
    shading: "Coloration",
    fullscreen: "Plein écran",
    exitFullscreen: "Quitter le plein écran",
    fullInterface: "Ouvrir la visionneuse complète",
    shading_single: "Une seule couleur",
    shading_height: "Selon l'altitude",
    shading_depth: "Selon la profondeur sous la surface",
    shading_survey: "Selon la séance de topographie",
    shading_length: "Selon la longueur des visées",
    shading_inclination: "Selon l'inclinaison",
    slimOn: "Barre d'outils fine",
    slimOff: "Retour à la petite barre",
    viewIso: "Vue 3D",
    fit: "Cadrer le modèle",
    box: "Boîte englobante",
    grid: "Grille",
    centreline: "Cheminement",
    fixedStations: "Stations fixes",
    measure: "Mesurer entre stations",
    depthSlice: "Tranche de profondeur",
    more: "Plus",
    autoRotate: "Rotation automatique",
    rotateSpeed: "Vitesse de rotation",
    labelSize: "Taille des étiquettes",
    labelMode: "Les étiquettes montrent",
    labelMode_short: "Noms courts",
    labelMode_full: "Noms complets",
    labelMode_altitude: "Altitudes",
    gizmo: "Gizmo de rotation",
  },
  about: {
    title: "À propos de ce visualiseur",
    summary: "{0} {1} · version {2}",
    details: "Détails de la version",
    hideDetails: "Masquer les détails",
    release: "Version",
    forkUpdated: "Fork mis à jour",
    commit: "commit {0}",
    fork: "Ce fork",
    basedOn: "Basé sur",
    basedOnCommit: "commit {0} du {1}",
    origin: "Issu de",
    close: "Fermer",
  },
  toolbar: {
    profile: "Coupe verticale (2 points)",
    title: "Outils rapides", reload: "Recharger le modèle original", orthographic: "Projection orthographique / perspective",
    plan: "Vue en plan", elevation: "Vue en élévation", fixed: "Stations fixes", stations: "Toutes les stations",
    view_top: "par le dessus", view_bottom: "par le dessous", view_front: "depuis le sud", view_east: "depuis l’est", view_back: "depuis le nord", view_side: "depuis l’ouest",
    labels: "Étiquettes des stations", off: "Désactivées", short: "Numéro de station", full: "Nom complet", altitude: "Altitude", gps: "GPS",
    centerline: "Cheminement", splays: "Rayons et points de visée", walls: "Parois", surface: "Surface",
    image: "Ajouter une image à la surface", localImage: "Image depuis un fichier", calibration: "Charger le calage de l’image", mapImage: "Orthophotographie",
    pickHint: "Cliquez sur une station ou un point visible (accrochage à 10 px). Glissez pour tourner.",
    undo: "Retirer le dernier point", swap: "Permuter A / B", newMeasurement: "Nouvelle mesure", exitMeasurement: "Quitter la mesure (Échap)",
    inspectHint: "Cliquez sur un autre point pour l’inspecter. Utilisez Mesure dans la barre supérieure pour les distances.",
    polygonHint: "Suivez le contour sans croisement. Les surfaces non planes sont projetées ; l’orientation utilise les trois premiers points.",
    distanceComplete: "Mesure terminée. Le clic suivant déplace B.",
  },
  navigation: {
    menu: "Commandes du modèle", categories: "Catégories de commandes",
    project: "Fichiers & projets", view: "Vue & caméra", cave: "Cavité & modèle", surface: "Surface & terrain", layers: "Couches & données",
    analysis: "Outils & analyse", system: "Réglages & aide",
    open: "Ouvrir le menu", close: "Fermer le menu", collapse: "Réduire en icônes",
    details: "Détails", exports: "Partage et exports disponibles",
    openFile: "Ouvrir un modèle", closeModel: "Fermer le modèle",
    screenshot: "Exporter une capture PNG", fit: "Cadrer le modèle",
    altitude: "Référence d’altitude", rotation: "Rotation automatique",
    mapbox: "Terrain Mapbox", measurement: "Mesure",
    off: "Désactivée", distance: "Distance", area: "Surface / polygone",
    fullscreen: "Plein écran", appearance: "Apparence et légende", language: "Langue",
  },
  app: {
    skipToMain: "Aller au contenu principal",
    mainRegion: "Modèle 3D et commandes",
    title: "LochViewer",
    tagline: "Visualisation 3D moderne de grottes",
  },
  ui: {
    welcome: "Bienvenue sur LochViewer",
    selectFile: "Sélectionner un fichier",
    dropFiles: "Déposez les fichiers ici ou cliquez pour sélectionner",
    loading: "Chargement du modèle...",
    error: "Erreur de chargement",
    close: "Fermer",
    reset: "Réinitialiser",
    active: "Actif",
    none: "Aucun",
    googleMaps: "Voir dans Google Maps",
    zbgisLidar: "ZBGIS Terrain (LiDAR)",
    init3d: "Initialisation 3D...",
    closeWindow: "Fermer la fenêtre",
    hint1: "Cliquez sur un autre point pour mesurer la distance",
    hint2: "Cliquez sur un autre point pour commencer une nouvelle mesure",
    help: "Contrôles",
    helpRotate: "bouton gauche — rotation",
    helpPan: "bouton droit — déplacement",
    helpZoom: "molette — zoom",
    helpTouch: "gestes tactiles supportés",
    parsing: "Analyse du fichier...",
    changeColor: "Changer la couleur",
    loading_file: "Chargement du fichier...",
    parsing_stations: "Traitement des stations...",
    parsing_shots: "Traitement des mesures...",
    generating_scraps: "Génération des parois...",
    generating_surface: "Génération du terrain...",
    finalizing: "Finalisation du modèle...",
    parsing_model: "Analyse du modèle...",
    done: "Terminé",
    edit: "Modifier",
    add: "Ajouter",
    apply: "Appliquer",
    cancel: "Annuler",
    fetchAltitude: "Récupérer l'altitude (ZBGIS)",
    loadingAltitude: "Chargement...",
  },
  welcome: {
    sub: "Visualiseur de levés spéléo 3D",
    dzTitle: "Déposez le fichier spéléo ici",
    dzSub: "Supporté : .lox, .3d, .plt, .ply, .stl, .tif",
    selectFile: "Sélectionner un fichier",
    demoTitle: "Modèles de test",
    stressTitle: "Test de charge (Gros modèle)",
    bigModel: "Gros modèle (32MB)",
  },
  legend: {
    title: "Légende",
    cave: "Lignes de levé",
    splay: "Rayonnantes",
    surface: "Surface",
  },
  sidebar: {
    control: "Contrôle de la scène 3D",
    measure: "Mesurer",
  },
  file: {
    title: "Fichier",
    format: "Format",
    segments: "Segments",
    stations: "Stations",
    scraps: "Parois (Scraps)",
  },
  themes: {
    classic: "CLASSIQUE",
    precision: "PRÉCISION",
    light: "CLAIR",
  },
  clipping: {
    title: "Analyse de coupes spatiales",
    horiz: "Coupe horizontale (Z)",
    vert: "Profil vertical (Ligne)",
    offset: "Décalage de coupe",
    create: "Créer un profil",
    height: "Hauteur de coupe",
    flip: "Inverser",
    clear: "Effacer la coupe",
    setFromSelection: "Définir à partir de la sélection",
    pickHint: "Cliquez 2 points du modèle pour tracer la ligne de coupe.",
  },
  terrain: {
    title: "Terrain (Surface)",
    shaded: "Modèle ombré",
    shading: "Style d’ombrage",
    shadingModes: {
      slope: "Pente",
      original3d: "3D original",
      classic: "Classique",
      multidirectional: "Multidirectionnel",
      altitude: "Altitude",
      sky: "Vue du ciel",
      swiss: "Suisse",
      composite: "Composite",
    },
    wire: "Maillage filaire",
    network: "Modèle de réseau (altitudes)",
    texture: "Texture (JPG/PNG)",
    contours: "Courbes de niveau",
    contourBase: "Couleur de base",
    contourMajor: "Couleur majeure",
    opacity: "Opacité",
    dmr5Title: "Télécharger MNT 5.0 (GKÚ LiDAR)",
    dmr5Desc: "Modèle numérique de terrain slovaque (résolution 1 m) via le service INSPIRE OGC WCS.",
    dmr5Download: "Télécharger le terrain MNT 5.0",
    dmr5Extent: "Étendue de la tuile",
    dmr5ExtentStep: "Pas : 500 m",
    dmr5Custom: "Personnalisé",
    dmr5CustomSize: "Taille personnalisée :",
    dmr5Downloading: "Téléchargement de MNT 5.0...",
    dmr5Success: "Terrain MNT 5.0 chargé avec succès",
    dmr5DownloadFiles: "Télécharger les fichiers (.tif + .tfw)",
  },
  cave: {
    title: "Parois de la grotte",
    show: "Afficher les parois",
    organic: "Organique / Lissé",
    render3d: "Modèle de rendu 3D",
    mesh: "Maillage - remplissage",
    accurateMesh: "Maillage triangulaire",
    wire: "Modèle filaire",
    altitude: "Couleur par altitude",
    opacity: "Opacité des parois",
    floorMapUpload: 'Charger carte SVG/TH2/PDF',
    floorMapOpacity: 'Opacité de la carte',
    manualCalibrate: 'Calibration',
  },
  survey: {
    title: "Topographie",
    splay: "Visées rayonnantes",
    grid: "Grille",
    gizmo: "Gizmo de rotation",
    bbox: "Boîte englobante",
    altitude: "Couleur par altitude",
    tubes: "Lignes de levé 3D (tubes)",
    radius: "Rayon du tube",
  },
  stations: {
    title: "Stations",
    show: "Afficher les points",
    names: "Noms des stations",
    altitude: "Altitude (m)",
    depth: "Profondeur sous la surface",
    surfaceDepth: "Profondeur verticale (à l'aplomb)",
    closestSurfaceDist: "Surface la plus proche (3D min.)",
    minRockCover: "recouvrement rocheux min.",
    horizontalOffset: "décalage",
    surfaceGps: "GPS du point de surface",
    entranceDenivelation: "Dénivellation depuis l'entrée",
    refDenivelation: "Dénivellation depuis le point de réf.",
    surfaceAltitude: "Altitude du terrain",
    underSurface: "sous le terrain",
    aboveSurface: "au-dessus du terrain",
    noSurfaceDtm: "Pas de surface MNT",
    gps: "Coordonnées GPS",
    coordinates: "Coordonnées",
    id: "ID point surface",
    entrances: "Afficher les entrées",
    entranceLabels: "Noms des grottes (entrée)",
  },
  measuring: {
    title: "Mesure",
    dist3d: "Distance 3D",
    distHoriz: "Distance horiz.",
    azimuth: "Azimut",
    climb: "Dénivelé",
    slope: "Pente",
    manual: "Mesure manuelle",
    station1: "Station 1",
    station2: "Station 2",
    unavailable: "Indisponible",
    startPoint: "Point de départ",
    endPoint: "Point d'arrivée",
    selection: "Sélection",
    tectonicsTitle: "Mesure tectonique (3 points)",
    dip: "Pendage (Pente)",
    dipDirection: "Direction du pendage (Azimut)",
    strike: "Direction de couche",
    normalVector: "Normale du plan",
    triangleArea: "Surface du plan",
    perimeter: "Périmètre",
    strikeLine: "Ligne d'intersection (H)",
    dipLine: "Ligne de plus grande pente",
    point3: "Point 3",
    copied: "Copié dans le presse-papier",
    copyData: "Copier les données",
  },
  caver: {
    title: "Échelle humaine",
    standing: "Debout (1.8m)",
    crawling: "Rampant (0.5m)",
    remove: "Supprimer spéléologue",
  },
  projection: {
    title: "Projection et Vues",
    perspective: "Perspective",
    orthographic: "Orthographique",
    perspectiveDesc: "Perspective 3D naturelle avec points de fuite",
    background: { title: "Couleur de fond", mode: "Type de fond", solid: "Uni", gradient: "Dégradé de haut en bas", color: "Couleur", top: "Couleur du haut", bottom: "Couleur du bas" },
    orthographicDesc: "Vue technique sans distorsion (axonométrique)",
    planView: "Plan (Haut)",
    profileView: "Profil (Face)",
    sectionView: "Coupe (Profil)",
    isoView: "Isométrique (3D)",
  },
  main: {
    dmr5AroundPointTitle: "Download DMR 5.0 terrain around this point", // untranslated
    dmr5AroundPoint: "Download DMR 5.0 (500m)", // untranslated
    latitude: "Latitude", // untranslated
    longitude: "Longitude", // untranslated
    mayTakeAWhile: "This may take a while for large models...", // untranslated
    recording: "RECORDING...", // untranslated
  },
  scaleLegend: {
    cave: "Cave", // untranslated
    surface: "Surface", // untranslated
  },
  status: {
    lidarEditFailed: "Impossible de démarrer l’édition LiDAR",
    dmr5Downloading: "Downloading the DMR 5.0 elevation model ({0}×{1} m)...", // untranslated
    dmr5Processing: "Processing the DMR 5.0 GeoTIFF and building the 3D surface...", // untranslated
    dmr5Bpv: "Bpv m a.s.l. (-{0} m quasigeoid)", // untranslated
    dmr5Etrs: "ETRS89 ellipsoidal", // untranslated
    dmr5Loaded: "DMR 5.0 loaded ({0}×{1} m, {2} – {3} m a.s.l., {4})", // untranslated
    dmr5Failed: "Error downloading DMR 5.0: {0}", // untranslated
    tileCacheCleared: "Map tile cache cleared", // untranslated
    lidarAnalysisCancelled: "LiDAR analysis cancelled", // untranslated
    lidarPreparing: "Preparing LiDAR data...", // untranslated
    lidarAnalysisDone: "LiDAR analysis finished: {0} findings", // untranslated
    lidarAnalysisFailed: "LiDAR analysis failed: {0}", // untranslated
    lidarWorkerFailed: "LiDAR worker failed: {0}", // untranslated
    lidarAnalysisNoStart: "Unable to start LiDAR analysis: {0}", // untranslated
    planMapCancelled: "2D map generation cancelled", // untranslated
    planMapBuilding: "Building 2D plan map from LiDAR points...", // untranslated
    planMapReady: "LiDAR 2D plan map is ready", // untranslated
    planMapFailed: "Map generation failed: {0}", // untranslated
    planMapWorkerFailed: "Map worker failed: {0}", // untranslated
    planMapNoStart: "Unable to start map generation: {0}", // untranslated
    lidarEditTooMuch: "Edit would remove almost the whole LiDAR model", // untranslated
    lidarCameraNotReady: "Camera is not ready for LiDAR editing yet", // untranslated
    lidarBrushEmpty: "Brush stroke did not select any LiDAR points", // untranslated
    lidarMarkedToKeep: "Marked to keep: {0} points", // untranslated
    lidarEraserRemoved: "Eraser removed {0} points", // untranslated
    lidarMarkFirst: "Mark points to keep first", // untranslated
    lidarKeptRemoved: "Kept marked points, removed {0} points", // untranslated
    lidarEditUndone: "LiDAR edit undone", // untranslated
    lidarRestored: "LiDAR points restored from original model", // untranslated
    pngSaved: "PNG screenshot saved", // untranslated
  },
  share: {
    serverStatus: "Error: the server answered with status {0}", // untranslated
    codeCopied: "✓ Copied!", // untranslated
    copyCode: "📋 Copy iframe code", // untranslated
    notAccessible: "File not accessible. Check URL or CORS settings.", // untranslated
    unverifiedCopyAnyway: "Warning: Model URL was not verified or is invalid. Copy anyway?", // untranslated
    title: "Share model", // untranslated
    intro: "Configure the model look in the sidebar, then click Share — all settings are saved into the link, just like Google Maps.", // untranslated
    publicUrl: "Public Model URL", // untranslated
    urlPlaceholderHost: "vasadomena.sk/model.lox", // untranslated
    verify: "Verify", // untranslated
    checking: "Checking accessibility...", // untranslated
    accessible: "File is accessible", // untranslated
    driveUpload: "Auto upload to your Drive", // untranslated
    done: "DONE! ✅", // untranslated
    driveIntro: "File will be uploaded to your Google Drive and set to public. You get a link that works everywhere.", // untranslated
    uploadAndLink: "Upload and generate link", // untranslated
    uploadError: "Upload error. Try again.", // untranslated
    windowSize: "Window size", // untranslated
    width: "width", // untranslated
    height: "height", // untranslated
    showSidebar: "Show sidebar to visitors", // untranslated
    showSidebarHint: "Visitor can change model settings", // untranslated
    iframeCode: "📋 iframe code (with the current settings)", // untranslated
    corsTip: "Tip: If hosting the model on your own server, remember to enable CORS.", // untranslated
    copyLink: "Copy direct link", // untranslated
    openPreview: "Open in new window (embed preview)", // untranslated
    openFullscreen: "Open fullscreen", // untranslated
  },
  welcomeScreen: {
    currentVersion: "current version v", // untranslated
    or: "— or —", // untranslated
    openGuide: "Open User Guide & Documentation", // untranslated
    history: "Version history", // untranslated
    privacy: "Privacy Policy", // untranslated
  },
  layers: {
    erase: "Erase", // untranslated
    keep: "Keep", // untranslated
    sdfTitle: "Splay SDF Walls (2D/3D)", // untranslated
    rays: "rays", // untranslated
    noSplays: "no splays", // untranslated
    noSplaysMsg: "This model does not contain radial splay measurements for 2D SDF reconstruction.", // untranslated
    sdfAria: "Splay SDF walls", // untranslated
    sharpness: "Angular / Sharpness", // untranslated
    sharpnessTitle: "Lower value = sharper, more angular walls", // untranslated
    sharp: "Sharp facets (0.02)", // untranslated
    smooth: "Smooth rounded (0.25)", // untranslated
    radius: "Corridor radius", // untranslated
    radiusTitle: "Passage corridor thickness", // untranslated
    voxel: "Voxel grid size", // untranslated
    voxelTitle: "Smaller voxel = finer details and sharper fracture edges", // untranslated
    nextgen: "LiDAR NEXTGEN", // untranslated
    lidarEditing: "LiDAR editing", // untranslated
    eraser: "Eraser", // untranslated
    keepMarked: "Keep marked points", // untranslated
    brush: "Brush", // untranslated
    applySelection: "Apply selection", // untranslated
    apply: "Apply", // untranslated
    clearSelection: "Clear selection", // untranslated
    undoEdit: "Undo last edit", // untranslated
    undo: "Undo", // untranslated
    restoreLidar: "Restore original LiDAR", // untranslated
    reset: "Reset", // untranslated
    pointSize: "Point Size", // untranslated
    brightness: "Brightness", // untranslated
    plasticity: "Plasticity", // untranslated
    pointShape: "Point Shape", // untranslated
    colorMode: "Color Mode", // untranslated
    colorOriginal: "Original", // untranslated
    colorElevation: "Elevation", // untranslated
    colorCustom: "Custom", // untranslated
    caveColor: "Cave Color", // untranslated
    selective: "Selective View", // untranslated
    all: "All", // untranslated
    floor: "Floor", // untranslated
    ceiling: "Ceiling", // untranslated
    contours: "Contours", // untranslated
    heatmap: "Heatmap", // untranslated
    heightThreshold: "Height Threshold", // untranslated
    angleThreshold: "Angle Threshold", // untranslated
    edl: "Eye-Dome Lighting", // untranslated
    mergeScraps: "Merge Scraps", // untranslated
    wallMaterial: "Wall material", // untranslated
    active3d: "3D active", // untranslated
    enables3d: "enables 3D", // untranslated
    limestone: "Limestone", // untranslated
    grey: "Grey", // untranslated
    wallOpacity: "Cave wall opacity (0.1 – 1.0)", // untranslated
    stlSelective: "STL Selective View", // untranslated
    cut: "Cut", // untranslated
    cutThreshold: "Cut threshold", // untranslated
    flatness: "Surface flatness", // untranslated
    cutThickness: "Cut thickness", // untranslated
    wallRelief: "Wall relief", // untranslated
  },
  planMap: {
    title: "2D map from LiDAR model", // untranslated
    subtitle: "Cave plan map from LiDAR model", // untranslated
    points: "points", // untranslated
    cells: "cells", // untranslated
    savePng: "Save PNG", // untranslated
  },
  floorCalibration: {
    pickFirst: "Choose a station from the list first.", // untranslated
    needTwo: "You need at least 2 points.", // untranslated
    title: "Manual map calibration", // untranslated
    instruction: "1. Choose a station. 2. Click the map. The magnifier (10x) helps you aim.", // untranslated
    mapAlt: "Map", // untranslated
    pickStation: "Choose a station:", // untranslated
    choose: "-- choose a station --", // untranslated
    pickedPoints: "Chosen points ({0}):", // untranslated
    apply: "Apply calibration", // untranslated
  },
  compass: {
    resetNorth: "Réorienter vers le nord",
    heading: "Heading: {0}° ({1}) • Click to reset North", // untranslated
    north: "N", // untranslated
  },
  crash: {
    message: "Oops! Something went wrong while drawing.", // untranslated
    reload: "Reload the application", // untranslated
  },
  slice: {
    title: "Z-Plane Slice", // untranslated
    toggleRelative: "Toggle Absolute (ASL) ↔ Relative (0m entrance)", // untranslated
    close: "Close slice", // untranslated
    planeHeight: "Plane height:", // untranslated
    bottom: "Bottom", // untranslated
    mid: "Mid", // untranslated
    top: "Top", // untranslated
  },
  help: {
    closeGuide: "Close user guide", // untranslated
    keyboardAccess: "Keyboard: the first Tab offers a skip to main content. Activate the file picker (including .tif/.tiff) and compass with Enter or Space. Within this guide, Tab/Shift+Tab cycle through its controls; Escape closes it and restores focus to the opener or mobile menu. Model shortcuts pause while a dialog is open.", // untranslated
    tExportHint: "If an export does not download automatically, use “Download prepared file” below the export buttons. The panel also explains disabled controls (CRS, crop or texture).", // untranslated
    tExport: "Cropped surface export", // untranslated
    tExportDesc: "Surface & Terrain → Export surface: current-height GeoTIFF, JPG (hillshade or texture), or Therion ZIP (TH + TXT + JPG, JGW and SK/EN READMEs). Crop uses zero-based columns/rows independently of 3D clipping. Confirm CRS; selecting EPSG is not reprojection. Rotated grids are resampled to an inscribed rectangle. JPG/Therion use square pixels; edges may be trimmed. Therion requires complete elevations and original cave sources. Surface offset is included; cave offset is not.", // untranslated
    tExportButtons: "Export buttons with icons: blue GeoTIFF, purple JPG, amber Therion ZIP and green prepared-file download.", // untranslated
    title: "LochViewer — User Guide", // untranslated
    subtitle: "Comprehensive guide to tools, shortcuts & workflows v{0} (Stitch CAD Design)", // untranslated
    tabBasics: "Formats & Topbar", // untranslated
    tabNav: "Navigation & Shortcuts", // untranslated
    tabSplays: "Splay 3D Walls", // untranslated
    tabMeasuring: "Measuring & Tectonics", // untranslated
    tabClipping: "Z-Clipping", // untranslated
    tabTerrain: "Terrain & ZBGIS", // untranslated
    tabShare: "Share & Embed", // untranslated
    formatsTitle: "Supported Formats & Loading", // untranslated
    formatsIntro: "LochViewer parses and renders 3D cave data directly in your browser via WebGL and Web Workers (100% client-side, zero cloud telemetry).", // untranslated
    fmtLox: "3D centerlines, scraps, splays, DTM and textures", // untranslated
    fmt3d: "Underground cave surveys, entrances and stations (v3–v8)", // untranslated
    fmtPlt: "Compass cave survey files", // untranslated
    fmtPly: "Dense point clouds, RGB colors, intensity", // untranslated
    fmtStl: "Triangulated mesh models from 3D scans", // untranslated
    fmtTif: "Digital elevation models & aerial orthophotos", // untranslated
    sidebarTitle: "Unified Sidebar & CAD Interface", // untranslated
    sidebarIntro: "Controls are organized into 6 clean categories with unified amber section titles, prominent tactile action buttons, and contextual documentation icons (ℹ️) on every section:", // untranslated
    sidebarCategories: "1. Files & projects: import, sharing and exports including WebM. 2. View & camera: projection, Fit and rotation. 3. Cave & Model: centerline traverse, splay rays, 3D walls, Splay SDF walls and stations. 4. Surface & Terrain: DTM shaded relief, contours, DMR 5.0 WCS download, WMS layers and cave-surface calibration. 5. Tools & analysis: measurement, horizontal clipping and vertical profile. 6. Settings & help: themes, language and manual.", // untranslated
    infoButton: "Every accordion header includes a small (ℹ️) button that reveals an instant contextual guide with key options and direct links to the relevant manual chapter.", // untranslated
    languageBar: "A dedicated Language Bar (SK | EN | DE | FR | RO) is located in the top-right toolbar corner. Users from Slovakia/Czechia automatically default to Slovak, all other locations default to English.", // untranslated
    collapse: "Collapse the sidebar to icons and select a category to reopen it. On mobile, open the menu; Tab/Shift+Tab stay in the drawer and Escape closes it with focus restoration. Enter and Space activate switches and Details.", // untranslated
    toolbar: "Top toolbar: Open, Reload original data, PNG, rotation, projection, plan, elevation, Fit, entrances, fixed/all stations, cycling labels, centerline, splays, walls, surface, surface image, measurement and fullscreen. Hover for names; scroll the strip horizontally on mobile.", // untranslated
    labels: "Labels cycle number → full name → elevation → GPS → off, skipping GPS when unavailable. LOX preserves names such as 1@survey and fixed-station flags. The image menu offers a local image, calibration and ZBGIS orthophoto. Reload discards edits and reparses retained bytes, not a changed disk file.", // untranslated
    kPng: "📷 Export PNG", // untranslated
    kPngDesc: "High-res screenshot with compass & scale", // untranslated
    kProjection: "🧊/📐 Projection (O)", // untranslated
    kProjectionDesc: "Perspective ↔ Orthographic camera toggle", // untranslated
    kFit: "⛶ Zoom to Fit (F)", // untranslated
    kFitDesc: "Recenter and fit model to screen", // untranslated
    kCenterline: "📈 Centerline (C)", // untranslated
    kCenterlineDesc: "Survey centerline traverse network", // untranslated
    kSplays: "Splay rays & points", // untranslated
    kSplaysDesc: "Toggles auxiliary survey rays and their endpoint dots together", // untranslated
    kWalls: "🪨 Walls (W)", // untranslated
    kWallsDesc: "3D cave wall meshes", // untranslated
    kTerrain: "🏔️ Terrain (T)", // untranslated
    kTerrainDesc: "Overhead surface terrain & orthophoto", // untranslated
    kZclip: "✂️ Z-Clip (Z)", // untranslated
    kZclipDesc: "Floating horizontal slicing plane", // untranslated
    kMeasure: "📏 Measurement (M)", // untranslated
    kMeasureDesc: "3-State measurement & polygon area", // untranslated
    navTitle: "Navigation & Shortcuts", // untranslated
    navIntro: "LochViewer supports smooth mouse navigation, touch gestures, and 1-key technical view presets for precision cave mapping.", // untranslated
    mouse: "Mouse Controls", // untranslated
    leftClick: "Left Click", // untranslated
    orbit: "Orbit rotate", // untranslated
    rightClick: "Right Click", // untranslated
    pan: "Pan view", // untranslated
    wheel: "Wheel", // untranslated
    zoom: "Smooth Zoom", // untranslated
    doubleClick: "Double Click", // untranslated
    flyTo: "Flight to point", // untranslated
    compassClick: "Click Compass", // untranslated
    snapNorth: "Snap to North", // untranslated
    keyboard: "Keyboard Shortcuts", // untranslated
    keyPlan: "Plan View (Top)", // untranslated
    keyProfile: "Profile View (Front)", // untranslated
    keySection: "Cross Section (Side)", // untranslated
    keyIso: "3D Isometric view", // untranslated
    toolbarViews: "Toolbar: repeated Plan clicks toggle above ↔ below; Elevation cycles from south → east → north → west.", // untranslated
    scissors: "Scissors: click 2 points in the model to cut it with a vertical plane through that line. Toolbar icons also reveal the matching control in the sidebar.", // untranslated
    keyOrtho: "Ortho ↔ Perspective", // untranslated
    keyUndo: "Undo navigation flight", // untranslated
    switches: "Switches: focus with Tab; activate with Enter or Space", // untranslated
    splaysTitle: "Splay SDF 3D Cave Walls", // untranslated
    splaysIntro: "Automated volumetric Signed Distance Field (SDF) and parallel Marching Cubes algorithm reconstructing watertight 3D passage walls from raw laser splay rays.", // untranslated
    highlights: "Key Highlights:", // untranslated
    hCard: "Conditional CAD Card", // untranslated
    hCardDesc: "Under Layers & data only for models with splay rays. Enable the layer and open Details.", // untranslated
    hSharp: "Wall Sharpness (Angular)", // untranslated
    hSharpDesc: "Slider from 0.02 (sharp technical facets) to 0.25 (smooth rounded erosion walls).", // untranslated
    hMesh: "Triangle Mesh (Axonometry)", // untranslated
    hMeshDesc: "For LOX merged into the Wireframe switch (wire model or wall axonometry); a separate switch appears only for LiDAR PLY, where it changes surface reconstruction.", // untranslated
    hBisector: "Bisector Normal Plane", // untranslated
    hBisectorDesc: "Eliminates overlapping cone artifacts between adjacent stations.", // untranslated
    hSplat: "Fast Narrow-Band Splatting (~75x Speedup)", // untranslated
    hSplatDesc: "Precomputed half-space tetrahedron splatting with 1D scanline clipping and O(1) trilinear Surface Nets normals generates 3D walls in sub-second time.", // untranslated
    hRedEdge: "Red Cut Edge (Clipping)", // untranslated
    hRedEdgeDesc: "Real-time red cross-section outline displayed across SDF walls during horizontal and profile clipping.", // untranslated
    hCache: "Session Cache", // untranslated
    hCacheDesc: "Generated geometry is cached up to 256 MiB; least-recently-used models are released when the limit is reached.", // untranslated
    hHeight: "Color by Height (Default)", // untranslated
    hHeightDesc: "Full hypsometric elevation gradient for SDF walls; enabled and visible by default directly within the Splay SDF panel.", // untranslated
    measureTitle: "Measurement & Structural Geology", // untranslated
    measureIntro: "Use the top-toolbar ruler or Tools & analysis → Measurement. Outside measurement, a click opens station details: name, X/Y, height, available GPS, denivelation from entrance (± value), shortest 3D distance to surface (minimum rock cover, prominent amber line, surface GPS with one-click links to Google Maps & ZBGIS LiDAR with exact point identification pin), and vertical DTM depth (straight up, blue dashed line); in the 3D scene, target rings and scale badges are displayed. Missing data is not estimated.", // untranslated
    measureSnap: "Stations and enabled splay endpoints snap within 10 px. A/B markers and the line remain on the model; the next click replaces B. Swap A/B reverses direction, Remove last point undoes a pick, New measurement clears it and Escape exits. Dragging only orbits; starting measurement stops automatic rotation.", // untranslated
    measureArea: "Pick polygon boundaries in order without crossings: area uses all vertices. Non-planar boundaries produce projected areas; orientation uses the first three points. Unreferenced LiDAR height is source Z, not a guaranteed sea-level elevation.", // untranslated
    distTitle: "Distance (2 Points)", // untranslated
    distDesc: "True 3D distance, horizontal distance, elevation difference ΔH, azimuth, and inclination.", // untranslated
    tectTitle: "Tectonics (3 Points)", // untranslated
    tectDesc: "Calculates true dip angle, dip direction, strike line, and displays interactive 3D planar disc.", // untranslated
    clipTitle: "Horizontal Z-Clipping", // untranslated
    clipDesc: "Click the scissors icon ✂️ to reveal the floating Z-slice slider. Dynamically slice horizontal cave tiers with live elevation readout.", // untranslated
    lidarDesc: "High-performance engine for massive point clouds (.ply) with Octree streaming (60 FPS) and Eye-Dome Lighting (EDL) depth shading. The LiDAR NEXTGEN switch and editing tools appear exclusively when PLY point cloud datasets are loaded.", // untranslated
    lPly: "Exclusive to PLY", // untranslated
    lPlyDesc: "Clean UI hiding LiDAR controls when viewing standard survey polygons.", // untranslated
    lBrush: "Eraser & Brush", // untranslated
    lBrushDesc: "Interactively erase scan noise or vegetation.", // untranslated
    lPlan: "2D Plan Map", // untranslated
    lPlanDesc: "Generate high-resolution PNG plan raster from point density.", // untranslated
    lCancel: "Cancel Loading", // untranslated
    lCancelDesc: "An in-progress point-cloud download is cancelled when the cloud is replaced or closed.", // untranslated
    terrainTitle: "Terrain, ZBGIS WMS & Calibration", // untranslated
    terrainIntro: "Official Slovak Geodetic Institute (GKÚ ZBGIS) WMS integration, Mapbox 3D satellite surfaces (loaded only when terrain is enabled), and 0.5m 3D cave-to-surface position calibration.", // untranslated
    tDmr5: "DMR 5.0 Download (GKÚ LiDAR)", // untranslated
    tDmr5Desc: "Direct download of 1-meter Slovak digital elevation model from national INSPIRE OGC WCS 2.0.1 (tile 500 m to 10 km in 500 m steps) for caves without surface, with optional export of .tif and .tfw files.", // untranslated
    tBpv: "Bpv Height Datum & Quasigeoid", // untranslated
    tBpvDesc: "Automatic reduction from INSPIRE ETRS89 ellipsoidal heights to Baltic 1957 sea-level heights (Bpv) using the national quasigeoid model (subtracting undulation of ~41 to 45 m). Raw ETRS89 heights remain selectable.", // untranslated
    tCrs: "Cave CRS Detection & North", // untranslated
    tCrsDesc: "Automatic detection of survey reference frame (S-JTSK Křovák, GPS UTM 34N/35N, WGS-84, local relative survey) with meridian convergence alignment and entrance anchoring.", // untranslated
    tContours: "Unified Contours & Texture", // untranslated
    tContoursDesc: "Contours are unified into a single row with direct color pickers for thin base and thick major lines alongside the toggle switch; texture (JPG/PNG) is positioned as the final terrain option.", // untranslated
    tOpacity: "Surface Opacity", // untranslated
    tOpacityDesc: "Dedicated opacity slider for shaded relief and height network.", // untranslated
    tLabels: "Contour altitudes", // untranslated
    tLabelsDesc: "Enable “Show altitudes” in terrain details with contours enabled. Labels keep a readable screen size when zoomed out, use non-overlapping positions in the current viewport and include the surface offset. They hide during motion and return after settling.", // untranslated
    tTransparency: "Persistent Transparency", // untranslated
    tTransparencyDesc: "Surface and wall transparency remains active during camera movement without flipping to opaque.", // untranslated
    tInstant: "Instant 60 FPS", // untranslated
    tInstantDesc: "On-demand WebGL render loop with 180 ms idle settling minimizes CPU/GPU load while delivering 60 FPS.", // untranslated
    shareTitle: "Sharing & Iframe Embedding", // untranslated
    shareDesc: "All visual states, slice heights, camera positions, and layer settings are preserved in shareable URLs and iframe embed codes.", // untranslated
    close: "Close", // untranslated
    tBackground: "Background colour", // untranslated
    tBackgroundDesc: "Under View & camera → Projection and Views → Details, choose one colour or a gradient from top to bottom.", // untranslated
    tFastLox: "Fast LOX loading", // untranslated
    tFastLoxDesc: "Opening a .lox file turns on only the walls, the survey line and the surface (its texture, or the shaded model). Turning the JPG texture off leaves the shaded terrain in view.", // untranslated
    tContoursOff: "Contours", // untranslated
    tContoursOffDesc: "Off by default; turn them on under Surface & terrain.", // untranslated
    tTexture: "Texture and Therion", // untranslated
    tTextureDesc: "Turn Texture on and choose an online source or a JPG/PNG of your own. The calibration TXT has a button of its own, and + opens the tile details. The separate Therion JPG + TXT export gives two links for the same crop; the full ZIP adds the definition and the georeference.", // untranslated
    tShading: "Terrain appearance", // untranslated
    tShadingDesc: "Choose a style for LOX, GeoTIFF or DMR terrain under Shaded model; choosing one turns the shaded model on. The default, Slope, shows flat ground light and steep slopes dark. It changes neither elevations nor exports.", // untranslated
  },
  measurePanel: {
    distanceTitle: "Distance Measurement", // untranslated
    areaTitle: "Area & Tectonic Measurement", // untranslated
    modeDistance: "Distance measurement", // untranslated
    modeArea: "Area / Polygon measurement", // untranslated
    close: "Close", // untranslated
    click1: "👉 Click 1st point in 3D scene", // untranslated
    click2: "👉 Click 2nd point in 3D scene", // untranslated
    addMin3: "👉 Add min. 3 points ({0}/3)", // untranslated
    areaDone: "✓ Area measured ({0} points)", // untranslated
    pts: "pts", // untranslated
    noPoints: "No points selected", // untranslated
    deletePoint: "Delete point", // untranslated
    dist3d: "3D Distance", // untranslated
    distHoriz: "Horizontal dist.", // untranslated
    deltaH: "Elevation diff ΔH", // untranslated
    slope: "Slope", // untranslated
    azimuth: "Azimuth", // untranslated
    area: "Surface Area", // untranslated
    perimeter: "Perimeter", // untranslated
    dip: "Dip angle", // untranslated
    dipDir: "Dip direction", // untranslated
    clear: "Clear points and start new measurement", // untranslated
    copied: "Copied", // untranslated
    copy: "Copy", // untranslated
    profileTitle: "Create profile section", // untranslated
    section: "Section", // untranslated
  },
  analysis: {
    caveEdge: "Cave clipping edge", // untranslated
    surfaceEdge: "Surface clipping edge", // untranslated
    excludeCave: "Exclude cave from clip", // untranslated
    tectTitle: "Tectonic Plane (Dip & Dip Direction)", // untranslated
    tectHint: "Pick 3 points on cave wall, bedding plane or terrain to calculate dip, dip direction and strike.", // untranslated
    enable: "Enable measurement", // untranslated
    modeDistance: "Distance mode", // untranslated
    modeArea: "Area / Polygon mode", // untranslated
    reset: "Reset points", // untranslated
    step1: "Click 1st point in 3D scene", // untranslated
    step2: "Point 1 selected. Click 2nd point", // untranslated
    step3: "Points 1 & 2 selected. Click 3rd point", // untranslated
    stepDone: "Plane fully measured", // untranslated
    notation: "Geol. notation:", // untranslated
    detector: "LiDAR Anomaly Detector", // untranslated
    cancelScan: "Cancel LiDAR analysis", // untranslated
    scan: "Detect Chimneys & Windows", // untranslated
    cancelMap: "Cancel map drawing", // untranslated
    drawMap: "Draw 2D LiDAR map", // untranslated
    chimney: "Chimney", // untranslated
    window: "Window", // untranslated
    anomaly: "Anomaly", // untranslated
    confidence: "% conf.", // untranslated
    size: "(Size: {0}m)", // untranslated
    noAnomalies: "No anomalies detected yet. Click scan.", // untranslated
    crossTitle: "2D Cross-section & Volume", // untranslated
    crossArea: "Cross-section area", // untranslated
    volume: "Cave segment volume", // untranslated
    segLength: "Segment length:", // untranslated
    lrud: "LRUD:", // untranslated
    shape: "Passage shape", // untranslated
    ceiling: "Up:", // untranslated
    floor: "Down:", // untranslated
    leftWall: "Left:", // untranslated
    rightWall: "Right:", // untranslated
    crossHint: "To compute volume & 2D cross-section, turn on measurement tool and select two connected stations.", // untranslated
    points: "Points", // untranslated
  },
  dmr5: {
    manualGps: "📍 Manual GPS", // untranslated
    entrance: "📍 Entrance ({0})", // untranslated
    station: "📍 Station ({0})", // untranslated
    model: "📍 Model (reprojected)", // untranslated
    title: "DMR 5.0 (GKÚ LiDAR)", // untranslated
    desc: "Download official Slovak digital terrain model (DMR 5.0) from state INSPIRE OGC WCS service (1 m raster).", // untranslated
    caveCrs: "Cave CRS:", // untranslated
    entranceLabel: "Entrance:", // untranslated
    extent: "Tile extent", // untranslated
    custom: "Custom", // untranslated
    decrease: "Decrease extent by 500 m", // untranslated
    extentValue: "Tile extent: {0} m", // untranslated
    increase: "Increase extent by 500 m", // untranslated
    customSize: "Custom size (500 m step):", // untranslated
    datum: "Vertical datum", // untranslated
    bpvGeoid: "Bpv (-41.6 m geoid)", // untranslated
    etrsEllipsoid: "ETRS89 ellipsoid", // untranslated
    bpvTitle: "Baltic sea level altitude (Bpv) matching cave survey", // untranslated
    bpv: "Bpv (sea level)", // untranslated
    etrsTitle: "Original uncorrected GRS80 ellipsoidal heights from GKÚ LiDAR", // untranslated
    etrs: "ETRS89 (ellipsoid)", // untranslated
    bpvNote: "✓ Matches cave survey stations and entrance altitudes in Bpv.", // untranslated
    etrsNote: "⚠ Raw raster ~41.6 m higher than sea level.", // untranslated
    downloading: "Downloading DMR 5.0...", // untranslated
    download: "Download & View Terrain", // untranslated
    system: "System:", // untranslated
    range: "Elevation range:", // untranslated
    saveTitle: "Save downloaded GeoTIFF and World File to PC", // untranslated
    save: "Save .tif + .tfw to PC", // untranslated
  },
  project: {
    noCanvas: "Canvas not found!", // untranslated
    recordError: "Error starting recording", // untranslated
    shareIframe: "Share as iframe", // untranslated
    share: "Share", // untranslated
    downloadTexture: "Download texture with calibration", // untranslated
    texture: "Texture", // untranslated
    downloadDmr5: "Download DMR 5.0 GeoTIFF and World file (.tfw)", // untranslated
    presentation: "Presentation & Recording", // untranslated
    recordDuration: "Record duration", // untranslated
    manual: "Manual", // untranslated
    recording: "Recording...", // untranslated
    record: "Record Presentation", // untranslated
  },
  sectionInfo: {
    close: "Close", // untranslated
    features: "Key functions & options:", // untranslated
    fullGuide: "Full User Guide", // untranslated
    understood: "Close", // untranslated
    infoAndGuide: "Information and guide: {0}", // untranslated
    info: "Info: {0}", // untranslated
  },
  surfacePanel: {
    none: "none", // untranslated
    thinLines: "thin lines", // untranslated
    thin: "Thin", // untranslated
    thinShort: "thin", // untranslated
    thickLines: "thick lines", // untranslated
    thick: "Thick", // untranslated
    thickShort: "thick", // untranslated
    opacity: "Surface opacity", // untranslated
    opacityTitle: "Surface opacity (0.05 – 1.0)", // untranslated
    showAltitudes: "Show altitudes", // untranslated
    srcZbgisOrtho: "WMS: Orthophoto (ZBGIS GKÚ)", // untranslated
    srcFreemapOrtho: "XYZ: Orthophoto (Freemap)", // untranslated
    srcZbgisShade: "WMS: DMR5 shaded relief (ZBGIS GKÚ)", // untranslated
    srcGeology: "WMS: Geological map (ŠGÚDŠ)", // untranslated
    textureOpacity: "Opacity", // untranslated
    resolution: "Resolution / zoom", // untranslated
    autoLow: "Auto low", // untranslated
    autoMedium: "Auto medium", // untranslated
    autoHigh: "Auto high", // untranslated
    autoMax: "Auto maximum", // untranslated
    left: "Left", // untranslated
    right: "Right", // untranslated
    up: "Up", // untranslated
    down: "Down", // untranslated
    resetTextureOffset: "Reset texture offset", // untranslated
    load: "Load", // untranslated
    calibrationFile: "Calibration file", // untranslated
    surfaceTexture: "Surface texture image", // untranslated
    caveCalibration: "Cave calibration (X, Y, Z)", // untranslated
    resetPosition: "Reset position", // untranslated
    surfaceCalibration: "Surface calibration (X, Y, Z)", // untranslated
    resetSurfaceCalibration: "Reset surface calibration", // untranslated
    terrainGizmo: "3D Terrain Gizmo", // untranslated
    terrainGizmoHint: "Activates 3D transformation arrows directly above the terrain in the scene for real-time alignment.", // untranslated
    offset: "Offset:", // untranslated
    addTiff: "Add TIFF surface", // untranslated
    selectTif: "Select .tif", // untranslated
    tfwTip: "Tip: If you have a .tfw file, load it for precise positioning.", // untranslated
    loadTfw: "Load .tfw", // untranslated
    dropBoth: "Best results: drag and drop both tif and tfw together.", // untranslated
    downloadDmr5: "Download DMR 5.0 (GKÚ LiDAR)", // untranslated
    mapboxHint: "Dynamic 3D surface mesh and satellite imagery streamed from Mapbox for Engine v2.", // untranslated
    onlineSource: "Online source", // untranslated
    chooseOnline: "Choose online source…", // untranslated
    embeddedTexture: "Embedded texture (LOX)", // untranslated
    useEmbedded: "Use embedded", // untranslated
    localImage: "Local image (JPG/PNG)", // untranslated
    loaded: "Loaded", // untranslated
    useImage: "Use image", // untranslated
    chooseImage: "Choose image", // untranslated
    removeImage: "Remove image", // untranslated
    calibration: "Calibration (.txt)", // untranslated
    calibrationOn: "Active", // untranslated
    calibrationSaved: "Saved (unused)", // untranslated
    chooseTxt: "Choose TXT", // untranslated
    clearCalibration: "Clear calibration", // untranslated
    textureOffset: "Texture offset", // untranslated
  },
  viewPanel: {
    autoRotate: "Auto-rotate", // untranslated
    rotateSpeed: "Rotate speed", // untranslated
  },
  tiles: {
    done: "Done", // untranslated
    error: "Error", // untranslated
    downloading: "Downloading", // untranslated
    inspector: "Tile inspector", // untranslated
    clearCache: "Clear cache", // untranslated
    status: "Status", // untranslated
    source: "Source", // untranslated
    tiles: "Tiles", // untranslated
    cache: "Cache", // untranslated
    network: "Network", // untranslated
    fallback: "Fallback", // untranslated
    output: "Output", // untranslated
    noDownload: "No active download", // untranslated
    idle: "Idle", // untranslated
  },
  depthVisual: {
    vertical: "à l'aplomb",
    closest: "surface la plus proche (3D)",
    combined: "à l'aplomb / plus proche",
    surface: "Surface",
    verticalSuffix: "(vertical):", // untranslated
  },
  tectonicVisual: {
    dip: "Dip", // untranslated
    dipDir: "Dip Dir", // untranslated
    area: "Area", // untranslated
  },
  crs: {
    unknown: "Unknown / no model", // untranslated
    noModel: "No model loaded.", // untranslated
    sjtsk: "S-JTSK (Krovak)", // untranslated
    sjtskDesc: "Cave is surveyed in national S-JTSK frame (grid convergence vs UTM: {0}°). Surface will be reprojected to S-JTSK.", // untranslated
    utm: "GPS (ETRS89-TM34 / UTM)", // untranslated
    utmDesc: "Cave is surveyed via GPS in UTM 34N. DMR 5.0 surface matches 1:1 without rotation.", // untranslated
    wgs84: "WGS84 (geographic degrees)", // untranslated
    wgs84Desc: "Coordinates are in WGS84 decimal degrees.", // untranslated
    local: "Local survey frame", // untranslated
  },
  cardinal: {
    points16: "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW", // untranslated
  },
  pointShape: {
    square: "Square", // untranslated
    sphere: "Sphere", // untranslated
    diamond: "Diamond", // untranslated
    hex: "Hex", // untranslated
    surfel: "Surfel (Disk)", // untranslated
  },
  crsNote: {
    localEntrance: "Entrance lacks absolute GPS/S-JTSK coordinates. Terrain will be anchored to entrance using entered GPS.", // untranslated
    localNoEntrance: "Model lacks absolute georeferencing and entrance tag. Terrain will be centered on model midpoint.", // untranslated
  },
  helpExtra: {
    society: "Slovak Speleological Society (SSS)", // untranslated
    lidarTitle: "LiDAR Point Cloud (Engine v2)", // untranslated
  },
  stationCard: {
    refEntranceGps: "entrance with GPS", // untranslated
    refEntrance: "entrance", // untranslated
    refPoint: "ref. point", // untranslated
  },
  errors: {
    pointsNotFound: "One or both points of the measurement were not found!", // untranslated
    unsupportedFormat: "Unsupported format: {0}. Use .lox, .3d, .plt, .ply, .stl or .tif", // untranslated
    emptyModel: "The file holds no survey legs, stations or point cloud.", // untranslated
    loadFailed: "Loading error: {0}", // untranslated
    noData: "The file holds no data.", // untranslated
    demoFailed: "Error loading the demo model: {0}", // untranslated
    tiffFailed: "Error loading the TIFF: {0}", // untranslated
  },
  dmr5Extra: {
    entranceAltitude: " ({0} m a.s.l.)", // untranslated
    systemBpv: "Bpv (m a.s.l., -{0} m)", // untranslated
  },
  mapTiles: {
    noCalibration: "Error: the surface has no S-JTSK calibration for map tiles", // untranslated
    downloading: "Downloading map tiles...", // untranslated
    downloadingFrom: "Downloading map tiles ({0})...", // untranslated
    downloadingZoom: "Downloading map tiles... zoom {0}, {1} tiles", // untranslated
    loadedWithErrors: "Map tiles loaded ({0}/{1}, {2} errors)", // untranslated
    loaded: "Map tiles loaded", // untranslated
    failed: "Error: the map tiles could not be downloaded ({0})", // untranslated
  },
  splayWalls: {
    starting: "Generating 3D cave walls (Splay SDF)... Please wait.", // untranslated
    progress: "Generating 3D cave walls (Splay SDF)... {0}%", // untranslated
    done: "Splay SDF walls generated ({0} triangles in {1}s)", // untranslated
    failed: "Error generating the Splay SDF walls: {0}", // untranslated
    workerFailed: "Splay SDF worker error: {0}", // untranslated
  },
  terrainExport: {
    title: "Exporter le terrain",
    surface: "Terrain",
    crs: "Système de coordonnées confirmé",
    unknown: "Choisir le SCR ; aucune reprojection",
    x: "Première colonne (depuis 0)",
    y: "Première ligne (depuis 0)",
    width: "Nombre de colonnes",
    height: "Nombre de lignes",
    reset: "Terrain entier",
    image: "Image",
    shade: "Relief ombré",
    texture: "Texture actuelle",
    tiff: "GeoTIFF recadré",
    jpg: "JPG recadré",
    therion: "Therion : TH + TXT + JPG (ZIP)",
    busy: "Exportation…",
    done: "Fichier prêt",
    cancel: "Annuler l'exportation",
    save: "Télécharger le fichier préparé",
    missingCrs: "GeoTIFF et ZIP Therion désactivés : choisissez le SCR ci-dessus. LOX ne fournit pas de SCR fiable.",
    invalidCrop: "Exportation désactivée : choisissez un recadrage valide de 2 × 2 à 4 millions de points.",
    missingTexture: "Texture indisponible : choisissez le relief ombré ou attendez le chargement.",
    saveHint: "Si le téléchargement ne démarre pas automatiquement, utilisez ce lien.",
    hint: "Recadrage indépendant des coupes 3D, par échantillons de la grille chargée. Décalage du terrain inclus, celui de la grotte exclu.",
    rotated: "Grille ajustée : rectangle intérieur orienté au nord. JPG/Therion utilisent des pixels carrés ; les bords peuvent être recadrés.",
    error: "Échec de l'exportation",
    choose: "Confirmer le SCR du terrain et vérifier le référentiel vertical inconnu.",
    therionPair: "Therion : JPG + TXT séparés",
  },
  changelog: {
    current: "Survex .3d reader, embedding and a faster start", // untranslated
    current_1: "Survex .3d files (v3–v8) read correctly, with station names, entrances and anonymous points", // untranslated
    current_2: "Embedding by postMessage, with no token kept in the address", // untranslated
    current_3: "Google sign-in loads only when the share window opens, and the files follow the base address", // untranslated
    v2_5_27: "Fixes from an interface audit", // untranslated
    v2_5_27_1: "Labels of the closest surface and the vertical depth keep their size close up", // untranslated
    v2_5_27_2: "Passage profile texts translated and the measurement badge spaced", // untranslated
    v2_5_27_3: "A PNG export is confirmed and the guide's tabs wrap", // untranslated
    v2_5_26: "LOX walls passed as binary data only", // untranslated
    v2_5_26_1: "Walls are no longer copied twice from the background worker: faster opening and less memory", // untranslated
    v2_5_26_2: "The smoothed model, the profile analysis and the height legend read the binary data directly", // untranslated
    v2_5_25: "Smoother loading and turning of large models", // untranslated
    v2_5_25_1: "LOX walls are built in the background, without blocking the browser", // untranslated
    v2_5_25_2: "Turning the camera updates only the scale and the compass, not the whole interface", // untranslated
    v2_5_25_3: "Smooth download progress of the demo models and a lighter load on the graphics card", // untranslated
    v2_5_24: "Fast LOX loading and steadier graphics memory", // untranslated
    v2_5_24_1: "Large LOX models answer at once: the terrain fills in gradually and graphics memory leaks are fixed", // untranslated
    v2_5_24_2: "Only the walls, the survey line and the surface are on by default", // untranslated
    v2_5_24_3: "Turning the JPG texture off leaves the shaded terrain in view", // untranslated
    v2_5_23: "Background colour", // untranslated
    v2_5_23_1: "One colour or a gradient from top to bottom, under View & camera", // untranslated
    v2_5_22: "Appearance of LOX terrain", // untranslated
    v2_5_22_1: "Slope and every other style also work on a LOX height grid", // untranslated
    v2_5_21: "Textures and export for Therion", // untranslated
    v2_5_21_1: "Clearer texture sources and a tile inspector folded by default", // untranslated
    v2_5_21_2: "Separate JPG and TXT files from one crop", // untranslated
    v2_5_20: "Appearance of GeoTIFF terrain", // untranslated
    v2_5_20_1: "Slope as the default style, with more styles under Shaded model", // untranslated
    v2_5_19: "Accessibility and a faster start", // untranslated
    v2_5_19_1: "An accessible guide: focus stays in the dialog, Escape closes it and focus returns", // untranslated
    v2_5_19_2: "A compass operable from the keyboard, the TIFF file choice fixed and a link that skips the navigation", // untranslated
    v2_5_19_3: "The 3D analysis and the GeoTIFF decoder load only when needed, not on the start page", // untranslated
    badgeCurrent: "Current", // untranslated
    v2_5_18: "Readable contour altitudes and surface export", // untranslated
    v2_5_18_1: "Contour altitudes keep a constant size and are chosen from the current view", // untranslated
    v2_5_18_2: "Clearly coloured GeoTIFF, JPG and Therion ZIP exports with a manual download link", // untranslated
    v2_4_22: "Removal of SSAO and a tidier interface", // untranslated
    v2_4_22_1: "Ambient Occlusion (SSAO) removed entirely — it had no real use and kept looking too dark", // untranslated
    v2_4_22_2: "Internal work labels removed from captions (e.g. \"(2A)\", \"(2C)\", \"(3C)\")", // untranslated
    v2_4_22_3: "The Splay switch now hides or shows the rays and their end dots together", // untranslated
    v2_4_20: "The model no longer darkens when the camera stops", // untranslated
    v2_4_20_1: "The real cause: wall transparency (75 % by default) switched on when the camera stopped and the dark background showed through", // untranslated
    v2_4_20_2: "New default: wall transparency 100 % (opaque) — the model no longer darkens by itself", // untranslated
    v2_4_20_3: "The \"Wall opacity\" slider stays available for those who want transparency", // untranslated
    v2_4_19: "Ambient Occlusion (SSAO) — lighter and more precise", // untranslated
    v2_4_19_1: "The background/sky no longer darkens with SSAO on (background depth detection fixed)", // untranslated
    v2_4_19_2: "Flat darkening of the terrain and the model removed — shading is now relative to distance and works at small and large scales", // untranslated
    v2_4_19_3: "A gentler default effect (lower intensity and radius, higher minimum brightness)", // untranslated
    v2_4_18: "Wall transparency and an independent organic model", // untranslated
    v2_4_18_1: "A new \"Wall opacity\" control (slider 10 – 100 %)", // untranslated
    v2_4_18_2: "The Organic / Smoothed model works independently of \"Show walls\"", // untranslated
    v2_4_18_3: "SK/EN/FR/DE translation added for the new item", // untranslated
    v2_4_17: "Camera, tectonics, interface & WMS maps", // untranslated
    v2_4_17_1: "Perspective ↔ orthographic camera switch in the top bar, for axonometry", // untranslated
    v2_4_17_2: "A new three-tab side panel (Cave / Terrain / Analysis)", // untranslated
    v2_4_17_3: "3-point structural geology and tectonics measurement (dip, strike, normal and 3D plane)", // untranslated
    v2_4_17_4: "Interactive 3D picking directly on the cave walls (LOX scraps)", // untranslated
    v2_4_17_5: "The official GKÚ ZBGIS WMS service through a CORS & SSL bypass proxy", // untranslated
    v2_4_17_6: "LiDAR 2D plan map with a worker, point editing and point cloud shapes", // untranslated
    v2_2_0: "STL and cave wall rendering", // untranslated
    v2_2_0_1: "Binary and ASCII STL models supported", // untranslated
    v2_2_0_2: "STL models use the same modes as cave walls", // untranslated
    v2_2_0_3: "Floor, ceiling and section work for STL the same way as for PLY", // untranslated
    v2_1_0: "Parting line and stabilisation", // untranslated
    v2_1_0_1: "New floor and ceiling segmentation through the geometric centre", // untranslated
    v2_1_0_2: "More precise floor, ceiling and section modes for mesh models", // untranslated
    v2_1_0_3: "Type clean-up and faster data transfer between the worker and the interface", // untranslated
    v2_0_2: "Interface and NextGen integration", // untranslated
    v2_0_2_1: "The NextGen engine is wired directly into the Cave walls section", // untranslated
    v2_0_2_2: "The sidebar shows the controls that fit the active engine", // untranslated
    v2_0_2_3: "Wireframe and contours work independently of the other layers", // untranslated
  },
  gizmo: {
    axes: "V H J",
  },
  units: {
    asl: "m a.s.l.", // untranslated
  }
};
