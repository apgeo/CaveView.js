import { Color, EventDispatcher, FogExp2, MathUtils, Matrix3, Matrix4, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, LinearSRGBColorSpace } from '../Three';
import {
	FACE_SCRAPS, FACE_WALLS, FACE_MODEL, FEATURE_BOX, FEATURE_ENTRANCES, FEATURE_ENTRANCE_DOTS, FEATURE_GRID, FEATURE_STATIONS, FEATURE_TERRAIN, FEATURE_TRACES,
	LABEL_STATION, LABEL_STATION_COMMENT, LEG_CAVE, LEG_SPLAY, LEG_DUPLICATE, LEG_SURFACE, LM_NONE, LM_SINGLE, MOUSE_MODE_TRACE_EDIT, SURVEY_WARNINGS,
	VERSION, VIEW_ELEVATION_E, VIEW_ELEVATION_N, VIEW_ELEVATION_S, VIEW_ELEVATION_W,  VIEW_NONE, VIEW_PLAN,
} from '../core/constants';

import { CameraManager } from './CameraManager';
import { CameraMove } from './CameraMove';
import { CaveLoader } from '../loaders/CaveLoader';
import { Cfg } from '../core/Cfg';
import { CommonTerrain } from '../terrain/CommonTerrain';
import { ExportGltf } from './ExportGltf';
import { HUD } from '../hud/HUD';
import { LightingManager } from './LightingManager';
import { LiveMarkers } from './LiveMarkers';
import { SurveyTrails } from './SurveyTrails';
import { Materials } from '../materials/Materials';
import { ModelSource } from '../core/ModelSource';
import { OrbitControls } from '../ui/OrbitControls';
import { PointerControls } from '../ui/PointerControls';
import { PublicFactory } from '../public/PublicFactory';
import { RenderUtils } from '../core/RenderUtils';
import { Snapshot } from './Snapshot';
import { StationMediaOverlay } from '../ui/StationMediaOverlay';
import { StationMediaMarkers } from '../ui/StationMediaMarkers';
import { StationMark } from '../ui/StationMark';
import { Survey } from './Survey';
import { ViewState } from './ViewState';
import { WebTerrain } from '../terrain/WebTerrain';
import { WorkerPoolCache } from '../core/WorkerPool';

class CaveViewer extends EventDispatcher {

	constructor ( domID, configuration ) {

		super();
		console.log( 'CaveView v' + VERSION );

		const container = document.getElementById( domID );

		if ( ! container ) throw new Error( `No container DOM object [${domID}] available` );

		this.container = container;

		const cfg = new Cfg( configuration );

		// the element put into fullscreen when the viewer's fullscreen is asked for: the
		// container itself unless the configuration names another, which a host uses to
		// take controls of its own around the viewer into fullscreen with it

		const fullscreenElement = resolveFullscreenElement( cfg.value( 'fullscreenElement', null ) );

		// target with css for fullscreen on small screen devices
		container.classList.add( 'cv-container' );
		container.style.backgroundColor = cfg.themeColorCSS( 'background' );

		// How large the viewer is being displayed, which is a question about its container
		// and not about the screen: a viewer set beside an article, or in one pane of an
		// application, is small on the largest of screens. What is laid out over the model
		// - the dials, the toolbar, the pictures of a station - is laid out for the size
		// the model has, so the size is named once, here, and each of those asks for it.
		//
		// 'large', 'medium' or 'small' by the width of the container, at widths the
		// configuration may set (sizeClasses: { medium: 1000, small: 600 } - a container
		// narrower than `medium` is medium, narrower than `small` is small). `mobile` is
		// the other question, about the device: a screen as narrow as the stylesheet's own
		// narrow layout. The container is given a class for each (cv-size-<name>,
		// cv-mobile), for a stylesheet to follow.

		const sizeLimits = Object.assign( { medium: 1000, small: 600 }, cfg.value( 'sizeClasses', {} ) );
		const mobileQuery = ( typeof window.matchMedia === 'function' ) ? window.matchMedia( '(max-width: 767px)' ) : null;

		let sizeClass = 'large';
		let mobile = false;

		function updateSizeClass () {

			const width = container.clientWidth;

			// a container that is not laid out has no size to be classed by, and keeps the
			// class it had: it is not displayed, and is measured again when it is

			const next = ( width === 0 ) ? sizeClass : ( width < sizeLimits.small ) ? 'small' : ( width < sizeLimits.medium ) ? 'medium' : 'large';
			const nextMobile = ( mobileQuery !== null && mobileQuery.matches );

			const changed = ( next !== sizeClass || nextMobile !== mobile );

			sizeClass = next;
			mobile = nextMobile;

			[ 'large', 'medium', 'small' ].forEach( name => container.classList.toggle( `cv-size-${name}`, name === sizeClass ) );
			container.classList.toggle( 'cv-mobile', mobile );

			return changed;

		}

		updateSizeClass();


		const ctx = {
			cfg: cfg,
			container: container,
			workerPools: new WorkerPoolCache ( cfg ),
			glyphStringCache: new Map(),
			materials: null,
			viewer: this,
			renderUtils: new RenderUtils()
		};

		this.ctx = ctx;

		const materials = new Materials( this );

		ctx.materials = materials;

		// the capture session open, if any - see beginCapture(). It is declared ahead of the
		// renderer because the renderer is set up by functions that consult it.

		let capture = null;

		// a click on the walls reported to the host - see the surfacePicking property

		let surfacePicking = false;

		let renderer = new WebGLRenderer( { antialias: true, alpha: true } );

		renderer.outputColorSpace = LinearSRGBColorSpace;

		resetRenderer();

		updatePixelRatio();

		renderer.clear();
		renderer.autoClear = false;

		container.appendChild( renderer.domElement );

		const fog = new FogExp2( cfg.themeColorCSS( 'background' ), 0.0025 );

		const scene = new Scene();
		scene.fog = fog;
		scene.name = 'CV.Viewer';

		const cameraManager = new CameraManager( ctx, renderer, scene );

		// setup lighting
		const lightingManager = new LightingManager( ctx, scene );

		// setup controllers
		const controls = new OrbitControls( cameraManager, renderer.domElement, this );

		this.getControls = function () { return controls; };

		controls.maxPolarAngle = cfg.themeAngle( 'maxPolarAngle' );
		controls.addEventListener( 'change', onCameraMoved );
		controls.addEventListener( 'end', onCameraMoveEnd );

		const cameraMove = new CameraMove( controls, onCameraMoved );
		this.cameraMove = cameraMove;

		// a reader who has asked the system for less motion - the prefers-reduced-motion
		// media query - is taken to the end of each camera move in one frame rather than
		// flown there, and is not auto rotated. The query is watched, so a change of the
		// setting while the viewer is displayed is honoured.

		const motionQuery = ( typeof window.matchMedia === 'function' ) ? window.matchMedia( '(prefers-reduced-motion: reduce)' ) : null;

		if ( motionQuery !== null ) {

			cameraMove.setReducedMotion( motionQuery.matches );
			motionQuery.addEventListener( 'change', onMotionPreference );

		}

		Object.defineProperty( this, 'reducedMotion', {
			get() { return motionQuery !== null && motionQuery.matches; }
		} );

		const moveEndEvent = { type: 'moved', cameraManager: cameraManager };
		const pointerControls = new PointerControls( ctx, renderer.domElement );
		const liveMarkers = new LiveMarkers( ctx, renderer.domElement );
		const surveyTrails = new SurveyTrails( ctx );

		let publicFactory = null;

		const mouse = new Vector2();
		const raycaster = new Raycaster();

		raycaster.layers.enableAll();
		raycaster.params.Points.threshold = 20;

		let terrain = null;
		let survey = null;

		// see the stationLabelScale property. A configuration that gives something other
		// than a size is not a reason to draw no names at all: it is warned of and the
		// theme's size stands.

		const validStationLabelScale = x => ( typeof x === 'number' && Number.isFinite( x ) && x > 0 );

		let stationLabelScale = cfg.value( 'stationLabelScale', 1 );

		if ( ! validStationLabelScale( stationLabelScale ) ) {

			console.warn( 'a station label scale must be a number greater than zero' );
			stationLabelScale = 1;

		}

		let useFog = false;

		let renderRequired = true;
		let clipped = false;

		// preallocated tmp objects

		const __v = new Vector3();
		const __p = new Vector3();
		const self = this;

		let savedView = null;
		let mouseOver = false;

		// the camera move a focus call is waiting on - see settlePendingMove()
		let pendingMove = null;

		// the media overlay, created by the first setStationMedia() call - see below
		let stationMedia = null;
		// the markers at the stations holding pictures, while setStationMediaMarkers( true ) - see below
		let stationMediaSource = null;
		let stationMediaMarkers = null;

		// the host's crosshair over a station, created by the first markStation() call - see below
		let stationMark = null;

		// the stations of the loaded model by the last name of each, for resolveStationName(),
		// built on first use for the survey it was built from
		let stationIndex = null;
		let stationIndexSurvey = null;

		// event handler
		window.addEventListener( 'resize', onResize );

		Object.defineProperties( this, {

			'mouseOver': {
				get() { return mouseOver; }
			},

			'reset': {
				set() { setupView( false ); }
			},

			'surveyLoaded': {
				get() { return ( survey !== null ); }
			},

			'terrain': {
				get() { return cameraManager.testCameraLayer( FEATURE_TERRAIN ); },
				set: loadTerrain,
				enumerable: true
			},

			'stationLabelOver': {
				get() { return pointerControls.getStationNameLabelMode(); },
				set: x => { pointerControls.setStationNameLabelMode( x ); },
				enumerable: true
			},

			// how large the names of the stations and the comments on them are written, as a
			// multiple of the size the theme gives for each kind of station. A survey names
			// every station by its whole path, and a busy passage at the theme's size is a
			// wall of text over the legs it names: an application sets this down for such a
			// survey, or offers its reader a control for it. It belongs to the viewer and
			// not to a model, so it is kept as models are cleared and loaded - and it is not
			// among the view settings a reader saves as their default, which would let one
			// reader's press decide the size for a page that set its own.

			'stationLabelScale': {
				get() { return stationLabelScale; },
				set( x ) {

					if ( ! validStationLabelScale( x ) ) {

						console.warn( 'a station label scale must be a number greater than zero' );
						return;

					}

					if ( x === stationLabelScale ) return;

					stationLabelScale = x;

					survey?.getFeature( LABEL_STATION )?.setScale( x );

					self.dispatchEvent( { type: 'change', name: 'stationLabelScale' } );

					renderView();

				}
			},

			// the markers an application maintains are kept as models are cleared and
			// loaded, so whether they are labelled is kept with them rather than being
			// among the view settings that each model is displayed with

			'liveMarkerLabels': {
				get() { return liveMarkers.getLabels(); },
				set( x ) {

					liveMarkers.setLabels( x );
					self.dispatchEvent( { type: 'change', name: 'liveMarkerLabels' } );

				}
			},

			// a marker is labelled with a block of lines rather than with the single name a
			// station is labelled with, so its text is drawn smaller than the text of the
			// model's own labels, and a backing is drawn behind the block so that it can be
			// read over the line work of the survey. Both belong to the markers for the same
			// reason as above, and either can be set back to what a marker looked like
			// without it: a size of null is the size the labels of the model are drawn at.

			// how long a marker takes to travel between two stations. An application
			// replaying a log faster than it happened sets this down, and an application
			// scrubbing one sets it to zero so that a marker is placed rather than sent.

			'liveMarkerMoveTime': {
				get() { return liveMarkers.getMoveTime(); },
				set( x ) {

					liveMarkers.setMoveTime( x );
					self.dispatchEvent( { type: 'change', name: 'liveMarkerMoveTime' } );

				}
			},

			'liveMarkerLabelSize': {
				get() { return liveMarkers.getLabelSize(); },
				set( x ) {

					liveMarkers.setLabelSize( x );
					self.dispatchEvent( { type: 'change', name: 'liveMarkerLabelSize' } );

				}
			},

			'liveMarkerLabelBacking': {
				get() { return liveMarkers.getLabelBacking(); },
				set( x ) {

					liveMarkers.setLabelBacking( x );
					self.dispatchEvent( { type: 'change', name: 'liveMarkerLabelBacking' } );

				}
			},

			'terrainShading': {
				get() { return terrain !== null ? terrain.shadingMode : null; },
				set: stateSetter( setTerrainShadingMode, 'terrainShading'),
				enumerable: true
			},

			'hasTerrain': {
				get() { return !! terrain; }
			},

			'hasRealTerrain': {
				get() { return ( terrain && ! terrain.isFlat ); }
			},

			'terrainAttributions': {
				get() { return terrain !== null ? terrain.attributions : []; }
			},

			'terrainDirectionalLighting': {
				get() { return ( lightingManager.lightingMode !== LM_NONE ); },
				set: x => { lightingManager.lightingMode = x ? LM_SINGLE : LM_NONE; },
				enumerable: true
			},

			'terrainLightingMode': {
				get() { return lightingManager.lightingMode; },
				set: stateSetter( mode => { lightingManager.lightingMode = mode; }, 'terrainLightingMode' ),
				enumerable: true
			},

			'terrainShadingModes': {
				get() { return terrain !== null ? terrain.terrainShadingModes : {}; }
			},

			'terrainTileSet': {
				get() { return terrain?.tileSet.bind( terrain ); }
			},

			'terrainDatumShift': {
				get() { return !! terrain?.activeDatumShift; },
				set: stateSetter( x => { terrain?.applyDatumShift( x ); }, 'terrainDatumShift' ),
				enumerable: true
			},

			'terrainDatumShiftValue': {
				get() { return Math.round( terrain.datumShift ); },
				set: stateSetter( x => { terrain.datumShift = x; }, 'terrainDatumShiftValue' )
			},

			'terrainOpacity': {
				get() { return ( terrain !== null ) ? terrain.getOpacity() : 0; },
				set: stateSetter( x => { terrain?.setOpacity( x ); }, 'terrainOpacity' ),
				enumerable: true
			},

			'shadingMode': {
				get() { return survey?.caveShading; },
				set: stateSetter( mode => survey.setShadingMode( mode, false ), 'shadingMode' ),
				enumerable: true
			},

			'hideMode': {
				get() { return survey?.hideMode; },
				set: x => { survey.setHideMode( x ); renderView(); },
				enumerable: true
			},

			'flatShading': {
				get() { return survey?.wallsMode; },
				set: x => { survey.setWallsMode( x ); renderView(); },
				enumerable: true
			},

			'route': {
				get() { return survey?.getRoutes().setRoute; },
				set: x => { survey.getRoutes().setRoute = x; }
			},

			'routeNames': {
				get() { return survey?.getRoutes().getRouteNames(); },
			},

			'surfaceShading': {
				get() { return survey?.surfaceShading; },
				set: stateSetter( mode => survey.setSurfaceShading( mode ), 'surfaceShading' ),
				enumerable: true
			},

			'duplicateShading': {
				get() { return survey?.duplicateShading; },
				set: stateSetter( mode => survey.setDuplicateShading( mode ), 'duplicateShading' ),
				enumerable: true
			},

			'cameraType': {
				get() { return cameraManager.mode; },
				set: stateSetter( mode => cameraManager.setCamera( mode, controls.target ), 'cameraType' ),
				enumerable: true
			},

			'eyeSeparation': {
				get() { return cameraManager.eyeSeparation; },
				set: stateSetter( x => { cameraManager.eyeSeparation = x; }, 'eyeSeparation' )
			},

			'view': {
				get() { return VIEW_PLAN; },
				set: stateSetter( setViewMode, 'view' ),
				enumerable: true
			},

			'cursorHeight': {
				get() { return materials.cursorHeight; },
				set: stateSetter( x => { materials.cursorHeight = x; }, 'cursorHeight' )
			},

			'linewidth': {
				get() { return ( materials.linewidth - 1 ) / 10; },
				set: stateSetter( x => { materials.linewidth = x * 10 + 1; }, 'linewidth' ),
				enumerable: true
			},

			'scaleLinewidth': {
				get() { return materials.scaleLinewidth; },
				set: stateSetter( x => { materials.scaleLinewidth = !! x; }, 'scaleLinewidth' )
			},

			'maxDistance': {
				get() { return ( survey === null ) ? 0 :  survey.getMaxDistance(); }
			},

			'maxHeight': {
				get() { return ( survey === null ) ? 0 : survey.limits.max.z; }
			},

			'minHeight': {
				get() { return ( survey === null ) ? 0 : survey.limits.min.z; }
			},

			'section': {
				get() { return ( survey === null ) ? null : survey.selection.getNode(); },
				set: stateSetter( selectSection, 'section' )
			},

			'sectionByName': {
				get: () => survey?.selection.getName(),
				set: name => { selectSection( survey.selection.getByName( name ) ); }
			},

			'popup': {
				set: x => { pointerControls.setPopup( x ); }
			},

			'highlight': {
				set: stateSetter( node => survey.highlightSelection( node ), 'highlight' )
			},

			'polarAngle': {
				get() { return controls.getPolarAngle(); },
				set: x => { cameraMove.setPolarAngle( x ); }
			},

			'azimuthAngle': {
				set: x => { cameraMove.setAzimuthAngle( x ); }
			},

			// a click or a tap on the model's walls - its scraps, the walls built from its
			// passage dimensions, an imported model - is reported as a 'surface' event
			// with the point under the pointer. Off unless a host asks for it.

			'surfacePicking': {
				get() { return surfacePicking; },
				set( x ) { surfacePicking = !! x; },
				enumerable: true
			},

			'editMode': {
				get() { return pointerControls.getEditMode(); },
				set: stateSetter( x => { pointerControls.setEditMode( x ); }, 'editMode' )
			},

			'setPOI': {
				set: stateSetter( () => cameraMove.start( true ), 'setPOI' )
			},

			'HUD': {
				get() { return hud.getVisibility(); },
				set: x => { hud.setVisibility( x ); },
				enumerable: true
			},

			'cut': {
				set: cutSection
			},

			'zScale': {
				get() { return survey?.zScale; },
				set: stateSetter( x => { survey.zScale = x; }, 'zScale' ),
				enumerable: true
			},

			'autoRotate': {

				// an auto rotation asked for during a capture session is the one resumed when
				// it ends: while it is open the camera moves only as the frames ask

				get() { return ( capture === null ) ? controls.autoRotate : capture.autoRotate; },
				set: stateSetter( x => {

					if ( capture === null ) {

						cameraMove.setAutoRotate( !! x );

					} else {

						capture.autoRotate = !! x;

					}

				}, 'autoRotate' )
			},

			'wheelTilt': {
				get() { return controls.wheelTilt; },
				set( x ) {
					controls.wheelTilt = !! x;
					self.dispatchEvent( { type: 'change', name: 'wheelTilt' } );
				},
				enumerable: true
			},

			'svxControlMode': {
				get() { return controls.svxControlMode; },
				set( x ) {
					controls.svxControlMode = !! x;
					// force refresh of help tab
					self.dispatchEvent( { type: 'newCave', name: 'newCave' } );
				},
				enumerable: true
			},

			'zoomToCursor': {
				get() { return controls.zoomToCursor; },
				set( x ) {
					controls.zoomToCursor = !! x;
					self.dispatchEvent( { type: 'change', name: 'zoomToCursor' } );
				},
				enumerable: true
			},

			'autoRotateSpeed': {
				get() { return controls.autoRotateSpeed / 11; },
				set: stateSetter( setAutoRotateSpeed, 'autoRotateSpeed' )
			},

			'fullscreen': {
				get: isFullscreen,
				set: setFullscreen
			},

			'fullscreenElement': {
				get() { return fullscreenElement; }
			},

			// see updateSizeClass(). Read only: the size is the container's, and an
			// application that wants another gives the container another.

			'sizeClass': {
				get() { return sizeClass; }
			},

			'mobile': {
				get() { return mobile; }
			},

			'fog': {
				get() { return useFog; },
				set: stateSetter( setFog, 'fog' ),
				enumerable: true
			},

			'isClipped': {
				get() { return clipped; }
			},

			'maxSnapshotSize': {
				get() {
					if ( renderer === null ) return 0; // disposed - see renderView()

					const context = renderer.getContext();
					return context.getParameter( context.MAX_RENDERBUFFER_SIZE );
				}
			},

			'focalLength': {
				get() { return cameraManager.focalLength; },
				set: setFocalLength,
				enumerable: true
			}
		} );

		enableLayer( FEATURE_BOX,       'box' );
		enableLayer( FEATURE_ENTRANCES, 'entrances' );
		enableLayer( FEATURE_ENTRANCE_DOTS, 'entrance_dots' );
		enableLayer( FEATURE_STATIONS,  'stations' );
		enableLayer( FEATURE_TRACES,    'traces' );
		enableLayer( FEATURE_GRID,      'grid' );
		enableLayer( FACE_SCRAPS,       'scraps' );
		enableLayer( FACE_MODEL,        'model' );
		enableLayer( FACE_WALLS,        'walls' );
		enableLayer( LEG_CAVE,          'legs' );
		enableLayer( LEG_SPLAY,         'splays' );
		enableLayer( LEG_SURFACE,       'surfaceLegs' );
		enableLayer( LEG_DUPLICATE,     'duplicateLegs' );
		enableLayer( LABEL_STATION,     'stationLabels' );
		enableLayer( LABEL_STATION_COMMENT, 'stationComments' );
		enableLayer( SURVEY_WARNINGS,     'warnings' );

		container.addEventListener( 'pointerover', onPointerOver );
		container.addEventListener( 'pointerleave', onPointerLeave );

		fullscreenElement.addEventListener( 'fullscreenchange', onFullscreenChange );
		fullscreenElement.addEventListener( 'webkitfullscreenchange', onFullscreenChange );

		this.addEventListener( 'change', viewChanged );

		cfg.addEventListener( 'colors', () => {

			container.style.backgroundColor = cfg.themeColorCSS( 'background' );

			if ( capture === null ) {

				renderer.setClearColor( cfg.themeColor( 'background' ), 0.0 );

			} else {

				// the frames of a capture stay opaque, on the background they were asked
				// for or on the new one, and the viewer is left on the new one when it ends

				capture.clearColor.copy( cfg.themeColor( 'background' ) );
				capture.clearAlpha = 0.0;

				if ( capture.background === null ) renderer.setClearColor( cfg.themeColor( 'background' ), 1.0 );

			}

			if ( survey ) survey.refreshColors();

			renderView();

		} );

		function onMotionPreference ( event ) {

			cameraMove.setReducedMotion( event.matches );

			// a rotation under way is the motion the reader has just asked to be spared

			if ( event.matches && controls.autoRotate ) self.autoRotate = false;

		}

		function onPointerOver () { mouseOver = true; }

		function onPointerLeave () { mouseOver = false; }

		function viewChanged( event ) {

			if ( survey !== null && event.name === 'splays' ) {

				survey.stations.setSplaysVisibility( self.splays );

			}

			// the kind of camera is part of the view - see getViewpoint()

			if ( event.name === 'cameraType' ) signalViewpoint();

		}

		const hud = new HUD( this, renderer );

		const caveLoader = new CaveLoader( ctx );

		hud.getProgressDial( 0 ).watch( caveLoader );

		const viewState = new ViewState( cfg, this );

		this.renderView = renderView;

		onResize();

		function enableLayer ( layerTag, name ) {

			Object.defineProperty( self, name, {
				get() { return cameraManager.testCameraLayer( layerTag ); },
				set( x ) {

					if ( cameraManager.setCameraLayer( layerTag, x ) ) {

						self.dispatchEvent( { type: 'change', name: name } );

					}

					renderView();
				},
				enumerable: true
			} );

			const hasName = 'has' + name.substr( 0, 1 ).toUpperCase() + name.substr( 1 );

			Object.defineProperty( self, hasName, {
				get() { return survey ? survey.hasFeature( layerTag ) : false; }
			} );

		}

		function stateSetter ( modeFunction, name ) {

			return function ( newMode ) {

				modeFunction( isNaN( newMode ) ? newMode : Number( newMode ) );

				self.dispatchEvent( { type: 'change', name: name, value: newMode } );

				renderView();

			};

		}

		function resetRenderer () {

			if ( renderer === null ) return; // disposed - see renderView()

			renderer.setSize( container.clientWidth, container.clientHeight );
			renderer.setPixelRatio( window.devicePixelRatio );
			renderer.setClearColor( cfg.themeColor( 'background' ), 0.0 );
			renderer.setClearAlpha( 0.0 );
			renderer.setRenderTarget( null );

		}

		function updatePixelRatio() {

			// the media query this listens to fires after dispose() as readily as before it

			if ( renderer === null ) return;

			const pr = window.devicePixelRatio;

			// the renderer draws at the capture's density while a session is open, and is
			// returned to the screen's - the new one - when it ends

			if ( capture === null ) {

				renderer.setPixelRatio( pr );

			} else {

				capture.pixelRatioChanged = true;

			}

			matchMedia( `(resolution: ${pr}dppx)` ).addEventListener( 'change', updatePixelRatio, { once: true } );

		}

		function resolveFullscreenElement ( option ) {

			if ( option === null || option === undefined ) return container;

			const element = ( typeof option === 'string' ) ? document.getElementById( option ) : option;

			if ( ! element || ! ( element instanceof Element ) ) {

				console.warn( 'CaveView: the fullscreenElement option names no element - the container is used' );
				return container;

			}

			return element;

		}

		// true while the class alone is displaying the viewer large: from the moment the
		// viewer sets it, which is before the browser is asked for anything, until the
		// document names a fullscreen element. Where the browser refuses - in a frame that
		// is not allowed fullscreen, say - it never does, and what the stylesheet does with
		// the class is all there is. Until the document speaks nothing but this says that
		// the element is covering the page, and that the next request to leave, or a
		// dispose, is what has to uncover it - whether or not the browser has answered yet.

		let fullscreenByClassOnly = false;

		// what has become of a request the browser has yet to answer. It answers some time
		// after the call that asked has returned, and by then the host may have taken the
		// request back or disposed the viewer: a fullscreen granted to a request that
		// nobody is waiting for any more is left again as it arrives.

		const REQUEST_NONE = 0;
		const REQUEST_ASKED = 1;
		const REQUEST_TAKEN_BACK = 2;

		let fullscreenRequest = REQUEST_NONE;

		// Covering the window by the class alone takes a stylesheet rule that fixes the element
		// to the window, and that is not enough where an ancestor of the element holds it: a
		// transform, a filter, a perspective, a containment or a will-change makes the ancestor
		// the box a fixed element is placed in, and an ancestor that starts a stacking context
		// of its own keeps the element under whatever of the page is stacked above it - a
		// theme's fixed header over an article with an entrance animation is the common case.
		// No rule set on the element can get out of either, so for as long as the class alone
		// is covering the window an element with such an ancestor is moved to the end of the
		// document's body, a placeholder keeping its place, and put back when it stops. An
		// element with no such ancestor is left where it is, keeping what the host's
		// stylesheet gives it through its ancestors.

		let displaced = null;

		function holdsFixedDescendants ( element ) {

			const style = getComputedStyle( element );

			return (
				style.transform !== 'none' ||
				style.perspective !== 'none' ||
				style.filter !== 'none' ||
				( style.backdropFilter ?? 'none' ) !== 'none' ||
				/paint|layout|strict|content/.test( style.contain ?? '' ) ||
				/transform|perspective|filter/.test( style.willChange ?? '' ) ||
				( style.containerType ?? 'normal' ) !== 'normal' ||
				( style.position !== 'static' && style.zIndex !== 'auto' ) ||
				Number( style.opacity ) < 1 ||
				style.isolation === 'isolate' ||
				( style.mixBlendMode ?? 'normal' ) !== 'normal'
			);

		}

		function coverWindow () {

			if ( displaced !== null || ! fullscreenElement.isConnected ) return;

			const body = document.body;

			let held = false;

			for ( let ancestor = fullscreenElement.parentElement; ancestor !== null && ancestor !== body && ancestor !== document.documentElement; ancestor = ancestor.parentElement ) {

				if ( holdsFixedDescendants( ancestor ) ) {

					held = true;
					break;

				}

			}

			if ( ! held || body === null ) return;

			const placeholder = document.createComment( ' the place of a CaveView element covering the window ' );
			const focused = fullscreenElement.contains( document.activeElement ) ? document.activeElement : null;

			fullscreenElement.parentNode.insertBefore( placeholder, fullscreenElement );
			body.appendChild( fullscreenElement );

			displaced = placeholder;

			// an element taken out of the document loses the focus: the control the reader
			// pressed keeps it

			if ( focused !== null && document.activeElement !== focused ) focused.focus( { preventScroll: true } );

		}

		function uncoverWindow () {

			if ( displaced === null ) return;

			const placeholder = displaced;
			const focused = fullscreenElement.contains( document.activeElement ) ? document.activeElement : null;

			displaced = null;

			// the host may have taken the place away meanwhile, with what held it: the
			// element then leaves the document, as it would have with its place

			if ( placeholder.parentNode !== null ) {

				placeholder.parentNode.replaceChild( fullscreenElement, placeholder );

			} else {

				fullscreenElement.remove();

			}

			if ( focused !== null && focused.isConnected && document.activeElement !== focused ) focused.focus( { preventScroll: true } );

		}

		function reportFullscreen () {

			onResize();
			self.dispatchEvent( { type: 'change', name: 'fullscreen' } );

		}

		function stopListeningForFullscreen () {

			fullscreenElement.removeEventListener( 'fullscreenchange', onFullscreenChange );
			fullscreenElement.removeEventListener( 'webkitfullscreenchange', onFullscreenChange );

		}

		function exitFullscreen () {

			if ( document.fullscreenElement ) {

				document.exitFullscreen();

			} else if ( document.webkitFullscreenElement ) {

				if ( document.webkitExitFullscreen ) {

					document.webkitExitFullscreen();

				} else if ( document.webkitCancelFullScreen ) {

					document.webkitCancelFullScreen();

				}

			}

		}

		function onFullscreenRefused () {

			fullscreenRequest = REQUEST_NONE;

			// disposed while the browser was deciding: this was the answer the listeners
			// were kept for - see dispose()

			if ( renderer === null ) {

				stopListeningForFullscreen();
				return;

			}

			// taken out of the state again meanwhile, or in a fullscreen that came some
			// other way

			if ( ! fullscreenByClassOnly ) return;

			// the class stays, and is now known to be all there will be: the size and the
			// state are reported as a change of fullscreen would have reported them

			coverWindow();
			reportFullscreen();

		}

		function isFullscreen () {

			if ( fullscreenByClassOnly ) return true;

			// the document says which element is in fullscreen where the API exists. The
			// comparison of the container with the window is kept only for a browser
			// without it: on its own it could not tell a container the host had sized to
			// the window from one in fullscreen.

			if ( 'fullscreenElement' in document ) return document.fullscreenElement === fullscreenElement;
			if ( 'webkitFullscreenElement' in document ) return document.webkitFullscreenElement === fullscreenElement;

			return (
				window.innerHeight === container.clientHeight &&
				window.innerWidth === container.clientWidth
			);

		}

		function onFullscreenChange () {

			const large = document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

			if ( large === fullscreenElement && fullscreenRequest !== REQUEST_NONE ) {

				// the browser's answer to the viewer's own request

				const takenBack = ( fullscreenRequest === REQUEST_TAKEN_BACK );

				fullscreenRequest = REQUEST_NONE;

				if ( renderer === null ) stopListeningForFullscreen();

				if ( takenBack ) {

					// granted after the host had taken the request back, or disposed the
					// viewer: nobody is left who wants it, or who could leave it later

					exitFullscreen();
					return;

				}

			}

			// disposed, and still listening only for that answer

			if ( renderer === null ) return;

			// a fullscreen that did come - asked for by the viewer, or by the host itself
			// after the viewer was refused - is the document's to report from here on

			if ( large !== null ) fullscreenByClassOnly = false;

			if ( isFullscreen() ) {

				fullscreenElement.classList.add( 'toggle-fullscreen' );

			} else {

				fullscreenElement.classList.remove( 'toggle-fullscreen' );
				uncoverWindow();

			}

			reportFullscreen();

		}

		function setFullscreen ( targetState ) {

			if ( isFullscreen() === targetState ) return;

			if ( targetState ) {

				// with another element of the page in fullscreen there is nothing to ask the
				// browser for, and the class set on its own would cover what that element is
				// displaying with nothing left to take it off again

				if ( ( document.fullscreenElement ?? document.webkitFullscreenElement ?? null ) !== null ) return;

				// the class is set before the browser is asked, and counts as covering the
				// page from here: a stylesheet that displays the element large by the class
				// already does, whatever the browser goes on to answer

				fullscreenElement.classList.add( 'toggle-fullscreen' );
				fullscreenByClassOnly = true;

				if ( fullscreenRequest !== REQUEST_NONE ) {

					// taken back and asked for again before the browser had answered the
					// first time: that answer serves

					fullscreenRequest = REQUEST_ASKED;
					return;

				}

				if ( document.fullscreenElement === null && typeof fullscreenElement.requestFullscreen === 'function' ) {

					// a browser that refuses says so by rejecting, where it answers at all

					const request = fullscreenElement.requestFullscreen();

					if ( request !== undefined ) {

						fullscreenRequest = REQUEST_ASKED;
						request.catch( onFullscreenRefused );

					}

				} else if ( document.webkitFullscreenElement === null && typeof fullscreenElement.webkitRequestFullscreen === 'function' ) {

					fullscreenElement.webkitRequestFullscreen();

				} else {

					// a browser with nothing to ask - a phone's that gives fullscreen to a
					// video alone - leaves the class as all there is from the start, and
					// no answer will come to report it

					coverWindow();
					reportFullscreen();

				}

			} else {

				fullscreenElement.classList.remove( 'toggle-fullscreen' );

				if ( fullscreenByClassOnly ) {

					// there is no fullscreen to leave, and so no event to come: the size
					// and the state are reported from here. A request still with the
					// browser is taken back, so that what it may yet grant is not kept.

					fullscreenByClassOnly = false;

					if ( fullscreenRequest === REQUEST_ASKED ) fullscreenRequest = REQUEST_TAKEN_BACK;

					uncoverWindow();
					reportFullscreen();
					return;

				}

				exitFullscreen();

			}

		}

		function setAutoRotateSpeed ( speed ) {

			controls.autoRotateSpeed = Math.max( Math.min( speed, 1.0 ), -1.0 ) * 11;

		}

		function setTerrainShadingMode ( mode ) {

			if ( terrain === null ) return;

			terrain.setShadingMode( mode, renderView );

			if ( terrain.isTiled ) terrain.zoomCheck( cameraManager );

		}


		function setupTerrain ( newTerrain ) {

			if ( newTerrain.isLoaded ) {

				terrain = newTerrain;

				terrain.setup( renderer, scene, survey );

				if ( terrain.isTiled ) {

					terrain.addEventListener( 'progress', onEnd );
					terrain.watch( self );

				}

			}

			setScale();
			setupView( true );

		}

		function setFocalLength( f ) {

			const fChange = f / cameraManager.focalLength;

			cameraManager.focalLength = f;

			// adjust camera position to maintain view
			controls.scaleDolly( fChange );

		}

		function onCameraMoved () {

			if ( survey === null ) return;

			cameraMoved();

			signalViewpoint();

		}

		function cameraMoved () {

			lightingManager.setRotation( cameraManager.getRotation() );

			if ( cameraManager.activeCamera.isOrthographicCamera ) {

				ctx.materials.scale =  cameraManager.activeCamera.zoom * survey.scale.z;

			}

			renderView( true );

		}

		// A change of the view is signalled by a 'viewpoint' event - see getViewpoint() -
		// when it is one the application did not make itself: the reader turning, tilting,
		// zooming or moving the model, one of the viewer's own views or controls, an auto
		// rotation, a move to a station. A view the application sets - by setViewpoint(),
		// setCameraAngles() or setView(), and so the view a model is first displayed in -
		// is not: none of those draws until all of it is set, and what is not drawn is not
		// signalled. An application keeping two viewers in step sets the view of one from
		// the event of the other, and is not told of its own doing in return.

		const viewpointEvent = { type: 'viewpoint' };

		function signalViewpoint () {

			if ( ! renderRequired || capture !== null || survey === null ) return;

			self.dispatchEvent( viewpointEvent );

		}

		function setViewMode ( mode ) {

			const targetAxis = __v;

			switch ( mode ) {

			case VIEW_NONE:

				return;

			case VIEW_PLAN:

				targetAxis.set( 0, 0, -1 );

				break;

			case VIEW_ELEVATION_N:

				targetAxis.set( 0, 1, 0 );

				break;

			case VIEW_ELEVATION_S:

				targetAxis.set( 0, -1, 0 );

				break;

			case VIEW_ELEVATION_E:

				targetAxis.set( 1, 0, 0 );

				break;

			case VIEW_ELEVATION_W:

				targetAxis.set( -1, 0, 0 );

				break;

			default:

				console.warn( 'invalid view mode specified: ', mode );
				return;

			}

			cameraMove.prepare( survey.getWorldBoundingBox(), targetAxis );
			cameraMove.start( renderRequired );

		}

		function setFog ( enable ) {

			useFog = enable;
			fog.density = useFog ? 0.0025 : 0;

		}

		this.addOverlay = function ( name, overlayProvider ) {

			CommonTerrain.addOverlay( ctx, name, overlayProvider );

		};

		this.addFormatters = function ( stationFormatter ) {

			pointerControls.formatters.station = stationFormatter;

		};

		function cutSection () {

			const selection = survey.selection;

			if ( selection.isEmpty() || selection.isStation() ) return;

			settlePendingMove( new Error( 'cancelled' ) );

			cameraMove.cancel();

			survey.remove( terrain );
			survey.cutSection( selection.getNode() );

			// grab a reference to prevent survey being destroyed in clearView()
			const cutSurvey = survey;

			savedView = viewState.getState();

			// reset view
			self.clearView();

			clipped = true;

			loadSurvey( cutSurvey );

			// move to plan view - required to set zoom limits atm
			cameraMove.prepare( survey.getWorldBoundingBox(), __v.set( 0, 0, -1 ) );
			cameraMove.start( false );

		}

		function selectSection ( node ) {

			if ( node.isStation() ) {

				if ( pointerControls.getEditMode() === MOUSE_MODE_TRACE_EDIT ) {

					pointerControls.selectTraceStation( node );

				} else {

					survey.selectStation( node );

					cameraMove.preparePoint( survey.getWorldPosition( node.clone() ) );

				}

			} else {

				survey.selectSection( node );

				settlePendingMove( new Error( 'cancelled' ) );

				cameraMove.cancel();
				cameraMove.prepare( survey.selection.getWorldBoundingBox() );

				if ( survey.selection.isEmpty() ) cameraMove.start( renderRequired );

			}

		}

		function onResize () {

			if ( renderer === null ) return; // disposed - see renderView()

			// the size a capture session draws at was fixed when it began, from the size the
			// container had then: a resize while it is open is carried out when it ends

			if ( capture !== null ) {

				capture.resizePending = true;
				return;

			}

			// adjust the renderer to the new canvas size
			const w = container.clientWidth;
			const h = container.clientHeight;

			// a container that is not displayed - a hidden tab, a collapsed pane - measures nothing,
			// and nothing is not a size: fitted to it, an orthographic camera is left with a zoom of
			// 0, which the next resize at a real size turns into NaN, and the viewer comes back with
			// nothing drawn. The last real size is kept instead. Shown again at that size, nothing
			// has changed; shown at another, the host says so the way it says any resize.

			if ( w === 0 || h === 0 ) return;

			renderer.setSize( w, h );

			// settled before anything is told of the new size, so that whatever lays itself
			// out for the size reads the class of the size it is being told of

			const sizeClassChanged = updateSizeClass();

			self.dispatchEvent( { type: 'resized', name: 'rts', 'width': w, 'height': h } );

			if ( sizeClassChanged ) self.dispatchEvent( { type: 'change', name: 'sizeClass' } );

			renderView();

		}

		this.addPlugin = function ( plugin ) {

			new plugin( ctx, renderer, scene );

		};

		this.clearView = function () {

			if ( renderer === null ) return; // disposed - see renderView()

			// clear the current cave model, and clear the screen
			renderer.clear();

			hud.setVisibility( false );

			// terminate all running workers (tile loading/wall building etc)
			ctx.workerPools.terminateActive();

			if ( terrain && terrain.isTiled ) {

				terrain.unwatch( self );

			}

			scene.remove( survey );

			controls.enabled = false;

			survey  = null;
			terrain = null;

			cameraManager.resetCameras();

			controls.reset();

			this.dispatchEvent( { type: 'clear' } );

		};

		this.loadSource = function ( source, section = null ) {

			caveLoader.loadSource( source, section ).then(
				surveyData => {

					// the viewer was disposed while the survey was being read, or its
					// coordinate system looked up: there is nothing left to display it in

					if ( renderer === null ) return;

					onResize();

					try {

						loadSurvey( new Survey( ctx, surveyData ) );

					} catch ( e ) {

						alert( e );

					}

				},
				error => {

					// a load that fails after the viewer was disposed - as it does when what
					// it was working with has been let go of - has nobody left to tell

					if ( renderer === null ) return;

					alert( `Failed loading cave information: ${error}.`);
					this.clearView();

				}

			);

			clipped = ( section !== null && section !== '' );

		};

		this.loadCave = function ( file, section ) {

			this.loadSource( new ModelSource( [ file ], false ), section );

		};

		this.loadCaves = function ( files ) {

			this.loadSource( ModelSource.makeModelSourceFiles( files ) );

		};

		this.setView = function ( properties ) {

			// don't render until all settings made.

			renderRequired = false;

			Object.assign( this, properties );

			renderRequired = true;

			renderView();

		};

		this.saveView = function () {

			viewState.saveState();

		};

		this.resetView = function () {

			viewState.clear();
			this.setView( viewState.getDefaultState() );

		};

		this.getView = function () {

			return viewState.getState();

		};

		function setupView ( final ) {

			if ( savedView === null ) {

				self.setView( viewState.getDefaultState() );

			} else {

				self.setView( savedView );

			}

			if ( final ) {

				savedView = null;
				// signal any listeners that we have a new cave

				self.dispatchEvent( { type: 'newCave', name: 'newCave', survey: survey } );

				controls.setLimits( survey.combinedLimits.getSize( __v ) );

			}

		}

		function loadSurvey ( newSurvey ) {

			// only render after first SetupView()
			renderRequired = false;

			survey = newSurvey;

			hud.getProgressDial( 1 ).watch( survey );

			setScale();

			materials.flushCache();
			publicFactory = new PublicFactory( survey );

			scene.addStatic( survey );
			scene.matrixAutoUpdate = false;

			controls.enabled = true;

			survey.getRoutes().addEventListener( 'changed', onSurveyChanged );
			survey.addEventListener( 'changed', onSurveyChanged );

			self.dispatchEvent( { type: 'newSurvey', name: 'newSurvey', survey: survey, publicFactory: publicFactory } );

			// the stations to mark are looked up in the model, so a new one is marked again

			if ( stationMediaMarkers !== null ) stationMediaMarkers.refresh();

			// have we got built in terrain
			let terrain = survey.terrain;

			if ( terrain !== null ) {

				setupTerrain( terrain );

			} else if ( navigator.onLine ) {

				terrain = new WebTerrain( ctx, survey, setupTerrain );

				hud.getProgressDial( 0 ).watch( terrain );

				setupView( false );

			} else {

				setupView( true );

			}

		}

		function onEnd ( event ) {

			if ( event.name === 'end' ) renderView();

		}

		function onSurveyChanged ( /* event */ ) {

			survey.setShadingMode( survey.caveShading );

		}

		function loadTerrain ( mode ) {

			if ( terrain !== null ) {

				terrain.setVisibility( mode );

				cameraManager.setCameraLayer( FEATURE_TERRAIN, mode );

				self.dispatchEvent( { type: 'change', name: 'terrain' } );

				renderView();

			}

		}

		function renderView ( autorotate = false ) {

			// a disposed viewer has nothing to draw with. A host does not always make
			// dispose() its last call: a resize observer, an animation frame or a late
			// event handler of its own can still ask for a frame, and that is nothing to
			// do rather than an exception.

			if ( renderer === null || ! renderRequired || renderer.xr.isPresenting ) return;

			// ignore render requests if we are autorotating so don't need
			// extra render calls

			if ( controls.autoRotate && ! autorotate ) return;

			// while a capture session is open the one frame drawn is the one captureFrame()
			// asks for: anything else would be drawn over the frame being captured, and the
			// state a frame is drawn from is the application's to settle before asking

			if ( capture !== null && ! capture.drawing ) return;

			renderer.clear();

			if ( survey !== null ) {

				survey.update( cameraManager, controls.target );

				// the labels of the markers are set clear of one another for the view about
				// to be drawn
				liveMarkers.arrangeLabels( cameraManager.activeCamera );

				if ( useFog ) materials.setFog( true );

				cameraManager.activeRenderer();

			}

			if ( useFog ) materials.setFog( false );

			hud.renderHUD();

			// anything anchored to a position in the model is placed from the camera
			// matrices the frame was rendered with, rather than from those of the one
			// before it, which would leave it a frame behind the model while the view moves

			if ( stationMedia !== null ) stationMedia.reposition();
			if ( stationMediaMarkers !== null ) stationMediaMarkers.reposition();
			if ( stationMark !== null ) stationMark.reposition();

		}

		this.selectSection = selectSection;
		this.resetRenderer = resetRenderer;
		this.renderView = renderView;
		this.resize = onResize;

		// a move of a single frame - the only kind a reader who prefers reduced motion is
		// given - ends inside the call that starts it. A caller that returns a promise has
		// its listener in place before it moves; one that only says the end of its move is
		// signalled by 'moved' has told its host to listen after the call has returned,
		// which for such a move would be after the only signal there was. Such a caller
		// holds the signal while it starts the move, and gives it once it has returned.

		let moveEndHeld = false;
		let moveEndDue = false;

		function onCameraMoveEnd () {

			if ( moveEndHeld ) {

				moveEndDue = true;
				return;

			}

			self.dispatchEvent( moveEndEvent );

		}

		function holdMoveEnd () {

			moveEndHeld = true;

		}

		function releaseMoveEnd () {

			moveEndHeld = false;

			if ( ! moveEndDue ) return;

			// due until it is given: anything that settles or abandons a move before then
			// gives it first - see settlePendingMove() - so that the end of this move is
			// never taken for the end of the next one

			queueMicrotask( giveMoveEndDue );

		}

		function giveMoveEndDue () {

			if ( ! moveEndDue ) return;

			moveEndDue = false;

			if ( renderer !== null ) self.dispatchEvent( moveEndEvent );

		}

		function setScale () {

			const range = survey.combinedLimits.getSize( __v );

			let hScale = Math.min( container.clientWidth / range.x, container.clientHeight / range.y );

			if ( hScale === Infinity ) hScale = 1;

			// scaling to compensate distortion introduced by projection ( x and y coords only ) - approx only
			const vScale = hScale * survey.scaleFactor;

			survey.setScale( hScale, vScale );

			hud.setScale( vScale );

		}

		this.getMouse = function ( x, y ) {

			const boundingRect = container.getBoundingClientRect();

			mouse.set(
				( ( x - boundingRect.left ) / container.clientWidth ) * 2 - 1,
				- ( ( y - boundingRect.top ) / container.clientHeight ) * 2 + 1
			);

			return mouse;

		};

		this.getStationUnderMouse = function ( mouse, station ) {

			if ( survey === null ) return null;

			this.setRaycaster( raycaster, mouse );

			const hit = raycaster.intersectObject( survey.stations, false )[ 0 ];

			return ( hit !== undefined ) ? survey.getWorldPosition( station.copy( hit.station ) ) : null;

		};

		// the point of the model's walls under a point of the screen, as the reader sees
		// them: only surfaces that are displayed are hit, and the nearest of them is the
		// one taken. The point is given in the coordinates the coordinates() of a station
		// are given in, and the normal of the surface hit in the same axes (east, north,
		// up), facing whichever way the surface was built to face. Null where the pointer
		// is over no wall.

		const surfaceRaycaster = new Raycaster();
		const __toSurvey = new Matrix4();
		const __normalMatrix = new Matrix3();

		surfaceRaycaster.layers.enableAll();

		const SURFACE_FEATURES = [ [ FACE_SCRAPS, 'scraps' ], [ FACE_WALLS, 'walls' ], [ FACE_MODEL, 'model' ] ];

		this.pickSurface = function ( x, y ) {

			if ( survey === null ) return null;

			this.setRaycaster( surfaceRaycaster, this.getMouse( x, y ) );

			let best = null;

			for ( const [ tag, name ] of SURFACE_FEATURES ) {

				if ( ! cameraManager.testCameraLayer( tag ) ) continue;

				const feature = survey.getFeature( tag );

				if ( feature === undefined || ! displayed( feature ) ) continue;

				const hit = surfaceRaycaster.intersectObject( feature, true ).find( h => displayed( h.object ) );

				if ( hit !== undefined && ( best === null || hit.distance < best.hit.distance ) ) best = { hit, name };

			}

			if ( best === null ) return null;

			const hit = best.hit;

			survey.updateWorldMatrix( true, false );

			const local = survey.worldToLocal( hit.point.clone() );
			const point = survey.getGeographicalPosition( local );

			let normal = null;

			if ( hit.face ) {

				// from the object hit into the survey's own frame, which is the model's
				// axes before the vertical exaggeration and the display scale

				__toSurvey.copy( survey.matrixWorld ).invert().multiply( hit.object.matrixWorld );
				__normalMatrix.getNormalMatrix( __toSurvey );

				const n = hit.face.normal.clone().applyMatrix3( __normalMatrix ).normalize();
				normal = { x: n.x, y: n.y, z: n.z };

			}

			return {
				point: { x: point.x, y: point.y, z: point.z },
				normal: normal,
				feature: best.name,
				distance: hit.distance
			};

			// an object and every one it is part of is visible

			function displayed ( object ) {

				for ( let o = object; o !== null && o !== survey; o = o.parent ) {

					if ( ! o.visible ) return false;

				}

				return true;

			}

		};

		this.setRaycaster = function ( raycaster, mouse ) {

			raycaster.setFromCamera( mouse, cameraManager.activeCamera );

		};

		this.getLegStats = function ( type ) {

			const legs = survey.getFeature( type );

			return ( legs !== undefined ) ? legs.stats : {
				legs: 0,
				legLength: 0,
				minLegLength: 0,
				maxLegLength: 0
			};

		};

		this.getMetadata = function () {

			return survey.metadata;

		};

		this.getGLTFExport = function ( selection, options, callback ) {

			new ExportGltf( ctx, survey, selection, options, callback );

		};

		this.getSurveyTree = function () {

			return survey.surveyTree;

		};

		this.getStation = function ( path ) {

			const node = survey.surveyTree.getByPath( path );

			if ( node && node.isStation() && node.connections > 0 ) {

				return publicFactory.getStation( node );

			} else {

				return null;

			}

		};

		// a reference identifies a station or survey section by name, as a dotted path
		// or as an array of path components - see Tree.getByRef()

		function getNodeByRef ( ref ) {

			return ( survey === null ) ? null : survey.surveyTree.getByRef( ref );

		}

		function refName ( ref ) {

			return Array.isArray( ref ) ? ref.join( '.' ) : String( ref );

		}

		// a section of the survey named by a reference, or null where it names a station
		// or nothing at all

		function getSectionByRef ( ref ) {

			const node = getNodeByRef( ref );

			return ( node === null || node.isStation() ) ? null : node;

		}

		// The colour a section of the survey is drawn in where the model is coloured by
		// survey, as a CSS colour: the one given with the file the section came from,
		// where one was given, and otherwise the one the viewer chose for it - so that an
		// application naming the parts of a model beside it names each by the colour it is
		// drawn in, whoever chose it. Null with no survey loaded, for a reference that names
		// no section, and for a section outside the part of the survey that is selected,
		// which is drawn in the colour of what is not selected.

		// Hide a section of the survey, or show it again: its legs, its stations and
		// their labels, its entrances, and its walls, with those of every section within
		// it. A section is named by a reference, as a station is. A section is drawn when
		// neither it nor a section it lies within is hidden. Returns false, and changes
		// nothing, with no survey loaded or for a reference that names no section. A
		// change is signalled by a 'change' event named 'hiddenSections'.

		this.setSectionVisible = function ( ref, visible ) {

			const node = getSectionByRef( ref );

			if ( node === null || node === survey.surveyTree.root ) return false;

			if ( survey.setSectionVisibility( node, visible !== false ) ) hiddenSectionsChanged();

			return true;

		};

		// show every hidden section again, or - given a reference to a section - every
		// one that is that section or lies within it

		this.showAllSections = function ( ref ) {

			if ( survey === null ) return false;

			let top;

			if ( ref !== undefined && ref !== null ) {

				top = getSectionByRef( ref );

				if ( top === null ) return false;

			}

			if ( survey.showSections( top ) ) hiddenSectionsChanged();

			return true;

		};

		// the sections that are hidden, each as the names on its path from the top of the
		// tree - which is a reference to it

		this.getHiddenSections = function () {

			if ( survey === null ) return [];

			return survey.getHiddenSections().map( node => {

				const names = [];

				for ( let n = node; n !== null && n.parent !== null; n = n.parent ) names.unshift( n.name );

				return names;

			} );

		};

		function hiddenSectionsChanged () {

			self.dispatchEvent( { type: 'change', name: 'hiddenSections' } );

			renderView();

		}

		// The extent of a section of the survey: the least box that holds its stations,
		// as { min, max } with an x, y and z each, in the coordinates the survey was made
		// in - those the coordinates() of a station are given in. With a label on each
		// file of a source it is the extent of each file, from which an application can
		// tell two files that lie over one another from two whose coordinates have nothing
		// to do with each other. Null with no survey loaded, for a reference that names no
		// section, and for a section with no station in it.

		this.getSectionBounds = function ( ref ) {

			const node = getSectionByRef( ref );

			if ( node === null || node.boundingBox.isEmpty() ) return null;

			// two corners of a box in the coordinates of the display are not quite the
			// least and the greatest of it in those of the survey, where the one is a
			// projection of the other

			const a = survey.getGeographicalPosition( node.boundingBox.min );
			const b = survey.getGeographicalPosition( node.boundingBox.max );

			return {
				min: { x: Math.min( a.x, b.x ), y: Math.min( a.y, b.y ), z: Math.min( a.z, b.z ) },
				max: { x: Math.max( a.x, b.x ), y: Math.max( a.y, b.y ), z: Math.max( a.z, b.z ) }
			};

		};

		this.getSectionColor = function ( ref ) {

			const node = getSectionByRef( ref );

			if ( node === null ) return null;

			const colour = survey.getSectionColour( node );

			return ( colour === undefined ) ? null : '#' + colour.getHexString();

		};

		// Draw legs of the cave each in a colour the application gives: an array of
		// { from, to, color }, where from and to are references to the stations at its ends,
		// in either order, and color a CSS colour. Every other leg is drawn in the colour of
		// what is not selected. The option dashed draws the lines broken. The model is then in
		// the shading SHADING_CUSTOM, until another is chosen; choosing that one again brings
		// the colours back, and null takes them away and restores the shading there was. They
		// belong to the model loaded, and go with it. A leg naming a station the model does not
		// have is passed over. Returns how many of the model's legs were coloured, null with no
		// survey loaded.

		this.setLegColors = function ( legs, { dashed = false } = {} ) {

			if ( survey === null ) return null;

			const colours = new Map();
			const stations = new Map();

			// every station of a name, and not the one a path leads to: a survey may have the name
			// of a station beside it, and a file may give one name to several stations

			if ( legs !== null ) survey.stations.forEach( station => {

				const name = station.getPath();

				if ( stations.has( name ) ) stations.get( name ).push( station ); else stations.set( name, [ station ] );

			} );

			const named = ref => {

				const node = stations.get( refName( ref ) ) ?? getNodeByRef( ref );

				return Array.isArray( node ) ? node : node?.isStation() ? [ node ] : [];

			};

			const given = legs === null ? null : legs.flatMap( leg => {

				const from = named( leg.from );
				const to = named( leg.to );

				// a name so common tells no leg from another

				if ( from.length * to.length > 256 ) return [];

				if ( ! colours.has( leg.color ) ) colours.set( leg.color, new Color( leg.color ) );

				const colour = colours.get( leg.color );

				// of the pairs only those that a leg joins are drawn

				return from.flatMap( a => to.map( b => ( { from: a, to: b, colour } ) ) );

			} );

			const count = survey.setLegColours( given, dashed );

			self.dispatchEvent( { type: 'change', name: 'shadingMode', value: survey.caveShading } );

			renderView();

			return count;

		};

		// settle the move a focus call is waiting on, if any. Cancelling a move ends it
		// at its own target, signalling an end that cannot be told from an arrival, so a
		// move that is abandoned part way is settled before anything cancels it.

		function settlePendingMove ( error ) {

			// the end of a move already made, whose signal has yet to be given, is given
			// before anything is done about the next one

			giveMoveEndDue();

			if ( pendingMove !== null ) pendingMove( error );

		}

		function runCameraMove ( moveFunction ) {

			if ( capture !== null ) {

				return Promise.reject( new Error( 'the camera cannot be moved while a capture session is open' ) );

			}

			// an auto rotation, or a move already in flight, stops a new move being
			// prepared, and an auto rotation never ends by itself. Both are stopped
			// before the listener is added below, so that the end of the abandoned
			// move is not mistaken for the end of the new one.

			settlePendingMove( new Error( 'superseded' ) );

			if ( self.autoRotate ) self.autoRotate = false;

			cameraMove.cancel();

			return new Promise( ( resolve, reject ) => {

				let settled = false;

				function settle ( error ) {

					settled = true;
					pendingMove = null;

					self.removeEventListener( 'moved', onMoved );

					if ( error === undefined ) {

						resolve();

					} else {

						reject( error );

					}

				}

				function onMoved () {

					settle();

				}

				// a move short enough to complete in a single frame signals its end
				// before start() returns, so listen before moving

				self.addEventListener( 'moved', onMoved );

				moveFunction();

				if ( settled ) return;

				// a move that is not required - the camera already has the position
				// and orientation asked for - never runs and so never signals an end

				if ( ! cameraMove.isRunning() ) {

					settle();
					return;

				}

				// the move is only now the one in flight: marking it as pending any
				// earlier would let a cancellation made by moveFunction() itself, while
				// preparing this very move, settle it as abandoned

				pendingMove = settle;

			} );

		}

		this.focusStation = function ( ref, options ) {

			if ( survey === null ) return Promise.reject( new Error( 'No survey loaded' ) );

			const node = getNodeByRef( ref );

			if ( node === null || ! node.isStation() ) {

				return Promise.reject( new Error( `No station [${refName( ref )}] in the loaded survey` ) );

			}

			const highlight = ( options?.highlight !== false );
			const popup = options?.popup;
			const animate = ( options?.animate === true );

			// keepView: centre the station without turning the model, so a reader who has
			// chosen a view keeps looking from that direction. Off by default, so every
			// existing caller sees exactly the behaviour it saw before.
			const keepView = ( options?.keepView === true );

			// span: a close-up - the width of the survey, in metres, to take in about the
			// station. It moves the camera as keepView does, and only ever nearer.
			const span = options?.span;

			if ( span !== undefined && ! ( typeof span === 'number' && span > 0 && isFinite( span ) ) ) {

				return Promise.reject( new Error( 'the span of a focus must be a finite number of metres above 0' ) );

			}

			return runCameraMove( () => {

				// the station is selected directly rather than through selectSection(),
				// which in trace edit mode marks a trace station instead of moving

				survey.selectStation( node );

				const focusTarget = survey.getWorldPosition( node.clone() );

				if ( span !== undefined ) {

					cameraMove.preparePointKeepingView( focusTarget, span * survey.scale.x );

				} else if ( keepView ) {

					cameraMove.preparePointKeepingView( focusTarget );

				} else {

					cameraMove.preparePoint( focusTarget );

				}

				self.highlight = highlight ? node : survey.surveyTree;

				// setting the popup to the survey tree closes any popup that is open, so
				// an unasked for popup is left as it is rather than closed by default

				if ( popup !== undefined ) self.popup = popup ? node : survey.surveyTree;

				cameraMove.start( true, animate );

			} ).then( () => {

				const pStation = publicFactory.getStation( node );

				// the camera has arrived, so the station is where the media strip expects
				// to find it. Media is displayed with the popup rather than instead of it:
				// the popup cannot hold images and the strip cannot hold the station data.

				if ( popup === true && stationMedia !== null ) stationMedia.show( pStation );

				return pStation;

			} );

		};

		this.focusSurvey = function ( ref, options ) {

			if ( survey === null ) return Promise.reject( new Error( 'No survey loaded' ) );

			const node = getNodeByRef( ref );

			if ( node === null || node.isStation() ) {

				return Promise.reject( new Error( `No survey section [${refName( ref )}] in the loaded survey` ) );

			}

			return runCameraMove( () => {

				selectSection( node );

				cameraMove.start( true, options?.animate === true );

			} );

		};

		/**
		 * Mark a station without moving the camera.
		 *
		 * options.popup opens (or closes) the station's popup as well, which matters
		 * after selecting a survey section: selecting a section replaces the station
		 * selection and closes any popup with it, so a caller that frames a section and
		 * then wants the station still marked needs both back, and neither should
		 * disturb a camera move already in flight.
		 */
		this.highlightStation = function ( ref, options ) {

			const node = getNodeByRef( ref );

			if ( node === null || ! node.isStation() ) return null;

			self.highlight = node;

			if ( options?.popup !== undefined ) {

				self.popup = options.popup ? node : survey.surveyTree;

			}

			return publicFactory.getStation( node );

		};

		this.clearHighlight = function () {

			if ( survey === null ) return;

			self.highlight = survey.surveyTree;

		};

		// Where a station is drawn, for a host that marks it with something of its own over
		// the model - a crosshair, a callout. The position is in pixels from the top left of
		// the container, as { x, y }. offset, in metres east, north and up, names a point
		// that far from the station instead, in the axes and units of the model (metres east,
		// north and up for a survey that is not reprojected): the far end of a splay, say (see
		// getStationSplays()). Null with no survey loaded, for a reference that names no
		// station, and for a point that is not on the screen - behind the camera or moved
		// off the view - so that what a host anchors to it goes with it rather than staying
		// pinned to the edge. Cheap enough to be asked once for every frame drawn.

		const __anchor = new Vector3();

		this.getStationScreenPosition = function ( ref, offset ) {

			if ( survey === null || renderer === null ) return null;

			const node = getNodeByRef( ref );

			if ( node === null || ! node.isStation() ) return null;

			__anchor.copy( node );

			if ( offset ) __anchor.add( __v.set( offset.x ?? 0, offset.y ?? 0, offset.z ?? 0 ) );

			__anchor.applyMatrix4( survey.matrixWorld ).project( cameraManager.activeCamera );

			if (
				__anchor.x < -1 || __anchor.x > 1 ||
				__anchor.y < -1 || __anchor.y > 1 ||
				__anchor.z < -1 || __anchor.z > 1
			) return null;

			return {
				x: ( __anchor.x + 1 ) / 2 * container.clientWidth,
				y: ( 1 - __anchor.y ) / 2 * container.clientHeight
			};

		};

		// The splays shot from a station, as the offset of the far end of each from the
		// station in metres east, north and up - what a host needs to point at one splay of
		// several, which has no name of its own. A splay is found from either of its ends,
		// since a file may record it in either direction, and from any station at the same
		// place. Empty for a station with no splays, and for a model with none at all; null
		// with no survey loaded and for a reference that names no station.

		this.getStationSplays = function ( ref ) {

			if ( survey === null ) return null;

			const node = getNodeByRef( ref );

			if ( node === null || ! node.isStation() ) return null;

			const splays = survey.getFeature( LEG_SPLAY );

			if ( splays === undefined ) return [];

			const vertices = splays.legVertices;
			const found = [];

			for ( let i = 0; i + 1 < vertices.length; i += 2 ) {

				const from = vertices[ i ];
				const to = vertices[ i + 1 ];

				let end = null;

				if ( from === node || from.equals( node ) ) end = to;
				else if ( to === node || to.equals( node ) ) end = from;

				if ( end !== null && ! end.equals( node ) ) {

					found.push( { x: end.x - node.x, y: end.y - node.y, z: end.z - node.z } );

				}

			}

			return found;

		};

		// A crosshair over a station, with a label beside it, for a host that sends a reader to a
		// place: the viewer's own highlight is a point in the model's colours, lost among the
		// stations about it once the camera is any distance away. It follows the station as the
		// model is turned and leaves the screen with it, and is taken away by clearStationMark()
		// and by loading another model. The camera is not moved - see showStation() for that.
		//
		// options.offset  a point that far from the station instead, as getStationScreenPosition()
		//                 takes it: the far end of a splay, say
		// options.label   the text beside the mark; the reference as a dotted name by default, and
		//                 none for an empty string
		//
		// Returns the Station object, or null - with no mark drawn and any earlier one taken
		// away - with no survey loaded and for a reference that names no station.

		this.markStation = function ( ref, options ) {

			// a disposed viewer has no container to draw in
			if ( renderer === null ) return null;

			const node = getNodeByRef( ref );

			if ( node === null || ! node.isStation() ) {

				self.clearStationMark();
				return null;

			}

			const offset = options?.offset ?? null;

			if ( offset !== null && ! [ offset.x ?? 0, offset.y ?? 0, offset.z ?? 0 ].every( Number.isFinite ) ) {

				throw new Error( 'the offset of a station mark is an object of x, y and z in the units of the model' );

			}

			if ( stationMark === null ) {

				stationMark = new StationMark( ctx, ( r, o ) => self.getStationScreenPosition( r, o ?? undefined ), () => self.reducedMotion );

			}

			const label = ( options?.label === undefined ) ? refName( ref ) : String( options.label ?? '' );

			stationMark.mark( ref, offset, label );

			return publicFactory.getStation( node );

		};

		this.clearStationMark = function () {

			if ( stationMark !== null ) stationMark.clear();

		};

		// what is marked, as { ref, offset, label }, or null

		this.getStationMark = function () {

			return ( stationMark === null ) ? null : stationMark.get();

		};

		// The name the loaded model has for a station named by a source that may see the survey
		// from another level: a model compiled from a parent survey adds a level to every name,
		// one compiled from inside it drops one, and a name written by somebody - a page's text,
		// a list of places, a survey's comments - may have been written against either. The
		// reference itself when it names a station of the model; otherwise the one station whose
		// path ends with the name, or that the name ends with, as an Array of path components.
		// Null with no survey loaded and when no station, or more than one, fits: the name is
		// never guessed between two stations.

		this.resolveStationName = function ( ref ) {

			if ( survey === null ) return null;

			const node = getNodeByRef( ref );

			if ( node !== null && node.isStation() ) return ref;

			const name = refName( ref );

			if ( stationIndex === null || stationIndexSurvey !== survey ) {

				stationIndex = new Map();
				stationIndexSurvey = survey;

				const walk = ( node, names ) => {

					if ( node.isStation() ) {

						const full = names.join( '.' );
						const last = full.slice( full.lastIndexOf( '.' ) + 1 );

						if ( ! stationIndex.has( last ) ) stationIndex.set( last, [] );

						stationIndex.get( last ).push( { full: full, names: names } );

					} else {

						node.children.forEach( child => walk( child, names.concat( [ child.name ] ) ) );

					}

				};

				walk( survey.surveyTree, [] );

			}

			const last = name.slice( name.lastIndexOf( '.' ) + 1 );

			const fits = ( stationIndex.get( last ) ?? [] ).filter( c => c.full.endsWith( '.' + name ) || name.endsWith( '.' + c.full ) );

			return ( fits.length === 1 ) ? fits[ 0 ].names.slice() : null;

		};

		// The splay of a station that best matches one measured from it - a splay has no name, so
		// a source that means one of several gives its length, compass bearing and clino: the
		// nearest in direction, and of two in about the same direction the nearer in length.
		// Returns { offset, angle, matched }: the offset of its far end, as getStationSplays()
		// gives it, the angle in degrees between its direction and the one measured, and whether
		// that is within SPLAY_MATCH_DEGREES - enough for declination and grid convergence, which
		// a measurement leaves out. Null when the station has no splays, with no survey loaded and
		// for a reference that names no station.

		const SPLAY_MATCH_DEGREES = 25;

		this.matchStationSplay = function ( ref, shot ) {

			const splays = self.getStationSplays( ref );

			if ( splays === null || splays.length === 0 ) return null;

			const azimuth = MathUtils.degToRad( shot?.compass ?? 0 );
			const clino = MathUtils.degToRad( shot?.clino ?? 0 );
			const length = shot?.length || 1;

			const want = new Vector3(
				length * Math.cos( clino ) * Math.sin( azimuth ),
				length * Math.cos( clino ) * Math.cos( azimuth ),
				length * Math.sin( clino )
			);

			const wantLength = want.length();
			const v = new Vector3();

			let best = null;

			for ( const splay of splays ) {

				v.set( splay.x, splay.y, splay.z );

				const angle = ( v.lengthSq() === 0 ) ? 180 : MathUtils.radToDeg( v.angleTo( want ) );
				const score = angle + 10 * Math.abs( Math.log( ( v.length() || 1e-6 ) / ( wantLength || 1e-6 ) ) );

				if ( best === null || score < best.score ) best = { offset: splay, angle: angle, score: score };

			}

			return { offset: best.offset, angle: best.angle, matched: best.angle <= SPLAY_MATCH_DEGREES };

		};

		// Fly to a place named by a host and mark it: the one call behind a list of places, or a
		// link in a page's text. The name is resolved as resolveStationName() resolves it; a name
		// that is a survey section rather than a station is framed by focusSurvey() instead, with
		// no mark. The mark is drawn at once, so it rides with the station while the camera flies.
		//
		// options.closeUp  true for a close-up of the station, false (the default) to centre it
		//                  at the distance the camera is at, keeping the direction it looks from
		// options.span     the width of the close-up, in metres (default 30); a close-up of a
		//                  splay's end is wide enough to take in the station it was shot from
		// options.splay    { length, compass, clino } of a splay shot from the station: the mark
		//                  goes on the far end of the splay of the model that best matches it
		// options.label    the text beside the mark, as markStation() takes it
		// options.popup    as focusStation() takes it (default false)
		//
		// Rejects only a span that is not a number of metres above 0. Otherwise it resolves,
		// with an Object whose kind is 'station', 'survey', 'none' (the
		// name is neither) or 'cancelled' (another move replaced the flight). For a station, name
		// is the dotted name the model has for it, station the Station object, and splay null or
		// 'matched', 'closest' (the nearest splay is further off than a match) or 'missing' (the
		// station has no splays), with angle the difference in degrees.

		this.showStation = function ( ref, options ) {

			const span = options?.span ?? 30;

			if ( ! ( typeof span === 'number' && span > 0 && isFinite( span ) ) ) {

				return Promise.reject( new Error( 'the span of a close-up must be a finite number of metres above 0' ) );

			}

			if ( survey === null || renderer === null ) return Promise.resolve( { kind: 'none' } );

			const resolved = self.resolveStationName( ref ) ?? ref;
			const node = getNodeByRef( resolved );

			if ( node === null ) {

				self.clearStationMark();
				return Promise.resolve( { kind: 'none' } );

			}

			if ( ! node.isStation() ) {

				self.clearStationMark();

				return self.focusSurvey( resolved, { animate: options?.animate } ).then(
					() => ( { kind: 'survey' } ),
					() => ( { kind: 'cancelled' } )
				);

			}

			const result = { kind: 'station', name: refName( resolved ), station: null, splay: null, angle: null };

			let offset = null;

			if ( options?.splay ) {

				const best = self.matchStationSplay( resolved, options.splay );

				if ( best === null ) {

					result.splay = 'missing';

				} else {

					offset = best.offset;
					result.angle = Math.round( best.angle );
					result.splay = best.matched ? 'matched' : 'closest';

				}

			}

			self.markStation( resolved, { offset: offset, label: options?.label } );

			const focus = { popup: options?.popup ?? false, animate: options?.animate };

			if ( options?.closeUp ) {

				// a close-up of a splay's end takes in the station it was shot from as well

				focus.span = ( offset === null ) ? span : Math.max( span, 3 * Math.hypot( offset.x, offset.y, offset.z ) );

			} else {

				focus.keepView = true;

			}

			return self.focusStation( resolved, focus ).then(
				station => { result.station = station; return result; },
				() => ( { kind: 'cancelled' } )
			);

		};

		// the screen position of a station, in pixels from the top left of the container.
		// Returns false for a station with no position on the screen to anchor anything
		// to: one behind the camera, or one the view has been moved off. What is anchored
		// to the station then goes off the screen with it, rather than being held against
		// the edge it left by and pointing at nothing.

		function getStationAnchor ( pStation, target ) {

			if ( survey === null ) return false;

			__p.copy( pStation.station ).applyMatrix4( survey.matrixWorld ).project( cameraManager.activeCamera );

			// projection gives normalised device coordinates: the visible volume is the
			// cube between -1 and 1 in each of the three axes

			if (
				__p.x < -1 || __p.x > 1 ||
				__p.y < -1 || __p.y > 1 ||
				__p.z < -1 || __p.z > 1
			) return false;

			target.set(
				( __p.x + 1 ) / 2 * container.clientWidth,
				( 1 - __p.y ) / 2 * container.clientHeight
			);

			return true;

		}

		function onStationHover ( event ) {

			stationMedia.show( event.station );

		}

		function onStationHoverEnd () {

			stationMedia.hoverEnd();

		}

		this.setStationMedia = function ( source ) {

			if ( stationMedia === null ) {

				stationMedia = new StationMediaOverlay( ctx, getStationAnchor );

				self.addEventListener( 'stationHover', onStationHover );
				pointerControls.addEventListener( 'hoverEnd', onStationHoverEnd );

			}

			stationMedia.setSource( source );

			stationMediaSource = source ?? null;

			if ( stationMediaMarkers !== null ) stationMediaMarkers.refresh();

		};

		// marks the stations that hold pictures, so that where the photographs were taken can be
		// seen without hovering every station; a marker is pressed to show its station's pictures.
		// Only a source that is a Map can say which stations those are - a function is asked about
		// one station at a time - so a function source marks nothing.

		this.setStationMediaMarkers = function ( on ) {

			if ( ! on ) {

				if ( stationMediaMarkers !== null ) stationMediaMarkers.dispose();
				stationMediaMarkers = null;
				return;

			}

			if ( stationMediaMarkers !== null ) {

				stationMediaMarkers.refresh();
				return;

			}

			stationMediaMarkers = new StationMediaMarkers( ctx, markedStations, getStationAnchor, onMarkerPress );

		};

		// the stations of the loaded model that hold at least one picture, with how many

		function markedStations () {

			if ( survey === null || stationMediaSource === null || typeof stationMediaSource.forEach !== 'function' ) return [];

			const counts = new Map();

			stationMediaSource.forEach( ( entries, name ) => {

				if ( ! Array.isArray( entries ) ) return;

				const count = entries.filter( entry => typeof entry?.url === 'string' ).length;

				if ( count > 0 ) counts.set( name, count );

			} );

			if ( counts.size === 0 ) return [];

			// matched by the name the strip looks a station up by, so that every station marked is
			// one whose pictures the strip will find - a path read through the survey tree can
			// spell the same station differently

			const stations = [];

			survey.stations.forEach( station => {

				const pStation = publicFactory.getStation( station );
				const count = counts.get( pStation.name() );

				if ( count !== undefined && station.connections > 0 ) stations.push( { station: pStation, count: count } );

			} );

			return stations;

		}

		function onMarkerPress ( pStation ) {

			if ( stationMedia !== null ) stationMedia.show( pStation );

			self.dispatchEvent( { type: 'mediaMarker', station: pStation } );

		}

		this.clearStationMedia = function () {

			if ( stationMedia === null ) return;

			self.removeEventListener( 'stationHover', onStationHover );
			pointerControls.removeEventListener( 'hoverEnd', onStationHoverEnd );

			stationMedia.dispose();

			stationMedia = null;
			stationMediaSource = null;

			if ( stationMediaMarkers !== null ) stationMediaMarkers.refresh();

		};

		// markers an application maintains over the loaded model, each identified by a
		// name of its own and placed at a station named by a reference. They are added
		// and moved while the model is displayed, without it being rebuilt or reloaded.

		this.addLiveMarker = function ( id, ref, options ) {

			return liveMarkers.add( id, ref, options );

		};

		this.moveLiveMarker = function ( id, ref, options ) {

			return liveMarkers.move( id, ref, options );

		};

		this.removeLiveMarker = function ( id ) {

			return liveMarkers.remove( id );

		};

		this.clearLiveMarkers = function () {

			liveMarkers.clear();

		};

		this.getLiveMarkers = function () {

			return liveMarkers.list();

		};

		this.setLiveMarkerClusterLabel = function ( func ) {

			liveMarkers.setClusterLabel( func );

		};

		// display a marker's second line without the pointer being on it, for an
		// application asked to show a particular one from outside the model.

		this.revealLiveMarker = function ( id ) {

			return liveMarkers.reveal( id );

		};

		this.clearLiveMarkerReveal = function () {

			liveMarkers.clearReveal();

		};

		// move the camera to take in every marker now displayed - a party spread through
		// the model, or the one place they are all standing - as focusSurvey() takes in a
		// section: from the nearest cardinal direction, and animated unless the reader
		// prefers otherwise. Returns false and leaves the camera as it is when no marker is
		// displayed, so a host can call it on every update without asking first; otherwise
		// true, and the end of the move is signalled by the 'moved' event like any other -
		// always after this call has returned, so that a host can call and then listen:
		// also where the move took a single frame, and where the camera already took the
		// markers in and there was no move to make.

		this.frameLiveMarkers = function ( options = {} ) {

			if ( survey === null || capture !== null ) return false;

			const margin = options.margin ?? 0.05;

			if ( typeof margin !== 'number' || ! ( margin >= 0 ) ) {

				throw new Error( 'the margin about the markers is a fraction of the model\'s extent of at least 0' );

			}

			const box = liveMarkers.getBounds();

			if ( box === null ) return false;

			// a single marker, or markers standing together, give a box with no size, and
			// markers at the edge of their box would be at the edge of the view: the box is
			// grown by a fraction of the model's extent on every side

			const extent = survey.getWorldBoundingBox().getSize( __v );

			box.expandByScalar( margin * Math.max( extent.x, extent.y, extent.z ) );

			// as a focus call does: a move in flight, and a focus call waiting on it, give way

			settlePendingMove( new Error( 'superseded' ) );

			if ( self.autoRotate ) self.autoRotate = false;

			cameraMove.cancel();
			cameraMove.prepare( box );

			// the end of a move made in one frame is signalled after this call has returned,
			// when a host that waits for it can be listening. A move that is not required
			// never runs, and is signalled as ended all the same: the host was told to
			// wait for a signal, and would otherwise wait for one that was never coming.

			holdMoveEnd();

			cameraMove.start( true, options.animate === true );

			if ( ! cameraMove.isRunning() ) moveEndDue = true;

			releaseMoveEnd();

			return true;

		};

		// the way somebody went, over the loaded model: an ordered list of station
		// references drawn as the route the survey joins them by, rather than as straight
		// lines between them. Like the markers above, a trail is the application's and is
		// kept as models are cleared and loaded.

		this.addTrail = function ( id, refs, options ) {

			return surveyTrails.add( id, refs, options );

		};

		this.updateTrail = function ( id, refs, options ) {

			return surveyTrails.update( id, refs, options );

		};

		// how much of a trail is drawn, as a fraction of its length. Separate from
		// updateTrail() because a playback changes only this, and re-routing a trail
		// across the survey on every frame of one would be the expensive half of the work
		// done for nothing.

		this.setTrailProgress = function ( id, value ) {

			return surveyTrails.setProgress( id, value );

		};

		this.removeTrail = function ( id ) {

			return surveyTrails.remove( id );

		};

		this.clearTrails = function () {

			surveyTrails.clear();

		};

		this.getTrails = function () {

			return surveyTrails.list();

		};

		this.showImagePopup = function ( event, imageUrl ) {

			pointerControls.showImagePopup( event, imageUrl );

		};

		this.getSnapshot = function ( exportSize, lineScale ) {

			if ( renderer === null ) throw new Error( 'a snapshot cannot be taken: the viewer has been disposed' );
			if ( capture !== null ) throw new Error( 'a snapshot cannot be taken while a capture session is open' );

			return new Snapshot( ctx, renderer ).getSnapshot( exportSize, lineScale );

		};

		// The camera's direction about the point it looks at: the azimuth about the vertical,
		// and the polar angle from looking straight down (0 is a plan view). Setting them
		// moves the camera at once, with no animation, and draws the view once - or, while a
		// capture session is open, leaves it to the next captured frame. An angle not given
		// is left as it is.

		// the angles are worked out from where the camera is, not taken from the controls:
		// those are the angles of the last change the controls made themselves, and a camera
		// moved by an animation - to one of the toolbar's views, to a station, to the view a
		// model is first shown in - leaves them where they were before the move

		this.getCameraAngles = function () {

			return cameraAngles();

		};

		function cameraAngles () {

			const spherical = controls.getCameraSpherical();

			return { azimuth: normalAngle( spherical.theta ), polar: spherical.phi };

		}

		this.setCameraAngles = function ( angles = {} ) {

			const azimuth = angleOption( angles, 'azimuth' );
			const polar = angleOption( angles, 'polar' );

			if ( capture === null ) {

				// a move in flight would carry on from wherever these put the camera, and a
				// focus call waiting on it is told it will not arrive

				if ( cameraMove.isRunning() && ! controls.autoRotate ) {

					settlePendingMove( new Error( 'superseded' ) );
					cameraMove.cancel();

				}

			}

			const required = renderRequired;

			renderRequired = false;
			setAngles( azimuth, polar );
			renderRequired = required;

			if ( capture === null ) renderView( true );

		};

		function normalAngle ( a ) {

			return Math.atan2( Math.sin( a ), Math.cos( a ) );

		}

		function angleOption ( options, name ) {

			const value = options[ name ];

			if ( value === undefined || value === null ) return undefined;

			if ( typeof value !== 'number' || ! isFinite( value ) ) throw new Error( `the camera ${name} must be a finite number of radians` );

			return value;

		}

		// each rotation is applied as the controls apply a drag of the pointer, and each
		// signals a change of the camera that is drawn - unless drawing is held off, as the
		// callers here hold it off, so that both are drawn as one

		function setAngles ( azimuth, polar ) {

			if ( azimuth === undefined && polar === undefined ) return;

			// the angles the controls hold are those of the last change they made, and a
			// camera placed by anything else - the view a model is first shown in, among
			// them - is not reflected in them until they are next updated. The rotations
			// below are differences from those angles, so they are brought up to date first;
			// an auto rotation would take a step of its own in the update, and is left to
			// the angles it keeps up to date itself.

			if ( ! controls.autoRotate ) controls.update();

			if ( polar !== undefined ) controls.rotateUp( controls.getPolarAngle() - polar );
			if ( azimuth !== undefined ) controls.rotateLeft( controls.getAzimuthalAngle() - azimuth );

		}

		// The view: the direction the camera looks from, how large the model is displayed,
		// the point it looks at and the kind of camera - enough for a second viewer to be
		// given the same view of a model of its own. The angles are those of
		// getCameraAngles(). The other two are in units that do not depend on the model or
		// on the size of the container, so that they mean the same in another viewer:
		//
		//   zoom    how large the model is displayed, where 1 is the size at which its plan
		//           just fits the container;
		//   target  the point looked at, as an offset from the centre of the model in
		//           heights of the container at a zoom of 1 - so the same offset moves a
		//           model across the same share of the display in any viewer.
		//
		// getViewpoint() answers null with no survey loaded or a container that is not
		// displayed. setViewpoint() moves the camera at once, with no animation, and draws
		// the view once; a part that is not given is left as it is. It answers false, and
		// changes nothing, where getViewpoint() would answer null and while a capture
		// session is open. It does not signal a 'viewpoint' event - see signalViewpoint().

		const __size = new Vector3();
		const __centre = new Vector3();

		// what the units above are worked out from: the scale, in pixels of the page to a
		// unit of the scene, at which the plan of the model just fits the container; the
		// height of the container; and the centre of the model in the scene

		function viewUnits () {

			if ( survey === null || renderer === null ) return null;

			const width = container.clientWidth;
			const height = container.clientHeight;

			if ( width === 0 || height === 0 ) return null;

			const limits = survey.modelLimits;
			const size = limits.getSize( __size ).multiply( survey.scale );

			let fit = Math.min( width / size.x, height / size.y );

			// a model with no extent in plan - a single shaft - fits at any scale at all

			if ( ! Number.isFinite( fit ) || fit <= 0 ) fit = 1;

			return { fit: fit, height: height, centre: limits.getCenter( __centre ).multiply( survey.scale ) };

		}

		// half the height of what a perspective camera displays, at a distance of one

		function halfHeightAtOne ( camera ) {

			return Math.tan( MathUtils.DEG2RAD * camera.getEffectiveFOV() / 2 );

		}

		this.getViewpoint = function () {

			const units = viewUnits();

			if ( units === null ) return null;

			const camera = cameraManager.activeCamera;
			const target = controls.target;
			const angles = cameraAngles();

			// the scale the model is displayed at, in pixels of the page to a unit of the
			// scene, at the point looked at

			const pixels = camera.isOrthographicCamera
				? camera.zoom * units.height / ( camera.top - camera.bottom )
				: units.height / ( 2 * camera.position.distanceTo( target ) * halfHeightAtOne( camera ) );

			const k = units.fit / units.height;

			return {
				azimuth: angles.azimuth,
				polar: angles.polar,
				zoom: pixels / units.fit,
				target: {
					x: ( target.x - units.centre.x ) * k,
					y: ( target.y - units.centre.y ) * k,
					z: ( target.z - units.centre.z ) * k
				},
				cameraType: cameraManager.mode
			};

		};

		this.setViewpoint = function ( viewpoint = {} ) {

			const azimuth = angleOption( viewpoint, 'azimuth' );
			const polar = angleOption( viewpoint, 'polar' );
			const zoom = viewpoint.zoom ?? null;
			const target = viewpoint.target ?? null;
			const cameraType = viewpoint.cameraType ?? null;

			if ( zoom !== null && ( typeof zoom !== 'number' || ! isFinite( zoom ) || zoom <= 0 ) ) {

				throw new Error( 'the zoom of a view must be a finite number above 0' );

			}

			if ( target !== null && ! [ target.x, target.y, target.z ].every( n => typeof n === 'number' && isFinite( n ) ) ) {

				throw new Error( 'the target of a view must be three finite numbers, x, y and z' );

			}

			const units = viewUnits();

			if ( units === null || capture !== null ) return false;

			// a camera brought nearer is otherwise also brought towards wherever the
			// pointer last was over this viewer, which is no part of the view asked for

			const zoomToCursor = controls.zoomToCursor;
			const required = renderRequired;

			controls.zoomToCursor = false;
			renderRequired = false;

			try {

				// as setCameraAngles() does: a move in flight would carry on from wherever
				// this puts the camera, and a focus call waiting on it is told it will not
				// arrive. The move is ended where it was going, which is a change of the
				// view like any other it made - and, ended here, one of the application's.

				if ( cameraMove.isRunning() && ! controls.autoRotate ) {

					settlePendingMove( new Error( 'superseded' ) );
					cameraMove.cancel();

				}

				if ( cameraType !== null && cameraType !== cameraManager.mode ) self.cameraType = cameraType;

				const camera = cameraManager.activeCamera;

				setAngles( azimuth, polar );

				if ( zoom !== null ) {

					const pixels = zoom * units.fit;

					if ( camera.isOrthographicCamera ) {

						camera.zoom = MathUtils.clamp( pixels * ( camera.top - camera.bottom ) / units.height, controls.minZoom, controls.maxZoom );
						camera.updateProjectionMatrix();

					} else {

						const distance = units.height / ( 2 * pixels * halfHeightAtOne( camera ) );

						controls.scaleDolly( distance / camera.position.distanceTo( controls.target ) );

					}

				}

				if ( target !== null ) {

					// the camera is moved with the point it looks at, so that it goes on
					// looking from the same direction and distance

					const k = units.height / units.fit;

					__v.set( target.x, target.y, target.z ).multiplyScalar( k ).add( units.centre ).sub( controls.target );

					camera.position.add( __v );
					controls.target.add( __v );

				}

				// the controls work from the angles and the distance of their last update

				if ( ! controls.autoRotate ) controls.update();

			} finally {

				controls.zoomToCursor = zoomToCursor;
				renderRequired = required;

			}

			cameraMoved();

			return true;

		};

		// A capture session draws the view into frames of a size given in pixels, one frame
		// at a time and only when asked, for an application recording the viewer - a movie of
		// it, where each frame must be exactly what its place in the movie says and never what
		// the browser happened to be doing while it was drawn.
		//
		// A frame is what the container shows, at the density width / container width: every
		// size given in the pixels of the page (a marker's dot, the gap before its label, the
		// width of a line, an entrance's dot, the indicators) is that many times as many pixels
		// of the frame, as it is on a screen of that density, and what is sized in the pixels
		// of the screen (the text of the model's labels, a station's dot, a popup) keeps the
		// part of the view it takes on the screen. The text of the live markers is the
		// exception, and is drawn at its size in the pixels of the frame, which is the unit
		// the application gives it in (liveMarkerLabelSize); its default of 12 pixels of the
		// page is 12 times that density. The frame must have the container's shape: the
		// application sizes the container to it before the session begins.
		//
		// While a session is open, nothing is drawn except by captureFrame(), which draws
		// synchronously; the pointer and the keyboard move nothing; an auto rotation is
		// suspended and a camera move in flight ends where it was going; and the live markers
		// move only when a frame asks them to advance, by the milliseconds it names, so that a
		// move of a given duration arrives after exactly that much advancing. Frames are
		// opaque. endCapture() puts everything back as it was.

		const MIN_CAPTURE_SIZE = 16;

		this.beginCapture = function ( options = {} ) {

			if ( renderer === null ) throw new Error( 'a capture session cannot begin: the viewer has been disposed' );
			if ( capture !== null ) throw new Error( 'a capture session is already open' );
			if ( survey === null ) throw new Error( 'a capture session needs a loaded survey' );

			const width = options.width;
			const height = options.height;

			const sizeOk = ( n ) => Number.isInteger( n ) && n >= MIN_CAPTURE_SIZE && n % 2 === 0;

			if ( ! sizeOk( width ) || ! sizeOk( height ) ) {

				throw new Error( `a capture size must be two even whole numbers of pixels of at least ${MIN_CAPTURE_SIZE}, not ${width} by ${height}` );

			}

			const maxSize = self.maxSnapshotSize;

			if ( width > maxSize || height > maxSize ) {

				throw new Error( `a capture of ${width} by ${height} is larger than the ${maxSize} pixels this renderer can draw` );

			}

			const cw = container.clientWidth;
			const ch = container.clientHeight;

			if ( cw === 0 || ch === 0 ) throw new Error( 'a capture session needs a container that is displayed' );

			// the container's width and height are each rounded to a whole pixel of the page,
			// so a container of exactly the frame's shape can be off it by half a pixel on each
			// side: measured along the shorter side, by half a pixel of its own and the other
			// side's half pixel scaled down to it

			const shortSide = Math.min( width, height ) / Math.max( width, height );

			const offShape = ( width >= height )
				? Math.abs( ch - cw * height / width )
				: Math.abs( cw - ch * width / height );

			if ( offShape > 0.5 * ( 1 + shortSide ) + 1e-9 ) {

				throw new Error( `a capture of ${width} by ${height} needs a container of that shape, not one of ${cw} by ${ch}` );

			}

			// everything a frame is drawn from - the camera's shape, the resolution lines are
			// drawn at, the size of the labels, the indicators - was sized at the last resize,
			// which the viewer carries out when the window is resized or it is told to. A
			// container restyled since, without the viewer being told, would be captured as a
			// stretched copy of the old view, so the viewer is brought to the container's size
			// first.

			const laidOut = renderer.getSize( new Vector2() );

			if ( laidOut.x !== cw || laidOut.y !== ch ) onResize();

			const background = ( options.background === undefined || options.background === null ) ? null : new Color( options.background );
			const scale = width / cw;

			capture = {
				width: width,
				height: height,
				background: background,
				drawing: false,
				resizePending: false,
				pixelRatioChanged: false,
				pixelRatio: renderer.getPixelRatio(),
				size: renderer.getSize( new Vector2() ),
				clearColor: renderer.getClearColor( new Color() ),
				clearAlpha: renderer.getClearAlpha(),
				autoRotate: controls.autoRotate,
				enabled: true
			};

			// an auto rotation, or a move in flight, is ended: a move at the place it was
			// going to, which is where a focus call waiting on it is told it did not get

			settlePendingMove( new Error( 'cancelled' ) );
			cameraMove.cancel();
			cameraMove.hold( true );

			// a station the pointer was over is let go: its name would otherwise be drawn in
			// the frames until the pointer's own timer took it away, at a frame decided by the
			// clock rather than by the frame's place in the capture

			pointerControls.endPointerHover();

			capture.enabled = controls.enabled;
			controls.enabled = false;

			// the drawing buffer is exactly the frame. The renderer is told a size in the
			// pixels of the page a quarter of a pixel of the frame larger than the frame
			// divided by the density, so that the whole pixels it takes of the product are
			// the frame's whatever the rounding of the division.

			renderer.setPixelRatio( scale );
			renderer.setSize( ( width + 0.25 ) / scale, ( height + 0.25 ) / scale, false );
			renderer.setClearColor( background ?? cfg.themeColor( 'background' ), 1.0 );

			materials.uniforms.points.pointScale.value = scale / capture.pixelRatio;

			liveMarkers.beginCapture( width, height );

			return { width: renderer.domElement.width, height: renderer.domElement.height };

		};

		this.captureFrame = function ( options = {} ) {

			if ( capture === null ) throw new Error( 'captureFrame() needs an open capture session - see beginCapture()' );

			const advance = options.advance ?? 0;
			const azimuth = angleOption( options, 'azimuth' );
			const polar = angleOption( options, 'polar' );
			const into = options.into ?? null;

			if ( typeof advance !== 'number' || ! isFinite( advance ) || advance < 0 ) {

				throw new Error( 'a captured frame advances the markers by a number of milliseconds of at least 0' );

			}

			if ( advance > 0 ) liveMarkers.advance( advance );

			setAngles( azimuth, polar );

			capture.drawing = true;

			try {

				renderView( true );

			} finally {

				capture.drawing = false;

			}

			// the drawing buffer is not preserved, so what was drawn is copied out now, in
			// the task that drew it

			const canvas = renderer.domElement;

			if ( into !== null ) into.drawImage( canvas, 0, 0, into.canvas.width, into.canvas.height );

			const angles = cameraAngles();

			return {
				canvas: canvas,
				azimuth: angles.azimuth,
				polar: angles.polar,
				moving: liveMarkers.isMoving()
			};

		};

		this.endCapture = function () {

			if ( capture === null || renderer === null ) return;

			const saved = capture;

			capture = null;

			renderer.setPixelRatio( saved.pixelRatioChanged ? window.devicePixelRatio : saved.pixelRatio );
			renderer.setSize( saved.size.x, saved.size.y, false );
			renderer.setClearColor( saved.clearColor, saved.clearAlpha );

			materials.uniforms.points.pointScale.value = 1.0;

			liveMarkers.endCapture();

			cameraMove.hold( false );

			controls.enabled = saved.enabled;

			if ( saved.autoRotate ) cameraMove.setAutoRotate( true );

			if ( saved.resizePending ) {

				onResize();

			} else {

				renderView();

			}

		};

		Object.defineProperty( this, 'capturing', {
			get() { return capture !== null; }
		} );

		this.forEachStation = function ( callback ) {

			survey.stations.forEach( station => callback( publicFactory.getStation( station ) ) );

		};

		this.forEachLeg = function ( callback ) {

			const legs = survey.getFeature( LEG_CAVE );
			legs.forEachLeg( legId => callback( publicFactory.getLeg( legId ) ) );

		};

		this.dispose = function () {

			// a second call has nothing left to let go of

			if ( renderer === null ) return;

			// a capture session open as the viewer is disposed ends with it: there is nothing
			// left to restore, and endCapture() called afterwards has nothing to do

			capture = null;

			this.dispatchEvent( { type: 'dispose' } );

			// a survey still being loaded is given up: what is being fetched or read is
			// aborted where it can be, and a load that completes all the same - one waiting
			// on a coordinate system, say - is dropped as it arrives

			caveLoader.reset();

			// the catalogue of the interface's language outlives the viewer

			cfg.dispose();

			ctx.workerPools.dispose();
			scene.remove( survey );
			controls.dispose();
			hud.dispose();

			ctx.glyphStringCache = null;
			ctx.cfg = null;
			ctx.workerPools = null;
			ctx.materials = null;
			ctx.container = null;

			if ( motionQuery !== null ) motionQuery.removeEventListener( 'change', onMotionPreference );

			window.removeEventListener( 'resize', onResize );

			container.removeChild( renderer.domElement );

			container.removeEventListener( 'pointerover', onPointerOver );
			container.removeEventListener( 'pointerleave', onPointerLeave );

			// a class that is covering the page on its own would go on covering it, with
			// no viewer left to be asked to take it off - and it is covering from the
			// moment it is set, not from the browser's refusal

			if ( fullscreenByClassOnly ) {

				fullscreenElement.classList.remove( 'toggle-fullscreen' );
				fullscreenByClassOnly = false;

			}

			// an element moved out of a holding ancestor goes back to its place, whatever
			// display it was moved for

			uncoverWindow();

			if ( fullscreenRequest === REQUEST_NONE ) {

				stopListeningForFullscreen();

			} else {

				// the browser has yet to answer a request: were it to grant it now, there
				// would be no viewer to leave fullscreen again. The listeners stay for
				// that one answer, which either way is what removes them.

				fullscreenRequest = REQUEST_TAKEN_BACK;

			}

			renderer.clear();
			renderer.dispose();

			renderer = null;

		};

	}

}

export { CaveViewer };