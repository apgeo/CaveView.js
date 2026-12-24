// The application's background workers, started in one place so that an instance mounted in a host
// page can be given another folder to fetch them from (see `builtFileAddress`).
import parser from '@v1/parsers/parser.worker.ts?worker&url'
import speleo from '@shared/workers/speleo.worker.ts?worker&url'
import lidarPlanMap from '@shared/workers/lidarPlanMap.worker.ts?worker&url'
import splayWall from '@v1/workers/splayWall.worker.ts?worker&url'
import pointcloud from '@v2/parsers/pointcloud.worker.ts?worker&url'
import terrainShading from '@shared/workers/terrainShading.worker.ts?worker&url'
import { builtFileAddress } from './instanceRoot'

const addresses = { parser, speleo, lidarPlanMap, splayWall, pointcloud, terrainShading }

export type WorkerKind = keyof typeof addresses

/** Starts one of the application's workers for the instance the node belongs to. */
export function startWorker(node: Node | null | undefined, kind: WorkerKind): Worker {
  return new Worker(builtFileAddress(node, addresses[kind]), { type: 'module' })
}
