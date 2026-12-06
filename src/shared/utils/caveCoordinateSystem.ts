import proj4 from 'proj4';
import type { ParsedCave, StationLabel, Vec3 } from '@shared/types';
import { SJTSK_DEF } from './geoUtils';
import { UTM34_DEF, wgs84ToUtm34 } from './dmrDownloader';
import { isEntranceStation } from './stationAltitude';
import { fmt, getTranslation, type Language } from '@shared/i18n';

export type CaveCrsType = 'sjtsk' | 'utm' | 'wgs84' | 'local';

export interface CaveCrsDetection {
  type: CaveCrsType;
  /** The system's name and what follows from it for the surface, in the reader's language. */
  label: string;
  description: string;
  georeferenced: boolean;
  hasEntrance: boolean;
  hasFixedStation: boolean;
  entranceStation: StationLabel | null;
  meridianConvergenceDeg?: number;
}

/**
 * Zistí súradnicový systém jaskyne a spôsob zamerania vchodu z načítaného modelu (.lox, .3d, .plt).
 */
export function detectCaveCoordinateSystem(cave?: ParsedCave | null, lang: Language = 'sk'): CaveCrsDetection {
  const t = (key: string) => getTranslation(lang, key);
  if (!cave) {
    return {
      type: 'local',
      label: t('crs.unknown'),
      description: t('crs.noModel'),
      georeferenced: false,
      hasEntrance: false,
      hasFixedStation: false,
      entranceStation: null,
    };
  }

  // Nájdi vchodové stanice a fixované stanice
  let entranceStation: StationLabel | null = null;
  let hasEntrance = false;
  let hasFixedStation = false;

  if (cave.stationLabels && cave.stationLabels.length > 0) {
    for (const st of cave.stationLabels) {
      if (st.isFixed) hasFixedStation = true;
      if (isEntranceStation(st)) {
        hasEntrance = true;
        if (!entranceStation) entranceStation = st;
      }
    }
  }

  const cx = cave.centerOffset?.x || 0;
  const cy = cave.centerOffset?.y || 0;

  // 1. Kontrola S-JTSK (Křovák)
  // Easting (x) typicky -950 000 až -150 000, Northing (y) typicky -1 350 000 až -900 000
  const isSjtsk = cx > -950000 && cx < -150000 && cy > -1350000 && cy < -900000;
  if (isSjtsk) {
    // Výpočet meridiánovej konvergencie pre stred jaskyne voči UTM 34N
    let convergence = 0;
    try {
      const wgs0 = proj4(SJTSK_DEF, 'WGS84', [cx, cy]);
      const wgsN = proj4(SJTSK_DEF, 'WGS84', [cx, cy + 100]);
      const [u0x, u0y] = wgs84ToUtm34(wgs0[1], wgs0[0]);
      const [uNx, uNy] = wgs84ToUtm34(wgsN[1], wgsN[0]);
      convergence = Math.atan2(uNx - u0x, uNy - u0y) * (180 / Math.PI);
    } catch {
      convergence = 0;
    }

    return {
      type: 'sjtsk',
      label: t('crs.sjtsk'),
      description: fmt(t('crs.sjtskDesc'), convergence.toFixed(1)),
      georeferenced: true,
      hasEntrance,
      hasFixedStation,
      entranceStation,
      meridianConvergenceDeg: convergence,
    };
  }

  // 2. Kontrola ETRS89 / UTM (zóna 34N alebo 33N)
  // Easting (x) typicky 100 000 až 900 000, Northing (y) typicky 4 700 000 až 5 600 000
  const isUtm = cx > 100000 && cx < 900000 && cy > 4700000 && cy < 5600000;
  if (isUtm) {
    return {
      type: 'utm',
      label: t('crs.utm'),
      description: t('crs.utmDesc'),
      georeferenced: true,
      hasEntrance,
      hasFixedStation,
      entranceStation,
      meridianConvergenceDeg: 0,
    };
  }

  // 3. Kontrola priamych WGS84 stupňov
  const isWgs84 = cx >= 16.0 && cx <= 23.0 && cy >= 47.0 && cy <= 50.0;
  if (isWgs84) {
    return {
      type: 'wgs84',
      label: t('crs.wgs84'),
      description: t('crs.wgs84Desc'),
      georeferenced: true,
      hasEntrance,
      hasFixedStation,
      entranceStation,
    };
  }

  // 4. Lokálny meračský systém (nezameraný vchod)
  return {
    type: 'local',
    label: t('crs.local'),
    description: t(hasEntrance ? 'crsNote.localEntrance' : 'crsNote.localNoEntrance'),
    georeferenced: false,
    hasEntrance,
    hasFixedStation,
    entranceStation,
  };
}
